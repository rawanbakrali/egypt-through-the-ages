const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chatController');
const { chatBurstLimiter, chatDailyLimiter } = require('../middleware/ratelimiters');

router.post('/chat', chatBurstLimiter, chatDailyLimiter, chatController.sendMessage);

module.exports = router;