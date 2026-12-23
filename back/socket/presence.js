const Conversation = require('../models/Conversation');

const userRoom = (userId) => `user:${userId}`;

// Tracks who is online and tells only the people they have a conversation with.
exports.createPresence = (io) => {
    const sockets = new Map(); // userId -> Set of socket ids

    const isOnline = (userId) => sockets.has(String(userId));

    const announce = async (userId) => {
        try {
            const conversations = await Conversation.find({ participants: userId }, 'participants').lean();
            const rooms = conversations
                .flatMap((c) => c.participants.map(String))
                .filter((id) => id !== userId)
                .map(userRoom);
            // Read the state after the query: it may have changed meanwhile.
            if (rooms.length) io.to(rooms).emit('presence', { userId, online: isOnline(userId) });
        } catch (error) {
            console.error('Error announcing presence:', error);
        }
    };

    return {
        isOnline,
        add(userId, socketId) {
            if (sockets.has(userId)) {
                sockets.get(userId).add(socketId);
                return;
            }
            sockets.set(userId, new Set([socketId]));
            announce(userId);
        },
        remove(userId, socketId) {
            const own = sockets.get(userId);
            own.delete(socketId);
            if (own.size > 0) return;
            sockets.delete(userId);
            announce(userId);
        }
    };
};

exports.userRoom = userRoom;
