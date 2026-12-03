const jwt = require('jsonwebtoken');
const appEvents = require('../events/appEvents');

const FALLBACK_SECRET = 'local_dev_jwt_secret_change_in_env';

/**
 * Resolve the JWT signing secret from environment variables or a local fallback.
 */
function getJwtSecret() {
  return process.env.JWT_SECRET || FALLBACK_SECRET;
}

/**
 * Read a specific cookie value from a raw Cookie header string.
 */
function readCookie(cookieHeader, targetName) {
  if (!cookieHeader) return null;
  const entries = cookieHeader.split(';');
  for (const entry of entries) {
    const separator = entry.indexOf('=');
    if (separator === -1) continue;
    const key = entry.slice(0, separator).trim();
    if (key === targetName) {
      return decodeURIComponent(entry.slice(separator + 1).trim());
    }
  }
  return null;
}

/**
 * Retrieve JWT from either an Authorization Bearer header or the `token` cookie.
 */
function extractTokenFromHeaders(headers = {}) {
  const auth = headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  return readCookie(headers.cookie, 'token');
}

/**
 * Middleware that validates the caller's JWT and attaches `req.user`.
 */
function authenticateToken(req, res, next) {
  const token = extractTokenFromHeaders(req.headers);

  if (!token) {
    appEvents.emit('security:unauthorized', {
      reason: 'Missing authentication token',
      path: req.originalUrl,
      method: req.method,
    });
    return res.status(403).json({ message: 'Authentication token is required' });
  }

  try {
    req.user = jwt.verify(token, getJwtSecret());
    return next();
  } catch (err) {
    appEvents.emit('security:unauthorized', {
      reason: err.message,
      path: req.originalUrl,
      method: req.method,
    });
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

module.exports = {
  authenticateToken,
  extractTokenFromHeaders,
  getJwtSecret,
};
