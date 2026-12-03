const EventEmitter = require('events');

/**
 * Central EventEmitter bus for recording authentication, note CRUD, chat, and security events.
 */
class SecurityEventBus extends EventEmitter {
  constructor(limit = 50) {
    super();
    this.logs = [];
    this.limit = limit;
    this._bindHandlers();
  }

  _appendLog(type, payload) {
    this.logs.unshift({
      type,
      payload,
      timestamp: new Date().toISOString(),
    });
    if (this.logs.length > this.limit) {
      this.logs.length = this.limit;
    }
  }

  _bindHandlers() {
    this.on('user:signup', ({ id, username, email, role }) => {
      this._appendLog('user:signup', { id, username, email, role });
      console.log(`[Audit] New signup: ${username} <${email}> (role: ${role})`);
    });

    this.on('user:login', ({ id, username, email }) => {
      this._appendLog('user:login', { id, username, email });
      console.log(`[Audit] User login: ${username} <${email}>`);
    });

    this.on('note:created', ({ noteId, title, owner }) => {
      this._appendLog('note:created', { noteId, title, owner });
      console.log(`[Audit] Note created: "${title}" (${noteId}) by ${owner}`);
    });

    this.on('note:updated', ({ noteId, userId }) => {
      this._appendLog('note:updated', { noteId, userId });
      console.log(`[Audit] Note updated: ${noteId} by ${userId}`);
    });

    this.on('note:deleted', ({ noteId, userId }) => {
      this._appendLog('note:deleted', { noteId, userId });
      console.log(`[Audit] Note deleted: ${noteId} by ${userId}`);
    });

    this.on('chat:message', ({ room, sender, message }) => {
      this._appendLog('chat:message', { room, sender, length: message.length });
    });

    this.on('security:unauthorized', ({ reason, path, method }) => {
      this._appendLog('security:unauthorized', { reason, path, method });
      console.warn(`[Audit] Unauthorized attempt: ${method} ${path} - ${reason}`);
    });
  }

  getHistory() {
    return this.logs;
  }
}

module.exports = new SecurityEventBus();
