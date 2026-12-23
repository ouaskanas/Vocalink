const { createHmac } = require('node:crypto');

const CREDENTIAL_LIFETIME = 12 * 60 * 60; // seconds

const list = (value = '') => value.split(',').map((url) => url.trim()).filter(Boolean);

// Servers that help browsers reach each other. TURN credentials are temporary and signed with the
// secret shared with coturn (its "use-auth-secret" mode), so the secret itself never leaves here.
exports.getIceServers = (req, res) => {
    const { STUN_URLS, TURN_URLS, TURN_SECRET } = process.env;
    const iceServers = [];
    if (list(STUN_URLS).length) iceServers.push({ urls: list(STUN_URLS) });
    if (list(TURN_URLS).length && TURN_SECRET) {
        const username = `${Math.floor(Date.now() / 1000) + CREDENTIAL_LIFETIME}:vocalink`;
        const credential = createHmac('sha1', TURN_SECRET).update(username).digest('base64');
        iceServers.push({ urls: list(TURN_URLS), username, credential });
    }
    res.set('Cache-Control', 'no-store').json({ iceServers });
};
