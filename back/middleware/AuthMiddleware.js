const jwt = require('jsonwebtoken');

const verifyToken = (token) => jwt.verify(token, process.env.JWT_SECRET);

exports.authMiddleware = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
        return res.status(401).json({ message: 'No token provided' });
    }
    try {
        req.user = verifyToken(token);
    } catch {
        return res.status(401).json({ message: 'Invalid token' });
    }
    next();
};

// Same check for Socket.IO: the identity comes from the token, never from the client's payload.
exports.socketAuth = (socket, next) => {
    try {
        const { id, username } = verifyToken(socket.handshake.auth?.token);
        socket.data.user = { id, username };
    } catch {
        return next(new Error('Unauthorized'));
    }
    next();
};
