const Message = require('../models/Message');
const { socketAuth } = require('../middleware/AuthMiddleware');

const isText = (value) => typeof value === 'string' && value.trim() !== '';

exports.registerChatSocket = (io) => {
    // userId -> { username, sockets }: a user stays online until their last tab closes.
    const online = new Map();

    const broadcastOnline = () => {
        io.emit('onlineUsers', Array.from(online, ([id, { username }]) => ({ id, username })));
    };

    io.use(socketAuth);

    io.on('connection', (socket) => {
        const { id: userId, username } = socket.data.user;

        if (!online.has(userId)) {
            online.set(userId, { username, sockets: new Set() });
        }
        online.get(userId).sockets.add(socket.id);
        broadcastOnline();

        socket.on('joinRoom', (room, ack) => {
            const ok = isText(room);
            if (ok) socket.join(room);
            if (typeof ack === 'function') ack(ok ? { ok } : { ok, error: 'Invalid room' });
        });

        socket.on('chatMessage', async (payload, ack) => {
            const reply = typeof ack === 'function' ? ack : () => {};
            const { roomId, content } = payload ?? {};
            if (!isText(roomId) || !isText(content)) {
                return reply({ ok: false, error: 'Invalid message' });
            }
            if (!socket.rooms.has(roomId)) {
                return reply({ ok: false, error: 'Join the room first' });
            }
            try {
                const msg = await Message.create({ sender: userId, content, room: roomId });
                io.to(roomId).emit('newMessage', {
                    _id: msg._id,
                    room: roomId,
                    content: msg.content,
                    sender: { _id: userId, username },
                    createdAt: msg.createdAt
                });
                reply({ ok: true });
            } catch (error) {
                console.error('Error saving message:', error);
                reply({ ok: false, error: 'Message not saved' });
            }
        });

        socket.on('disconnect', () => {
            const entry = online.get(userId);
            entry.sockets.delete(socket.id);
            if (entry.sockets.size === 0) online.delete(userId);
            broadcastOnline();
        });
    });
};
