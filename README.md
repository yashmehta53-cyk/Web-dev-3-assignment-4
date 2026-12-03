# Secure Notes & Chat Platform

A Node.js and Express backend application combining JWT authentication, role-based access control (RBAC), protected MongoDB note management, `EventEmitter` audit logging, and real-time room chat via Socket.IO.

## Core Capabilities

- **Authentication (`bcrypt` + `jsonwebtoken`)**: Account registration, credential verification, and stateless JWT tokens issued both in JSON responses and HTTP-only `token` cookies.
- **Authorization & RBAC**: Token validation via `Bearer` header or `token` cookie (`middleware/auth.js`), paired with `authorizeRoles(...roles)` checks (`middleware/rbac.js`) for `user` and `admin` roles.
- **Notes CRUD API**: Authenticated endpoints to create, list, inspect, edit, and remove notes with owner/admin access validation.
- **Security Audit Bus**: `SecurityEventBus` (`events/appEvents.js`) extending Node's `EventEmitter` to capture signup, login, note changes, chat traffic, and unauthorized access events.
- **Real-Time Room Chat**: Socket.IO namespace handlers (`sockets/chatSocket.js`) supporting room joins, system notifications, and optional JWT handshake verification.
- **Interactive Web Console**: Browser interface served from `public/index.html` at `http://localhost:5000`.

## Directory Overview

```text
├── config/db.js          # Mongoose connection helper
├── events/appEvents.js   # EventEmitter audit log bus
├── middleware/auth.js    # JWT extraction & verification middleware
├── middleware/rbac.js    # Role-based access control middleware
├── models/User.js        # User schema
├── models/Note.js        # Note schema
├── routes/authRoutes.js  # Auth endpoints (/api/auth/*)
├── routes/noteRoutes.js  # Notes CRUD endpoints (/api/notes/*)
├── routes/adminRoutes.js # Admin-only endpoints (/api/admin/*)
├── sockets/chatSocket.js # Socket.IO room chat logic
├── public/index.html     # Browser console UI
├── tests/verify.js       # End-to-end integration test script
└── server.js             # Express + HTTP + Socket.IO entry point
```

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and ensure MongoDB is running locally:
   ```bash
   cp .env.example .env
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Run the verification suite (requires a local MongoDB instance):
   ```bash
   npm test
   ```

## API & Socket Summary

### Auth & Health
- `POST /api/auth/signup` — Register user (`username`, `email`, `password`, optional `role`)
- `POST /api/auth/login` — Sign in and receive JWT (`email`, `password`)
- `POST /api/auth/logout` — Clear auth cookie
- `GET /api/auth/me` — Get current user profile (JWT required)
- `GET /api/protected` — Sample protected endpoint (JWT required)
- `GET /api/health` — Server health and uptime

### Notes & Admin
- `POST /api/notes` — Create a note (JWT required)
- `GET /api/notes` — List authenticated user's notes (JWT required)
- `GET /api/notes/:id` — Fetch note by ID (owner or `admin`)
- `PUT /api/notes/:id` — Update note by ID (owner or `admin`)
- `DELETE /api/notes/:id` — Delete note by ID (owner or `admin`)
- `GET /api/notes/all` — List all notes (`admin` role)
- `GET /api/admin/users` — List all users (`admin` role)
- `GET /api/admin/events` — View recent `EventEmitter` logs (`admin` role)

### Socket.IO Events
- Client emits: `joinRoom` / `join`, `chatMessage` / `message`
- Server emits: `systemMessage`, `chatMessage`
