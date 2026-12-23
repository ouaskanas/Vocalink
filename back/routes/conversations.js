const express = require('express');
const { authMiddleware } = require('../middleware/AuthMiddleware');
const { listConversations, openConversation, listMessages } = require('../controller/ConversationController');

const router = express.Router();

router.use(authMiddleware);
router.get('/', listConversations);
router.post('/', openConversation);
router.get('/:id/messages', listMessages);

module.exports = router;
