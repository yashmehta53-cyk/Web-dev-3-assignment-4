const express = require('express');
const User = require('../models/User');
const { authenticateToken } = require('../middleware/auth');
const authorizeRoles = require('../middleware/rbac');
const appEvents = require('../events/appEvents');

const router = express.Router();

// Restrict all /api/admin endpoints to authenticated admin users
router.use(authenticateToken, authorizeRoles('admin'));

/**
 * GET /api/admin/users
 * Return all registered users with password hashes excluded.
 */
router.get('/users', async (req, res) => {
  try {
    const accounts = await User.find().select('-password').sort({ createdAt: -1 });
    return res.status(200).json(accounts);
  } catch (err) {
    console.error('[Admin] Failed to list users:', err.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

/**
 * GET /api/admin/events
 * Return recent EventEmitter audit log entries.
 */
router.get('/events', (req, res) => {
  return res.status(200).json(appEvents.getHistory());
});

module.exports = router;
