const appEvents = require('../events/appEvents');

/**
 * Role-Based Access Control (RBAC) middleware generator.
 * Permits access only when the authenticated user's role is included in `roles`.
 */
function authorizeRoles(...roles) {
  return (req, res, next) => {
    const currentRole = req.user?.role;
    if (!currentRole || !roles.includes(currentRole)) {
      appEvents.emit('security:unauthorized', {
        reason: `Role '${currentRole || 'none'}' is not authorized (requires: ${roles.join(', ')})`,
        path: req.originalUrl,
        method: req.method,
      });
      return res.status(403).json({ message: 'Forbidden: insufficient role permissions' });
    }
    return next();
  };
}

module.exports = authorizeRoles;
