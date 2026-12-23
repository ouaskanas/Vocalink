const express = require('express');
const { authMiddleware } = require('../middleware/AuthMiddleware');
const { getIceServers } = require('../controller/CallController');

const router = express.Router();

router.get('/ice-servers', authMiddleware, getIceServers);

module.exports = router;
