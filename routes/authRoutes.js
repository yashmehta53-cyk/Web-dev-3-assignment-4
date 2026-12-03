const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticateToken, getJwtSecret } = require('../middleware/auth');
const appEvents = require('../events/appEvents');

const router = express.Router();

const VALID_ROLES = ['user', 'admin'];

/**
 * POST /api/auth/signup
 * Create a new account with a bcrypt-hashed password.
 */
router.post('/signup', async (req, res) => {
  try {
    const { username, email, password, role } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Username, email, and password are all required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }

    const userRole = role ? String(role).trim().toLowerCase() : 'user';
    if (!VALID_ROLES.includes(userRole)) {
      return res.status(400).json({ message: 'Invalid role: expected user or admin' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const duplicate = await User.findOne({ email: cleanEmail });
    if (duplicate) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const rounds = Number(process.env.SALT_ROUNDS) || 10;
    const passwordHash = await bcrypt.hash(String(password), rounds);

    const account = await User.create({
      username: String(username).trim(),
      email: cleanEmail,
      password: passwordHash,
      role: userRole,
    });

    appEvents.emit('user:signup', {
      id: account._id.toString(),
      username: account.username,
      email: account.email,
      role: account.role,
    });

    return res.status(201).json({
      message: 'Account created successfully',
      id: account._id,
      username: account.username,
      email: account.email,
      role: account.role,
    });
  } catch (err) {
    console.error('[Auth] Signup failed:', err.message);
    return res.status(500).json({ message: 'Internal error while creating account' });
  }
});

/**
 * POST /api/auth/login
 * Validate credentials and return a signed JWT in both JSON and HTTP-only cookie.
 */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const account = await User.findOne({ email: cleanEmail });
    if (!account) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const passwordMatches = await bcrypt.compare(String(password), account.password);
    if (!passwordMatches) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const tokenPayload = {
      id: account._id.toString(),
      username: account.username,
      email: account.email,
      role: account.role,
    };

    const token = jwt.sign(tokenPayload, getJwtSecret(), {
      expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    });

    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    appEvents.emit('user:login', {
      id: account._id.toString(),
      username: account.username,
      email: account.email,
    });

    return res.status(200).json({
      message: 'Authenticated successfully',
      token,
    });
  } catch (err) {
    console.error('[Auth] Login failed:', err.message);
    return res.status(500).json({ message: 'Internal error during login' });
  }
});

/**
 * POST /api/auth/logout
 * Clear the HTTP-only auth cookie.
 */
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  return res.status(200).json({ message: 'Session cleared' });
});

/**
 * GET /api/auth/me
 * Fetch the currently authenticated user's profile without the password hash.
 */
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const account = await User.findById(req.user.id).select('-password');
    if (!account) {
      return res.status(404).json({ message: 'Account not found' });
    }
    return res.status(200).json(account);
  } catch (err) {
    console.error('[Auth] Profile lookup failed:', err.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
