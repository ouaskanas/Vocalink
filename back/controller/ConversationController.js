const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const { userRoom } = require('../socket/presence');

const PAGE_SIZE = 50;

// A conversation as seen by one of its participants. Expects both refs populated.
const toClient = (conversation, userId, presence) => {
    const contact = conversation.participants.find((p) => String(p._id) !== String(userId));
    return {
        id: conversation._id,
        contact: {
            id: contact._id,
            username: contact.username,
            publicKey: contact.publicKey,
            online: presence.isOnline(contact._id)
        },
        lastMessage: conversation.lastMessage?.toClient() ?? null,
        createdAt: conversation.createdAt
    };
};

const populated = (query) => query.populate('participants', 'username publicKey').populate('lastMessage');

const serverError = (res, action, error) => {
    console.error(`Error ${action}:`, error);
    res.status(500).json({ message: 'Internal server error' });
};

exports.listConversations = async (req, res) => {
    try {
        const conversations = await populated(Conversation.find({ participants: req.user.id }));
        res.json(conversations.map((c) => toClient(c, req.user.id, req.app.locals.presence)));
    } catch (error) {
        serverError(res, 'listing conversations', error);
    }
};

// Starts (or finds again) the private conversation with the user of that exact name.
exports.openConversation = async (req, res) => {
    const { username } = req.body ?? {};
    if (typeof username !== 'string' || !username.trim()) {
        return res.status(400).json({ message: 'Username is required' });
    }
    try {
        const contact = await User.findOne({ username: username.trim() }, '_id');
        if (!contact) return res.status(404).json({ message: 'User not found' });
        if (contact.id === req.user.id) {
            return res.status(400).json({ message: 'You cannot start a conversation with yourself' });
        }

        const key = Conversation.keyFor(req.user.id, contact.id);
        let created = false;
        if (!(await Conversation.exists({ key }))) {
            try {
                await Conversation.create({ key, participants: [req.user.id, contact._id] });
                created = true;
            } catch (error) {
                // Both users opened it at the same time: use the one that exists.
                if (error.code !== 11000) throw error;
            }
        }

        const conversation = await populated(Conversation.findOne({ key }));
        const { io, presence } = req.app.locals;
        if (created) {
            for (const id of [req.user.id, contact.id]) {
                io.to(userRoom(id)).emit('conversation', toClient(conversation, id, presence));
            }
        }
        res.status(created ? 201 : 200).json(toClient(conversation, req.user.id, presence));
    } catch (error) {
        serverError(res, 'opening conversation', error);
    }
};

// One page of history, oldest first. `before` is the id of the oldest message already loaded.
exports.listMessages = async (req, res) => {
    const { before } = req.query;
    if (before !== undefined && (typeof before !== 'string' || !mongoose.isValidObjectId(before))) {
        return res.status(400).json({ message: 'Invalid cursor' });
    }
    try {
        const conversation = await Conversation.findForUser(req.params.id, req.user.id);
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });

        const filter = { conversation: conversation._id, ...(before && { _id: { $lt: before } }) };
        const messages = await Message.find(filter).sort({ _id: -1 }).limit(PAGE_SIZE + 1);
        const hasMore = messages.length > PAGE_SIZE;
        res.json({ messages: messages.slice(0, PAGE_SIZE).reverse().map((m) => m.toClient()), hasMore });
    } catch (error) {
        serverError(res, 'fetching messages', error);
    }
};
