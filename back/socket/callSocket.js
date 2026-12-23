const { randomUUID } = require('node:crypto');
const Conversation = require('../models/Conversation');
const { isEncrypted } = require('./encrypted');
const { createHandler, refuse } = require('./handler');
const { userRoom } = require('./presence');

const MAX_SIGNAL_LENGTH = 100_000;

// Puts two people in touch. Audio and video never come through here, and the signals relayed
// between browsers are encrypted. Calls live in memory: they end if the server restarts.
// `busy` (userId -> call or conference id) is shared with the conferences.
exports.createCalls = (io, presence, { busy, ringTimeout }) => {
    // callId -> { id, conversationId, caller: { userId, socketId }, callee: { userId, socketId }, timer }
    // The callee's socketId is null while it rings, since all their tabs ring.
    const calls = new Map();

    const finish = (call, reason, exceptSocketId) => {
        clearTimeout(call.timer);
        calls.delete(call.id);
        busy.delete(call.caller.userId);
        busy.delete(call.callee.userId);
        const callee = call.callee.socketId ?? userRoom(call.callee.userId);
        io.to([call.caller.socketId, callee])
            .except(exceptSocketId ?? [])
            .emit('call:ended', { callId: call.id, reason });
    };

    return (socket) => {
        const { id: userId } = socket.data.user;

        const handle = createHandler(socket);

        handle('call:start', async ({ conversationId, video }) => {
            const conversation = await Conversation.findForUser(conversationId, userId);
            if (!conversation) return refuse('Conversation not found');
            // No await from here on, so two calls cannot both pass these checks.
            const calleeId = conversation.participants.map(String).find((id) => id !== userId);
            if (!socket.connected) return refuse('Disconnected');
            if (busy.has(userId)) return refuse('You are already in a call');
            if (!presence.isOnline(calleeId)) return refuse('This contact is offline');
            if (busy.has(calleeId)) return refuse('This contact is already in a call');

            const call = {
                id: randomUUID(),
                conversationId: conversation.id,
                caller: { userId, socketId: socket.id },
                callee: { userId: calleeId, socketId: null }
            };
            call.timer = setTimeout(() => finish(call, 'no-answer'), ringTimeout);
            calls.set(call.id, call);
            busy.set(userId, call.id);
            busy.set(calleeId, call.id);
            io.to(userRoom(calleeId)).emit('call:incoming', {
                callId: call.id, conversationId: call.conversationId, video: video === true
            });
            return { ok: true, callId: call.id };
        });

        handle('call:accept', ({ callId }) => {
            const call = calls.get(callId);
            if (!call || call.callee.userId !== userId || call.callee.socketId) return refuse('This call is over');
            clearTimeout(call.timer);
            call.callee.socketId = socket.id;
            io.to(call.caller.socketId).emit('call:accepted', { callId });
            socket.to(userRoom(userId)).emit('call:ended', { callId, reason: 'answered-elsewhere' });
        });

        handle('call:signal', ({ callId, data }) => {
            const call = calls.get(callId);
            const { caller, callee } = call ?? {};
            const isParty = call && callee.socketId && [caller.socketId, callee.socketId].includes(socket.id);
            if (!isParty) return refuse('This call is over');
            if (!isEncrypted(data) || data.length > MAX_SIGNAL_LENGTH) return refuse('Invalid signal');
            const other = caller.socketId === socket.id ? callee : caller;
            io.to(other.socketId).emit('call:signal', { callId, data });
        });

        handle('call:end', ({ callId }) => {
            const call = calls.get(callId);
            if (!call) return;
            if (call.caller.socketId === socket.id) {
                finish(call, call.callee.socketId ? 'ended' : 'cancelled', socket.id);
            } else if (call.callee.socketId === socket.id) {
                finish(call, 'ended', socket.id);
            } else if (call.callee.userId === userId && !call.callee.socketId) {
                finish(call, 'declined', socket.id);
            }
        });

        socket.on('disconnect', () => {
            const call = calls.get(busy.get(userId));
            if (call && [call.caller.socketId, call.callee.socketId].includes(socket.id)) {
                finish(call, call.callee.socketId ? 'disconnected' : 'cancelled');
            }
        });
    };
};
