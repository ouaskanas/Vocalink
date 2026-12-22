const express = require('express');
const { authMiddleware } = require('../middleware/AuthMiddleware');
const { getRoomMessages } = require('../controller/MessageController');

const router = express.Router();

router.get('/:roomId', authMiddleware, getRoomMessages);

module.exports = router;
