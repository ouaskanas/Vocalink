const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const messageRoutes = require('./routes/messages');
const { registerChatSocket } = require('./socket/chatSocket');

// Builds the HTTP + Socket.IO server without starting it, so tests can use it too.
exports.createServer = ({ origins }) => {
    const app = express();
    app.use(cors({ origin: origins }));
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    app.use('/api/messages', messageRoutes);

    const server = http.createServer(app);
    const io = new Server(server, { cors: { origin: origins } });
    registerChatSocket(io);

    return { server, io };
};
