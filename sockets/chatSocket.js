const jwt = require('jsonwebtoken');
const { extractTokenFromHeaders, getJwtSecret } = require('../middleware/auth');
const appEvents = require('../events/appEvents');

/**
 * Attach Socket.IO authentication middleware and room-based chat handlers.
 */
function setupChatSocket(io) {
  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.query?.token ||
      extractTokenFromHeaders(socket.handshake.headers);

    if (!token) {
      return next();
    }

    try {
      socket.user = jwt.verify(token, getJwtSecret());
      return next();
    } catch (err) {
      return next(new Error('Socket authentication failed: invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id}`);

    const resolveName = (payload) =>
      socket.user?.username ||
      (typeof payload === 'object' && payload?.username) ||
      socket.id;

    const onJoinRoom = (payload) => {
      const room =
        typeof payload === 'string'
          ? payload.trim() || 'general'
          : (payload?.room || 'general').trim() || 'general';
      const senderName = resolveName(payload);

      socket.join(room);
      console.log(`[Socket] ${senderName} (${socket.id}) joined #${room}`);

      io.to(room).emit('systemMessage', {
        room,
        message: `${senderName} joined #${room}`,
        timestamp: new Date().toISOString(),
      });
    };

    const onChatMessage = (payload) => {
      const room = (payload?.room || 'general').trim() || 'general';
      const rawText = typeof payload === 'string' ? payload : payload?.message;
      const cleanMessage = rawText ? String(rawText).trim() : '';
      if (!cleanMessage) return;

      const sender = resolveName(payload);
      const messagePacket = {
        room,
        sender,
        message: cleanMessage,
        timestamp: new Date().toISOString(),
      };

      console.log(`[Chat #${room}] ${sender}: ${cleanMessage}`);
      appEvents.emit('chat:message', messagePacket);

      io.to(room).emit('chatMessage', messagePacket);
    };

    socket.on('joinRoom', onJoinRoom);
    socket.on('join', onJoinRoom);
    socket.on('chatMessage', onChatMessage);
    socket.on('message', onChatMessage);

    socket.on('disconnect', () => {
      console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
  });
}

module.exports = setupChatSocket;
