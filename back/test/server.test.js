// Needs the local MongoDB: docker compose up -d
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes, randomUUID, createHash, createHmac } = require('node:crypto');
const mongoose = require('mongoose');
const { TokenVerifier } = require('livekit-server-sdk');
const { io: connect } = require('socket.io-client');

process.env.JWT_SECRET = 'test-secret';
const { createServer } = require('../app');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');

const ORIGIN = 'http://localhost:5173';
const RING_TIMEOUT = 1000;
const EMPTY_TIMEOUT = 500;
let backend, url, alice, bob, carol, conversationId;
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
// The server never decrypts anything: stand-ins with the right shape are enough.
const fakeKey = (bytes) => randomBytes(bytes).toString('base64url');
const authKeyOf = (username) => createHash('sha256').update(username).digest('base64url');
const encrypted = (text) => `v1.${Buffer.from(text).toString('base64url')}`;
const account = (username) => ({
    username,
    email: `${username}@example.test`,
    authKey: authKeyOf(username),
    publicKey: fakeKey(32),
    encryptedPrivateKey: fakeKey(72)
});
const register = (username) => request('/api/auth/register', { body: account(username) });
const open = (token) => {
    const socket = connect(url, { auth: { token }, forceNew: true, reconnection: false });
    sockets.push(socket);
    return socket;
};
const nextEvent = async (socket, event) =>
    (await once(socket, event, { signal: AbortSignal.timeout(5000) }))[0];
const openWith = (session, username) =>
    request('/api/conversations', { token: session.token, body: { username } });
const history = (session, query = '') =>
    request(`/api/conversations/${conversationId}/messages${query}`, { token: session.token });
const connected = async (session) => {
    const socket = open(session.token);
    await nextEvent(socket, 'connect');
    return socket;
};
// Collects everything a socket receives for that event, to prove what it did NOT get.
const record = (socket, event) => {
    const seen = [];
    socket.on(event, (data) => seen.push(data));
    return seen;
};

before(async () => {
    // Fresh database per run: never touches the development data.
    await mongoose.connect(`mongodb://127.0.0.1:27017/vocalink_test_${process.pid}`, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([User.init(), Conversation.init(), Message.init()]);
    backend = createServer({ origins: [ORIGIN], ringTimeout: RING_TIMEOUT, emptyTimeout: EMPTY_TIMEOUT });
    await new Promise((resolve) => backend.server.listen(0, resolve));
    url = `http://localhost:${backend.server.address().port}`;
    alice = (await register('alice')).data;
    bob = (await register('bob')).data;
    carol = (await register('carol')).data;
    conversationId = (await openWith(alice, 'bob')).data.id;
});

after(async () => {
    sockets.forEach((s) => s.disconnect());
    if (backend) await backend.io.close();
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});

test('register returns the user and hashes the auth key', async () => {
    assert.equal(alice.user.username, 'alice');
    assert.ok(alice.user.id && alice.token);
    assert.notEqual((await User.findById(alice.user.id)).authHash, authKeyOf('alice'));
});

test('register rejects duplicates, malformed keys and raw passwords', async () => {
    assert.equal((await register('alice')).status, 400);
    for (const bad of [{ authKey: 'password1' }, { authKey: { a: 1 } }, { publicKey: fakeKey(31) },
        { encryptedPrivateKey: undefined }, { username: ' ' }]) {
        assert.equal((await request('/api/auth/register', { body: { ...account('dave'), ...bad } })).status, 400);
    }
});

test('login works and does not reveal which emails exist', async () => {
    const login = (email, authKey) => request('/api/auth/login', { body: { email, authKey } });
    const ok = await login('alice@example.test', authKeyOf('alice'));
    assert.equal(ok.status, 200);
    assert.equal(ok.data.encryptedPrivateKey, alice.encryptedPrivateKey);
    const wrong = await login('alice@example.test', fakeKey(32));
    const unknown = await login('nobody@example.test', fakeKey(32));
    assert.equal(wrong.status, 401);
    assert.deepEqual([wrong.status, wrong.data], [unknown.status, unknown.data]);
    assert.equal((await login({ $ne: null }, fakeKey(32))).status, 400);
});

test('conversations require a valid token', async () => {
    assert.equal((await request('/api/conversations')).status, 401);
    assert.equal((await request('/api/conversations', { token: 'bad' })).status, 401);
    assert.equal((await request('/api/conversations', { token: alice.token })).status, 200);
});

test('CORS allows only the configured origin', async () => {
    const ok = await request('/api/conversations', { token: alice.token });
    assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
    const other = await fetch(url + '/api/conversations', { headers: { Origin: 'http://evil.test' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('sockets without a valid token are refused', async () => {
    for (const token of [undefined, 'bad']) {
        assert.equal((await nextEvent(open(token), 'connect_error')).message, 'Unauthorized');
    }
});

test('a pair of users shares a single conversation', async () => {
    const again = await openWith(bob, 'alice');
    assert.equal(again.status, 200);
    assert.equal(again.data.id, conversationId);
    assert.equal(again.data.contact.username, 'alice');
    assert.equal(again.data.contact.publicKey, (await User.findById(alice.user.id)).publicKey);
    assert.equal((await openWith(alice, 'alice')).status, 400);
    assert.equal((await openWith(alice, 'nobody')).status, 404);
    assert.equal((await openWith(alice, { $ne: null })).status, 400);

    await register('erin');
    const erin = (await request('/api/auth/login', { body: { email: 'erin@example.test', authKey: authKeyOf('erin') } })).data;
    const both = await Promise.all([openWith(erin, 'carol'), openWith(carol, 'erin')]);
    assert.equal(both[0].data.id, both[1].data.id);
});

test('messages reach both participants, dated, with an unforgeable sender', async () => {
    const [a, b, c] = await Promise.all([connected(alice), connected(bob), connected(carol)]);
    const leaked = record(c, 'newMessage');
    const received = [nextEvent(a, 'newMessage'), nextEvent(b, 'newMessage')];

    const sent = await a.emitWithAck('chatMessage', { conversationId, content: encrypted('hi'), senderId: bob.user.id });
    assert.equal(sent.ok, true);
    for (const message of await Promise.all(received)) {
        assert.equal(message.content, encrypted('hi'));
        assert.equal(message.senderId, alice.user.id);
        assert.ok(message.createdAt);
    }

    for (const payload of [null, { conversationId, content: 'plain text' }, { conversationId, content: encrypted('x'.repeat(13000)) },
        { conversationId: 'bad', content: encrypted('x') },
        { conversationId: { $ne: null }, content: encrypted('x') }]) {
        assert.equal((await a.emitWithAck('chatMessage', payload)).ok, false);
    }

    const list = (await request('/api/conversations', { token: bob.token })).data;
    assert.equal(list.length, 1);
    assert.equal(list[0].lastMessage.content, encrypted('hi'));

    // A round trip on carol's socket flushes anything that would have been sent to her.
    assert.equal((await c.emitWithAck('chatMessage', { conversationId, content: encrypted('intrusion') })).ok, false);
    assert.deepEqual(leaked, []);
    [a, b, c].forEach((s) => s.disconnect());
});

test('outsiders cannot read a conversation', async () => {
    assert.equal((await history(alice)).status, 200);
    assert.equal((await history(carol)).status, 404);
    const list = (await request('/api/conversations', { token: carol.token })).data;
    assert.ok(list.every((c) => c.id !== conversationId));
});

test('history is paginated without gaps or repeats', async () => {
    await Message.deleteMany({ conversation: conversationId });
    await Message.insertMany(Array.from({ length: 120 }, (_, i) => (
        { conversation: conversationId, sender: alice.user.id, content: String(i) }
    )));
    const seen = [];
    let page, query = '';
    do {
        page = (await history(bob, query)).data;
        seen.unshift(...page.messages.map((m) => Number(m.content)));
        query = `?before=${page.messages[0].id}`;
    } while (page.hasMore);
    assert.deepEqual(seen, Array.from({ length: 120 }, (_, i) => i));
    assert.equal((await history(bob, '?before=bad')).status, 400);
});

test('presence reaches contacts only, and lasts until the last tab closes', async () => {
    const [b, c] = await Promise.all([connected(bob), connected(carol)]);
    const leaked = record(c, 'presence');
    const aliceSeenByBob = async () =>
        (await request('/api/conversations', { token: bob.token })).data[0].contact.online;

    const online = nextEvent(b, 'presence');
    const tab1 = await connected(alice);
    assert.deepEqual(await online, { userId: alice.user.id, online: true });
    const tab2 = await connected(alice);

    const events = record(b, 'presence');
    tab1.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepEqual(events, []);
    assert.equal(await aliceSeenByBob(), true);

    const offline = nextEvent(b, 'presence');
    tab2.disconnect();
    assert.deepEqual(await offline, { userId: alice.user.id, online: false });
    assert.equal(await aliceSeenByBob(), false);
    assert.deepEqual(leaked.filter((p) => p.userId === alice.user.id), []);
    [b, c].forEach((s) => s.disconnect());
});

test('a new contact appears live on the other side', async () => {
    const c = await connected(carol);
    const incoming = nextEvent(c, 'conversation');
    assert.equal((await openWith(alice, 'carol')).status, 201);
    const conversation = await incoming;
    assert.equal(conversation.contact.username, 'alice');
    c.disconnect();
});

test('TURN credentials are temporary and never expose the secret', async () => {
    assert.equal((await request('/api/calls/ice-servers')).status, 401);
    assert.deepEqual((await request('/api/calls/ice-servers', { token: alice.token })).data, { iceServers: [] });

    Object.assign(process.env, { TURN_URLS: 'turn:a.test, turn:b.test', TURN_SECRET: 'turn-secret' });
    const { data } = await request('/api/calls/ice-servers', { token: alice.token });
    delete process.env.TURN_URLS;
    const [{ urls, username, credential }] = data.iceServers;
    assert.deepEqual(urls, ['turn:a.test', 'turn:b.test']);
    assert.ok(Number(username.split(':')[0]) > Date.now() / 1000);
    assert.equal(credential, createHmac('sha1', 'turn-secret').update(username).digest('base64'));
    assert.ok(!JSON.stringify(data).includes('turn-secret'));
});

// Starts a call from alice to bob and returns its id once it rings.
const ring = async (a, b) => {
    const incoming = nextEvent(b, 'call:incoming');
    const { ok, callId } = await a.emitWithAck('call:start', { conversationId, video: true });
    assert.equal(ok, true);
    assert.deepEqual(await incoming, { callId, conversationId, video: true });
    return callId;
};

test('a call rings everywhere, connects one tab and relays signals only between the two', async () => {
    const [a, b1, b2, c] = await Promise.all([connected(alice), connected(bob), connected(bob), connected(carol)]);
    const callId = await ring(a, b1);
    const data = encrypted('signal');

    assert.equal((await a.emitWithAck('call:signal', { callId, data })).ok, false); // not answered yet
    assert.equal((await c.emitWithAck('call:accept', { callId })).ok, false);

    const accepted = nextEvent(a, 'call:accepted');
    const elsewhere = nextEvent(b2, 'call:ended');
    assert.equal((await b1.emitWithAck('call:accept', { callId })).ok, true);
    await accepted;
    assert.equal((await elsewhere).reason, 'answered-elsewhere');
    assert.equal((await b2.emitWithAck('call:accept', { callId })).ok, false);

    const relayed = nextEvent(b1, 'call:signal');
    await a.emitWithAck('call:signal', { callId, data });
    assert.deepEqual(await relayed, { callId, data });
    for (const outsider of [b2, c]) {
        assert.equal((await outsider.emitWithAck('call:signal', { callId, data })).ok, false);
        await outsider.emitWithAck('call:end', { callId }); // must have no effect
    }
    assert.equal((await a.emitWithAck('call:signal', { callId, data: 'plain' })).ok, false);

    // Longer than the ring timeout: an answered call must not be cut by it.
    await new Promise((resolve) => setTimeout(resolve, RING_TIMEOUT + 100));
    assert.equal((await b1.emitWithAck('call:signal', { callId, data })).ok, true);

    const ended = nextEvent(b1, 'call:ended');
    await a.emitWithAck('call:end', { callId });
    assert.equal((await ended).reason, 'ended');
    [a, b1, b2, c].forEach((s) => s.disconnect());
});

test('calls can be declined, cancelled, missed or cut, and free both people', async () => {
    const [a, b] = await Promise.all([connected(alice), connected(bob)]);

    let callId = await ring(a, b);
    let ended = nextEvent(a, 'call:ended');
    await b.emitWithAck('call:end', { callId });
    assert.equal((await ended).reason, 'declined');

    callId = await ring(a, b);
    ended = nextEvent(b, 'call:ended');
    await a.emitWithAck('call:end', { callId });
    assert.equal((await ended).reason, 'cancelled');

    await ring(a, b);
    const both = [nextEvent(a, 'call:ended'), nextEvent(b, 'call:ended')];
    assert.deepEqual((await Promise.all(both)).map((e) => e.reason), ['no-answer', 'no-answer']);

    callId = await ring(a, b);
    await b.emitWithAck('call:accept', { callId });
    ended = nextEvent(a, 'call:ended');
    b.disconnect();
    assert.equal((await ended).reason, 'disconnected');
    a.disconnect();
});

test('calls are refused to outsiders, offline contacts and busy people', async () => {
    const start = (socket, id = conversationId) => socket.emitWithAck('call:start', { conversationId: id });
    const a = await connected(alice);
    // Bob's previous socket may still be closing on the server.
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.match((await start(a)).error, /offline/);

    const [b, c] = await Promise.all([connected(bob), connected(carol)]);
    assert.match((await start(c)).error, /not found/);

    const results = await Promise.all([start(a), start(b)]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    const withAlice = (await openWith(carol, 'alice')).data.id;
    assert.match((await start(c, withAlice)).error, /already in a call/);
    [a, b, c].forEach((s) => s.disconnect());
});

const LIVEKIT = {
    LIVEKIT_URL: 'ws://127.0.0.1:9', LIVEKIT_API_KEY: 'test', LIVEKIT_API_SECRET: 'x'.repeat(32)
};
const startConference = async (socket) => {
    const conferenceId = randomUUID();
    const reply = await socket.emitWithAck('conference:start', { conferenceId, key: encrypted('host key') });
    return { conferenceId, ...reply };
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('only invited people get access to a conference', async () => {
    const [a, b, c] = await Promise.all([connected(alice), connected(bob), connected(carol)]);
    assert.match((await startConference(a)).error, /not set up/);
    Object.assign(process.env, LIVEKIT);

    const { ok, conferenceId, url, token } = await startConference(a);
    assert.equal(ok, true);
    assert.equal(url, LIVEKIT.LIVEKIT_URL);
    const claims = await new TokenVerifier('test', LIVEKIT.LIVEKIT_API_SECRET).verify(token);
    assert.equal(claims.sub, alice.user.id);
    assert.equal(claims.video.room, conferenceId);
    assert.ok(!claims.video.roomAdmin);

    const uninvited = record(c, 'conference:invited');
    const invited = nextEvent(b, 'conference:invited');
    const key = encrypted('key for bob');
    assert.equal((await a.emitWithAck('conference:invite', { conferenceId, conversationId, key: 'plain' })).ok, false);
    assert.equal((await a.emitWithAck('conference:invite', { conferenceId, conversationId, key })).ok, true);
    const expected = {
        conferenceId, conversationId, key, host: { id: alice.user.id, username: 'alice' }
    };
    assert.deepEqual(await invited, expected);
    assert.deepEqual((await b.emitWithAck('conference:list', {})).invitations, [expected]);

    // Carol was not invited: she can neither see, join, invite nor end.
    assert.deepEqual((await c.emitWithAck('conference:list', {})).invitations, []);
    assert.equal((await c.emitWithAck('conference:join', { conferenceId })).ok, false);
    assert.equal((await c.emitWithAck('conference:start', { conferenceId, key })).ok, false);
    assert.deepEqual(uninvited, []);

    assert.equal((await b.emitWithAck('conference:join', { conferenceId })).ok, true);
    const withCarol = (await openWith(bob, 'carol')).data.id;
    assert.match((await b.emitWithAck('conference:invite', { conferenceId, conversationId: withCarol, key })).error, /host/);
    assert.equal((await b.emitWithAck('conference:end', { conferenceId })).ok, false);

    // Being in a conference counts as being in a call.
    assert.match((await c.emitWithAck('call:start', { conversationId: withCarol })).error, /already in a call/);
    assert.match((await startConference(b)).error, /already in a call/);

    const ended = nextEvent(b, 'conference:ended');
    assert.equal((await a.emitWithAck('conference:end', { conferenceId })).ok, true);
    assert.deepEqual(await ended, { conferenceId });
    assert.equal((await b.emitWithAck('conference:join', { conferenceId })).ok, false);
    assert.equal((await startConference(b)).ok, true); // free again
    [a, b, c].forEach((s) => s.disconnect());
    await pause(EMPTY_TIMEOUT + 100);
});

test('a conference survives a reconnection but not being left empty', async () => {
    const a1 = await connected(alice);
    const { conferenceId } = await startConference(a1);
    // Back on a new socket before the old one is known to be dead: its end must then change nothing.
    const a2 = await connected(alice);
    assert.equal((await a2.emitWithAck('conference:join', { conferenceId })).ok, true);
    a1.disconnect();
    await pause(EMPTY_TIMEOUT + 200);
    assert.equal((await a2.emitWithAck('conference:list', {})).invitations.length, 1);

    const ended = nextEvent(a2, 'conference:ended');
    await a2.emitWithAck('conference:leave', { conferenceId });
    assert.equal((await a2.emitWithAck('conference:list', {})).invitations.length, 1);
    assert.deepEqual(await ended, { conferenceId });
    a2.disconnect();
});

test('a declined invitation gives no more access', async () => {
    const [a, b] = await Promise.all([connected(alice), connected(bob)]);
    const { conferenceId } = await startConference(a);
    await a.emitWithAck('conference:invite', { conferenceId, conversationId, key: encrypted('k') });
    await b.emitWithAck('conference:decline', { conferenceId });
    assert.equal((await b.emitWithAck('conference:join', { conferenceId })).ok, false);
    await a.emitWithAck('conference:end', { conferenceId });
    [a, b].forEach((s) => s.disconnect());
});
