const { AccessToken, RoomServiceClient } = require('livekit-server-sdk');

// The media server that carries conferences. Everything is optional: without it, only
// conferences are unavailable.
const settings = () => {
    const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
    return url && key && secret ? { url, key, secret } : null;
};

exports.isConfigured = () => settings() !== null;

// Lets one user into one room, for a short time: it is only checked when connecting.
exports.createAccess = async (room, { id, username }) => {
    const { url, key, secret } = settings();
    const token = new AccessToken(key, secret, { identity: id, name: username, ttl: '10m' });
    token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false });
    return { url, token: await token.toJwt() };
};

// Disconnects everyone who is still in the room.
exports.closeRoom = async (room) => {
    const { url, key, secret } = settings();
    try {
        await new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret).deleteRoom(room);
    } catch (error) {
        // Usually a room nobody entered, which does not exist there.
        console.error('Could not close the conference room:', error.message);
    }
};
