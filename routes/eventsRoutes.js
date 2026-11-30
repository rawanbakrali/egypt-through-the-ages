const express = require('express');
const router = express.Router();
const { requireAdmin, requireVerified } = require('../middleware/auth');
const { eventSubmitLimiter, mapLookupLimiter } = require('../middleware/ratelimiters');
const eventsController = require('../controllers/eventsController');
const {
    handleValidationErrors,
    submitEventRules,
    createEventRules,
    updateEventRules,
    rejectEventRules
} = require('../middleware/validators/eventsValidators');

// Public
router.get('/events', eventsController.listEvents);
router.get('/event/:slug', eventsController.showEvent);
// Submitting needs a verified account (spam control + we know who submitted it)
router.post('/events/submit', eventSubmitLimiter, requireVerified, submitEventRules, handleValidationErrors, eventsController.submitEvent);

// Admin
router.post('/admin/map-lookup', requireAdmin, mapLookupLimiter, eventsController.mapLookup);
router.delete('/admin/rejected-events', requireAdmin, eventsController.deleteRejected);
router.post('/admin/events', requireAdmin, createEventRules, handleValidationErrors, eventsController.createEvent);
router.put('/admin/events/:slug', requireAdmin, updateEventRules, handleValidationErrors, eventsController.updateEvent);
router.delete('/admin/events/:slug', requireAdmin, eventsController.deleteEvent);
router.post('/admin/events/:slug/approve', requireAdmin, eventsController.approveEvent);
router.post('/admin/events/:slug/reject', requireAdmin, rejectEventRules, handleValidationErrors, eventsController.rejectEvent);

module.exports = router;