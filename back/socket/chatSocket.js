const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const { socketAuth } = require('../middleware/AuthMiddleware');
const { isEncrypted } = require('./encrypted');
const { userRoom } = require('./presence');

// The interface limits the text to 4000 characters, at most 12000 bytes, which gives about
// 16000 characters once encrypted.
const MAX_LENGTH = 16500;

exports.registerChatSocket = (io, presence) => {
    io.use(socketAuth);

    io.on('connection', (socket) => {
        const { id: userId } = socket.data.user;

        socket.join(userRoom(userId));
        presence.add(userId, socket.id);

        socket.on('chatMessage', async (payload, ack) => {
            const reply = typeof ack === 'function' ? ack : () => {};
            const { conversationId, content } = payload ?? {};
            if (!isEncrypted(content)) {
                return reply({ ok: false, error: 'Invalid message' });
            }
            if (content.length > MAX_LENGTH) {
                return reply({ ok: false, error: 'Message too long' });
            }
            try {
                const conversation = await Conversation.findForUser(conversationId, userId);
                if (!conversation) return reply({ ok: false, error: 'Conversation not found' });

                const message = await Message.create({ conversation: conversation._id, sender: userId, content });
                // $max: two simultaneous messages can never leave the older one as the last.
                await Conversation.updateOne({ _id: conversation._id }, { $max: { lastMessage: message._id } });

                io.to(conversation.participants.map(userRoom)).emit('newMessage', message.toClient());
                reply({ ok: true });
            } catch (error) {
                console.error('Error saving message:', error);
                reply({ ok: false, error: 'Message not saved' });
            }
        });

        socket.on('disconnect', () => presence.remove(userId, socket.id));
    });
};
