const express = require('express');
const router = express.Router();
const { requireVerified, requireAdmin } = require('../middleware/auth');
const { objectIdParam } = require('../middleware/validateparams');
const bookingsController = require('../controllers/bookingsController');

router.param('id', objectIdParam);

router.post('/bookings', requireVerified, bookingsController.setStatus);
router.patch('/admin/bookings/:id', requireAdmin, bookingsController.adminSetStatus);

module.exports = router;