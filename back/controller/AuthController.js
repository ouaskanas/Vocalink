const jwt = require('jsonwebtoken');
const User = require('../models/User');

const generateToken = (user) =>
    jwt.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET, { expiresIn: '7d' });

const authResponse = (user) => ({
    user: { id: user._id, username: user.username, email: user.email },
    encryptedPrivateKey: user.encryptedPrivateKey,
    token: generateToken(user)
});

const isText = (value) => typeof value === 'string' && value.trim() !== '';

// Unpadded URL-safe base64 of exactly that many bytes.
const isKey = (value, bytes) =>
    typeof value === 'string' && value.length === Math.ceil((bytes * 4) / 3) && /^[\w-]+$/.test(value);

const KEY_BYTES = 32;
const WRAPPED_KEY_BYTES = 24 + 16 + 32; // nonce + authentication tag + private key

exports.register = async (req, res) => {
    const { username, email, authKey, publicKey, encryptedPrivateKey } = req.body ?? {};
    if (!isText(username) || !isText(email)) {
        return res.status(400).json({ message: 'Username and email are required' });
    }
    if (!isKey(authKey, KEY_BYTES) || !isKey(publicKey, KEY_BYTES) || !isKey(encryptedPrivateKey, WRAPPED_KEY_BYTES)) {
        return res.status(400).json({ message: 'Invalid keys' });
    }
    try {
        const authHash = await User.hashAuthKey(authKey);
        const user = await User.create({ username, email, authHash, publicKey, encryptedPrivateKey });
        res.status(201).json(authResponse(user));
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: 'Username or email already in use' });
        }
        console.error('Error during registration:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.login = async (req, res) => {
    const { email, authKey } = req.body ?? {};
    if (!isText(email) || !isKey(authKey, KEY_BYTES)) {
        return res.status(400).json({ message: 'Email and password are required' });
    }
    try {
        const user = await User.findOne({ email });
        // Same answer in both cases, so nobody can probe which emails have an account.
        if (!user || !(await user.checkAuthKey(authKey))) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        res.status(200).json(authResponse(user));
    } catch (error) {
        console.error('Error during login:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
