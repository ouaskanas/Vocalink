const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const callRoutes = require('./routes/calls');
const conversationRoutes = require('./routes/conversations');
const { createPresence } = require('./socket/presence');
const { createCalls } = require('./socket/callSocket');
const { createConferences } = require('./socket/conferenceSocket');
const { registerChatSocket } = require('./socket/chatSocket');

// Builds the HTTP + Socket.IO server without starting it, so tests can use it too.
exports.createServer = ({ origins, ringTimeout = 30_000, emptyTimeout = 60_000 }) => {
    const app = express();
    app.use(cors({ origin: origins }));
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/conversations', conversationRoutes);
    app.use('/api/calls', callRoutes);

    const server = http.createServer(app);
    const io = new Server(server, { cors: { origin: origins } });
    const presence = createPresence(io);
    registerChatSocket(io, presence);
    const busy = new Map(); // One call or conference at a time per user.
    io.on('connection', createCalls(io, presence, { busy, ringTimeout }));
    io.on('connection', createConferences(io, { busy, emptyTimeout }));

    app.locals.io = io;
    app.locals.presence = presence;

    return { server, io };
};
