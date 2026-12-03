const mongoose = require('mongoose');

const DEFAULT_MONGO_URI = 'mongodb://127.0.0.1:27017/secure_notes_chat';

/**
 * Establish the MongoDB connection via Mongoose.
 */
async function connectDB() {
  const connectionUri = process.env.MONGO_URI || DEFAULT_MONGO_URI;
  try {
    const conn = await mongoose.connect(connectionUri);
    console.log(`[DB] Connected to MongoDB (${conn.connection.host}/${conn.connection.name})`);
  } catch (error) {
    console.error('[DB] Connection error:', error.message);
    process.exit(1);
  }
}

module.exports = connectDB;
