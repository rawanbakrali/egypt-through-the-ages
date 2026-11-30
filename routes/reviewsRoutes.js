const express = require('express');
const router = express.Router();
const { requireAuth, requireVerified } = require('../middleware/auth');
const reviewsController = require('../controllers/reviewsController');
const { handleValidationErrors, createReviewRules } = require('../middleware/validators/reviewsValidators');

router.post('/reviews', requireVerified, createReviewRules, handleValidationErrors, reviewsController.createReview);
router.delete('/reviews/:id', requireAuth, reviewsController.deleteReview);
router.get('/reviews/place/:placeId', reviewsController.getReviewsForPlace); // public
router.get('/reviews/event/:eventId', reviewsController.getReviewsForEvent); // public

module.exports = router;