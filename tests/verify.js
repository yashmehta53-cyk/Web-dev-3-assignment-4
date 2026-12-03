require('dotenv').config();

const assert = require('assert');
const mongoose = require('mongoose');

process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/secure_notes_chat_test';
process.env.PORT = '5055';

const { server, io, startServer } = require('../server');
const User = require('../models/User');

const BASE_URL = 'http://127.0.0.1:5055';

function connectSocketClient(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:5055/socket.io/?EIO=4&transport=websocket');
    const events = [];
    let connected = false;

    ws.addEventListener('message', (ev) => {
      const data = String(ev.data);
      if (data === '2') {
        ws.send('3');
        return;
      }
      if (data.startsWith('0')) {
        const connectFrame = token ? `40${JSON.stringify({ token })}` : '40';
        ws.send(connectFrame);
        return;
      }
      if (data.startsWith('40')) {
        connected = true;
        resolve({ ws, events });
        return;
      }
      if (data.startsWith('42')) {
        try {
          events.push(JSON.parse(data.slice(2)));
        } catch (_) {}
      }
      if (data.startsWith('44')) {
        reject(new Error(`Socket.IO connection rejected: ${data}`));
      }
    });

    ws.addEventListener('error', (err) => {
      if (!connected) reject(err);
    });
  });
}

async function waitForEvent(events, eventName, matcher, timeoutMs = 3000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const found = events.find(([name, payload]) => name === eventName && (!matcher || matcher(payload)));
    if (found) return found[1];
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for event "${eventName}"`);
}

async function runVerification() {
  await startServer();
  await mongoose.connection.dropDatabase();

  try {
    // 1. User registration & bcrypt hashing
    const signupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'alex',
        email: 'alex@example.com',
        password: 'password123',
      }),
    });
    assert.strictEqual(signupRes.status, 201);
    const signupBody = await signupRes.json();
    assert.strictEqual(signupBody.message, 'Account created successfully');
    assert.ok(signupBody.id);
    assert.strictEqual(signupBody.username, 'alex');

    const storedUser = await User.findById(signupBody.id);
    assert.ok(storedUser.password.startsWith('$2'), 'Password should be hashed with bcrypt');

    // Duplicate email rejected with 409
    const dupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'alex_dup',
        email: 'alex@example.com',
        password: 'password123',
      }),
    });
    assert.strictEqual(dupRes.status, 409);

    // 2. Login & JWT cookie/JSON issuance
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alex@example.com',
        password: 'password123',
      }),
    });
    assert.strictEqual(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.strictEqual(loginBody.message, 'Authenticated successfully');
    assert.ok(loginBody.token);
    const cookieHeader = loginRes.headers.get('set-cookie');
    assert.ok(cookieHeader && cookieHeader.includes('token='));

    // 3. Auth middleware enforcement
    const noTokenRes = await fetch(`${BASE_URL}/api/notes`);
    assert.strictEqual(noTokenRes.status, 403);

    const badTokenRes = await fetch(`${BASE_URL}/api/notes`, {
      headers: { Authorization: 'Bearer malformed.jwt.value' },
    });
    assert.strictEqual(badTokenRes.status, 401);

    const protectedRes = await fetch(`${BASE_URL}/api/protected`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.strictEqual(protectedRes.status, 200);
    const protectedBody = await protectedRes.json();
    assert.strictEqual(protectedBody.user.email, 'alex@example.com');

    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: `token=${loginBody.token}` },
    });
    assert.strictEqual(meRes.status, 200);
    const meBody = await meRes.json();
    assert.strictEqual(meBody.password, undefined);

    // 4. Notes CRUD
    const createNote1 = await fetch(`${BASE_URL}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({
        title: 'Sprint Plan',
        content: 'Verify auth routes and RBAC checks',
      }),
    });
    assert.strictEqual(createNote1.status, 201);
    const note1 = await createNote1.json();
    assert.strictEqual(note1.owner, signupBody.id);

    const createNote2 = await fetch(`${BASE_URL}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `token=${loginBody.token}`,
      },
      body: JSON.stringify({
        title: 'Socket Checklist',
        content: 'Test real-time chat room broadcast',
      }),
    });
    assert.strictEqual(createNote2.status, 201);
    const note2 = await createNote2.json();

    const listRes = await fetch(`${BASE_URL}/api/notes`, {
      headers: { Cookie: `token=${loginBody.token}` },
    });
    assert.strictEqual(listRes.status, 200);
    const myNotes = await listRes.json();
    assert.strictEqual(myNotes.length, 2);

    const blankUpdateRes = await fetch(`${BASE_URL}/api/notes/${note1._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ title: '   ' }),
    });
    assert.strictEqual(blankUpdateRes.status, 400);

    const updateRes = await fetch(`${BASE_URL}/api/notes/${note1._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ title: 'Updated Sprint Plan' }),
    });
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual((await updateRes.json()).title, 'Updated Sprint Plan');

    // 5. RBAC & ownership enforcement
    const nonAdminAllRes = await fetch(`${BASE_URL}/api/notes/all`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.strictEqual(nonAdminAllRes.status, 403);

    await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'maya', email: 'maya@example.com', password: 'secret99' }),
    });
    const mayaLogin = await (
      await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'maya@example.com', password: 'secret99' }),
      })
    ).json();

    const otherDeleteRes = await fetch(`${BASE_URL}/api/notes/${note1._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${mayaLogin.token}` },
    });
    assert.strictEqual(otherDeleteRes.status, 403);

    await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'sam',
        email: 'sam@example.com',
        password: 'adminsecret',
        role: 'admin',
      }),
    });
    const samLogin = await (
      await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sam@example.com', password: 'adminsecret' }),
      })
    ).json();

    const adminAllNotes = await fetch(`${BASE_URL}/api/notes/all`, {
      headers: { Authorization: `Bearer ${samLogin.token}` },
    });
    assert.strictEqual(adminAllNotes.status, 200);
    assert.strictEqual((await adminAllNotes.json()).length, 2);

    const adminUsersRes = await fetch(`${BASE_URL}/api/admin/users`, {
      headers: { Authorization: `Bearer ${samLogin.token}` },
    });
    assert.strictEqual(adminUsersRes.status, 200);
    assert.strictEqual((await adminUsersRes.json()).length, 3);

    const adminEventsRes = await fetch(`${BASE_URL}/api/admin/events`, {
      headers: { Authorization: `Bearer ${samLogin.token}` },
    });
    assert.strictEqual(adminEventsRes.status, 200);
    const logs = await adminEventsRes.json();
    assert.ok(logs.some((entry) => entry.type === 'user:signup'));
    assert.ok(logs.some((entry) => entry.type === 'note:created'));
    assert.ok(logs.some((entry) => entry.type === 'security:unauthorized'));

    const deleteRes = await fetch(`${BASE_URL}/api/notes/${note2._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.strictEqual(deleteRes.status, 200);

    // 6. Real-time Socket.IO chat
    const clientA = await connectSocketClient(samLogin.token);
    const clientB = await connectSocketClient(mayaLogin.token);

    clientA.ws.send('42' + JSON.stringify(['joinRoom', { room: 'general' }]));
    clientB.ws.send('42' + JSON.stringify(['joinRoom', { room: 'general' }]));

    await waitForEvent(clientB.events, 'systemMessage', (p) => p.message.includes('maya joined #general'));

    clientA.ws.send('42' + JSON.stringify(['chatMessage', { room: 'general', message: 'Hello everyone, chat is live' }]));
    const msg = await waitForEvent(
      clientB.events,
      'chatMessage',
      (p) => p.sender === 'sam' && p.message === 'Hello everyone, chat is live'
    );
    assert.strictEqual(msg.room, 'general');

    clientA.ws.close();
    clientB.ws.close();

    console.log('\nAll verification checks passed!');
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    io.close();
    server.close();
  }
}

runVerification().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
