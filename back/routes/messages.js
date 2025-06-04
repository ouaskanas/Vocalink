const express = require('express');
const Message = require('../models/Message');

const router = express.Router();

router.get('/:roomId', async (req, res) => {
    try{
        const messages = await Message.find({ room: req.params.roomId })
            .populate('sender', 'username')
            .sort({ createdAt: -1 });
        res.status(200).json(messages);
    } catch (error) {
        console.error("Error fetching messages:", error);
        res.status(500).json({ message: "Internal server error" });
    }
});
module.exports = router;