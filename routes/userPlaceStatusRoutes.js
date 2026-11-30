const express = require('express');
const router = express.Router();
const { requireAuth, requireVerified } = require('../middleware/auth');
const { objectIdParam } = require('../middleware/validateparams');
const controller = require('../controllers/userPlaceStatusController');

router.param('placeId', objectIdParam);

router.post('/status/:type/toggle', requireVerified, controller.toggleStatus);
router.get('/status/:placeId', requireAuth, controller.getStatusesForPlace);

module.exports = router;