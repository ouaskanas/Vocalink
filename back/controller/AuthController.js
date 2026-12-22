const jwt = require('jsonwebtoken');
const User = require('../models/User');

const generateToken = (user) =>
    jwt.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET, { expiresIn: '7d' });

const authResponse = (user) => ({
    user: { id: user._id, username: user.username, email: user.email },
    token: generateToken(user)
});

const allStrings = (...values) => values.every((value) => typeof value === 'string' && value);

exports.register = async (req, res) => {
    const { username, email, password } = req.body ?? {};
    if (!allStrings(username, email, password)) {
        return res.status(400).json({ message: 'Username, email and password are required' });
    }
    try {
        const user = await User.create({ username, email, password });
        res.status(201).json(authResponse(user));
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: 'Username or email already in use' });
        }
        if (error.name === 'ValidationError') {
            return res.status(400).json({ message: Object.values(error.errors)[0].message });
        }
        console.error('Error during registration:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.login = async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!allStrings(email, password)) {
        return res.status(400).json({ message: 'Email and password are required' });
    }
    try {
        const user = await User.findOne({ email });
        // Same answer in both cases, so nobody can probe which emails have an account.
        if (!user || !(await user.comparePassword(password))) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        res.status(200).json(authResponse(user));
    } catch (error) {
        console.error('Error during login:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};
