const express = require('express');
const router = express.Router();
const { requireAdmin, requireVerified } = require('../middleware/auth');
const { uploadLimiter } = require('../middleware/rateLimiters');
const uploadController = require('../controllers/uploadController');

router.post('/admin/upload', requireAdmin, uploadController.uploadImage);
router.post('/upload', uploadLimiter, requireVerified, uploadController.uploadImage);

module.exports = router;