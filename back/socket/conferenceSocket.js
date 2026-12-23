const Conversation = require('../models/Conversation');
const livekit = require('../config/livekit');
const { isEncrypted } = require('./encrypted');
const { createHandler, refuse } = require('./handler');
const { userRoom } = require('./presence');

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_KEY_LENGTH = 500;
const MAX_MEMBERS = 16;

const isWrappedKey = (value) => isEncrypted(value) && value.length <= MAX_KEY_LENGTH;

// Decides who may enter which conference. The media goes through LiveKit, encrypted with a key the host
// creates and hands to each guest through their private conversation: neither server can read it.
// Conferences live in memory. `busy` (userId -> call or conference id) is shared with the calls.
exports.createConferences = (io, { busy, emptyTimeout }) => {
    // id -> { id, host: { id, username }, members: Map(userId -> { conversationId, key }),
    //         present: Map(userId -> socketId), emptyTimer }
    const conferences = new Map();

    const invitation = ({ id, host, members }, userId) => ({ conferenceId: id, host, ...members.get(userId) });

    const end = (conference) => {
        clearTimeout(conference.emptyTimer);
        conferences.delete(conference.id);
        for (const userId of conference.present.keys()) busy.delete(userId);
        io.to([...conference.members.keys()].map(userRoom))
            .emit('conference:ended', { conferenceId: conference.id });
        livekit.closeRoom(conference.id);
    };

    const enter = (conference, userId, socketId) => {
        clearTimeout(conference.emptyTimer);
        conference.present.set(userId, socketId);
        busy.set(userId, conference.id);
    };

    // An empty conference stays open a little, so that a network failure or a page reload does not end it.
    const exit = (conference, userId) => {
        conference.present.delete(userId);
        busy.delete(userId);
        if (conference.present.size === 0) {
            clearTimeout(conference.emptyTimer);
            conference.emptyTimer = setTimeout(() => end(conference), emptyTimeout);
        }
    };

    return (socket) => {
        const { user } = socket.data;
        const handle = createHandler(socket);

        const isHere = (conference) => conference?.present.get(user.id) === socket.id;

        // `key` is the host's own copy, encrypted for themselves, to come back after a reload.
        handle('conference:start', async ({ conferenceId, key }) => {
            if (!livekit.isConfigured()) return refuse('Conferences are not set up on this server');
            if (typeof conferenceId !== 'string' || !UUID.test(conferenceId) || !isWrappedKey(key)) {
                return refuse('Invalid conference');
            }
            const access = await livekit.createAccess(conferenceId, user);
            if (!socket.connected) return refuse('Disconnected');
            if (conferences.has(conferenceId)) return refuse('Invalid conference');
            if (busy.has(user.id)) return refuse('You are already in a call');

            const conference = {
                id: conferenceId,
                host: user,
                members: new Map([[user.id, { conversationId: null, key }]]),
                present: new Map()
            };
            conferences.set(conferenceId, conference);
            enter(conference, user.id, socket.id);
            return { ok: true, ...access };
        });

        // Also used to come back after a disconnection, possibly before the old socket is known to be dead.
        handle('conference:join', async ({ conferenceId }) => {
            const known = conferences.get(conferenceId);
            if (!known?.members.has(user.id)) return refuse('This conference is over');
            const access = await livekit.createAccess(conferenceId, user);
            if (!socket.connected) return refuse('Disconnected');
            const conference = conferences.get(conferenceId);
            if (!conference?.members.has(user.id)) return refuse('This conference is over');
            if (busy.has(user.id) && busy.get(user.id) !== conferenceId) return refuse('You are already in a call');
            enter(conference, user.id, socket.id);
            return { ok: true, ...access };
        });

        handle('conference:invite', async ({ conferenceId, conversationId, key }) => {
            if (!isWrappedKey(key)) return refuse('Invalid key');
            const conversation = await Conversation.findForUser(conversationId, user.id);
            if (!conversation) return refuse('Conversation not found');
            const conference = conferences.get(conferenceId);
            if (!isHere(conference) || conference.host.id !== user.id) return refuse('Only the host can invite');
            const guestId = conversation.participants.map(String).find((id) => id !== user.id);
            if (conference.members.has(guestId)) return;
            if (conference.members.size >= MAX_MEMBERS) return refuse(`${MAX_MEMBERS} people at most`);
            conference.members.set(guestId, { conversationId: conversation.id, key });
            io.to(userRoom(guestId)).emit('conference:invited', invitation(conference, guestId));
        });

        // The conferences this user may enter, for a page that has just been opened.
        handle('conference:list', () => ({
            ok: true,
            invitations: [...conferences.values()]
                .filter((c) => c.members.has(user.id)).map((c) => invitation(c, user.id))
        }));

        handle('conference:decline', ({ conferenceId }) => {
            const conference = conferences.get(conferenceId);
            if (!conference || conference.host.id === user.id || conference.present.has(user.id)) return;
            conference.members.delete(user.id);
        });

        handle('conference:leave', ({ conferenceId }) => {
            const conference = conferences.get(conferenceId);
            if (isHere(conference)) exit(conference, user.id);
        });

        handle('conference:end', ({ conferenceId }) => {
            const conference = conferences.get(conferenceId);
            if (!conference || conference.host.id !== user.id) return refuse('Only the host can end the conference');
            end(conference);
        });

        socket.on('disconnect', () => {
            const conference = conferences.get(busy.get(user.id));
            if (isHere(conference)) exit(conference, user.id);
        });
    };
};
