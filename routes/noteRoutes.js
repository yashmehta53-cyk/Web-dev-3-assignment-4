const express = require('express');
const mongoose = require('mongoose');
const Note = require('../models/Note');
const { authenticateToken } = require('../middleware/auth');
const authorizeRoles = require('../middleware/rbac');
const appEvents = require('../events/appEvents');

const router = express.Router();

// Protect every notes endpoint with JWT verification
router.use(authenticateToken);

/**
 * Load a note by ID and verify the caller is either the owner or an admin.
 */
async function loadAuthorizedNote(noteId, caller, res) {
  if (!mongoose.isValidObjectId(noteId)) {
    res.status(400).json({ message: 'Malformed note ID' });
    return null;
  }

  const noteDoc = await Note.findById(noteId);
  if (!noteDoc) {
    res.status(404).json({ message: 'Note not found' });
    return null;
  }

  const ownsNote = noteDoc.owner.toString() === caller.id;
  if (!ownsNote && caller.role !== 'admin') {
    res.status(403).json({ message: 'Forbidden: note belongs to another user' });
    return null;
  }

  return noteDoc;
}

/**
 * GET /api/notes/all
 * Admin-only view of every note across all accounts.
 */
router.get('/all', authorizeRoles('admin'), async (req, res) => {
  try {
    const notes = await Note.find()
      .populate('owner', 'username email role')
      .sort({ createdAt: -1 });
    return res.status(200).json(notes);
  } catch (err) {
    console.error('[Notes] Fetch all failed:', err.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

/**
 * POST /api/notes
 * Create a note owned by the signed-in user.
 */
router.post('/', async (req, res) => {
  try {
    const cleanTitle = req.body.title !== undefined ? String(req.body.title).trim() : '';
    const cleanContent = req.body.content !== undefined ? String(req.body.content).trim() : '';

    if (!cleanTitle || !cleanContent) {
      return res.status(400).json({ message: 'Both title and content are required' });
    }

    const noteDoc = await Note.create({
      title: cleanTitle,
      content: cleanContent,
      owner: req.user.id,
    });

    appEvents.emit('note:created', {
      noteId: noteDoc._id.toString(),
      title: noteDoc.title,
      owner: req.user.id,
    });

    return res.status(201).json(noteDoc);
  } catch (err) {
    console.error('[Notes] Create failed:', err.message);
    return res.status(500).json({ message: 'Failed to create note' });
  }
});

/**
 * GET /api/notes
 * List notes created by the authenticated user.
 */
router.get('/', async (req, res) => {
  try {
    const notes = await Note.find({ owner: req.user.id }).sort({ createdAt: 1 });
    return res.status(200).json(notes);
  } catch (err) {
    console.error('[Notes] List failed:', err.message);
    return res.status(500).json({ message: 'Failed to fetch notes' });
  }
});

/**
 * GET /api/notes/:id
 * Fetch a single note when accessed by its owner or an admin.
 */
router.get('/:id', async (req, res) => {
  try {
    const noteDoc = await loadAuthorizedNote(req.params.id, req.user, res);
    if (!noteDoc) return;
    return res.status(200).json(noteDoc);
  } catch (err) {
    console.error('[Notes] Get by ID failed:', err.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

/**
 * PUT /api/notes/:id
 * Update a note's title and/or content (owner or admin only).
 */
router.put('/:id', async (req, res) => {
  try {
    const noteDoc = await loadAuthorizedNote(req.params.id, req.user, res);
    if (!noteDoc) return;

    const { title, content } = req.body;
    if (title === undefined && content === undefined) {
      return res.status(400).json({ message: 'Provide title or content to update' });
    }

    if (title !== undefined) {
      const cleanTitle = String(title).trim();
      if (!cleanTitle) {
        return res.status(400).json({ message: 'Title cannot be blank' });
      }
      noteDoc.title = cleanTitle;
    }

    if (content !== undefined) {
      const cleanContent = String(content).trim();
      if (!cleanContent) {
        return res.status(400).json({ message: 'Content cannot be blank' });
      }
      noteDoc.content = cleanContent;
    }

    await noteDoc.save();

    appEvents.emit('note:updated', {
      noteId: noteDoc._id.toString(),
      userId: req.user.id,
    });

    return res.status(200).json(noteDoc);
  } catch (err) {
    console.error('[Notes] Update failed:', err.message);
    return res.status(500).json({ message: 'Failed to update note' });
  }
});

/**
 * DELETE /api/notes/:id
 * Delete a note (owner or admin only).
 */
router.delete('/:id', async (req, res) => {
  try {
    const noteDoc = await loadAuthorizedNote(req.params.id, req.user, res);
    if (!noteDoc) return;

    await noteDoc.deleteOne();

    appEvents.emit('note:deleted', {
      noteId: noteDoc._id.toString(),
      userId: req.user.id,
    });

    return res.status(200).json({ message: 'Note removed', id: noteDoc._id });
  } catch (err) {
    console.error('[Notes] Delete failed:', err.message);
    return res.status(500).json({ message: 'Failed to delete note' });
  }
});

module.exports = router;
