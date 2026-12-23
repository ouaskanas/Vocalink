const refuse = (error) => ({ ok: false, error });

// Registers events whose handler returns the answer to send back, or nothing for a plain success.
const createHandler = (socket) => (event, handler) => socket.on(event, async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
        reply((await handler(payload ?? {})) ?? { ok: true });
    } catch (error) {
        console.error(`Error on ${event}:`, error);
        reply(refuse('Internal server error'));
    }
});

module.exports = { createHandler, refuse };
