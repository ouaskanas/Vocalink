// Needs the local MongoDB: docker compose up -d
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const mongoose = require('mongoose');
const { io: connect } = require('socket.io-client');

process.env.JWT_SECRET = 'test-secret';
const { createServer } = require('../app');
const User = require('../models/User');

const ORIGIN = 'http://localhost:5173';
let backend, url, alice, bob;
const sockets = [];

const request = async (path, { body, token } = {}) => {
    const res = await fetch(url + path, {
        method: body ? 'POST' : 'GET',
        headers: {
            'Content-Type': 'application/json',
            Origin: ORIGIN,
            ...(token && { Authorization: `Bearer ${token}` })
        },
        body: body && JSON.stringify(body)
    });
    return { status: res.status, headers: res.headers, data: await res.json() };
};
const register = (username) =>
    request('/api/auth/register', { body: { username, email: `${username}@example.test`, password: 'password1' } });
const open = (token) => {
    const socket = connect(url, { auth: { token }, forceNew: true, reconnection: false });
    sockets.push(socket);
    return socket;
};
const nextEvent = async (socket, event) =>
    (await once(socket, event, { signal: AbortSignal.timeout(5000) }))[0];
// Resolves once the server announces exactly these users as online.
const waitOnline = async (socket, ...names) => {
    for (;;) {
        const users = await nextEvent(socket, 'onlineUsers');
        if (users.map((u) => u.username).sort().join() === names.sort().join()) return;
    }
};

before(async () => {
    // Fresh database per run: never touches the development data.
    await mongoose.connect(`mongodb://127.0.0.1:27017/vocalink_test_${process.pid}`, { serverSelectionTimeoutMS: 5000 });
    await User.init();
    backend = createServer({ origins: [ORIGIN] });
    await new Promise((resolve) => backend.server.listen(0, resolve));
    url = `http://localhost:${backend.server.address().port}`;
    alice = (await register('alice')).data;
    bob = (await register('bob')).data;
});

after(async () => {
    sockets.forEach((s) => s.disconnect());
    if (backend) await backend.io.close();
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});

test('register returns the user and hashes the password', async () => {
    assert.equal(alice.user.username, 'alice');
    assert.ok(alice.user.id && alice.token);
    assert.notEqual((await User.findById(alice.user.id)).password, 'password1');
});

test('register rejects duplicates, short passwords and non-strings', async () => {
    assert.equal((await register('alice')).status, 400);
    const body = { username: 'carol', email: 'carol@example.test' };
    assert.equal((await request('/api/auth/register', { body: { ...body, password: '123' } })).status, 400);
    assert.equal((await request('/api/auth/register', { body: { ...body, password: { a: 1 } } })).status, 400);
});

test('login works and does not reveal which emails exist', async () => {
    const login = (email, password) => request('/api/auth/login', { body: { email, password } });
    assert.equal((await login('alice@example.test', 'password1')).status, 200);
    const wrong = await login('alice@example.test', 'nope');
    const unknown = await login('nobody@example.test', 'nope');
    assert.equal(wrong.status, 401);
    assert.deepEqual([wrong.status, wrong.data], [unknown.status, unknown.data]);
    assert.equal((await login({ $ne: null }, 'password1')).status, 400);
});

test('history requires a valid token', async () => {
    assert.equal((await request('/api/messages/room')).status, 401);
    assert.equal((await request('/api/messages/room', { token: 'bad' })).status, 401);
    assert.equal((await request('/api/messages/room', { token: alice.token })).status, 200);
});

test('CORS allows only the configured origin', async () => {
    const ok = await request('/api/messages/room', { token: alice.token });
    assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
    const other = await fetch(url + '/api/messages/room', { headers: { Origin: 'http://evil.test' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('sockets without a valid token are refused', async () => {
    for (const token of [undefined, 'bad']) {
        assert.equal((await nextEvent(open(token), 'connect_error')).message, 'Unauthorized');
    }
});

test('messages are dated and the sender cannot be forged', async () => {
    const [a, b] = [open(alice.token), open(bob.token)];
    await Promise.all([nextEvent(a, 'connect'), nextEvent(b, 'connect')]);

    const early = await a.emitWithAck('chatMessage', { roomId: 'r1', content: 'hi' });
    assert.equal(early.ok, false);

    await Promise.all([a.emitWithAck('joinRoom', 'r1'), b.emitWithAck('joinRoom', 'r1')]);
    const received = nextEvent(b, 'newMessage');
    const sent = await a.emitWithAck('chatMessage', { roomId: 'r1', content: 'hi', senderId: bob.user.id });
    assert.equal(sent.ok, true);
    const msg = await received;
    assert.equal(msg.sender.username, 'alice');
    assert.ok(msg.createdAt);

    assert.equal((await a.emitWithAck('chatMessage', null)).ok, false);

    await a.emitWithAck('chatMessage', { roomId: 'r1', content: 'second' });
    const { data } = await request('/api/messages/r1', { token: bob.token });
    assert.deepEqual(data.map((m) => m.content), ['second', 'hi']);

    const gone = waitOnline(b, 'bob');
    a.disconnect();
    await gone;
    b.disconnect();
});

test('a user stays online until the last tab closes', async () => {
    const watcher = open(bob.token);
    await nextEvent(watcher, 'connect');
    const joined = waitOnline(watcher, 'alice', 'bob');
    const [tab1, tab2] = [open(alice.token), open(alice.token)];
    await Promise.all([nextEvent(tab1, 'connect'), nextEvent(tab2, 'connect'), joined]);

    const afterFirst = waitOnline(watcher, 'alice', 'bob');
    tab1.disconnect();
    await afterFirst;
    const afterLast = waitOnline(watcher, 'bob');
    tab2.disconnect();
    await afterLast;
});
