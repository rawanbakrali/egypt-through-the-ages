const { body } = require('express-validator');
const { handleValidationErrors } = require('../errorHandlers');
const { isAllowedImageUrl, isHttpOrAssetUrl } = require('../../utils/imageUrl');

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const URL_OPTS = { protocols: ['http', 'https'], require_protocol: true };
const SUBMIT_CATEGORIES = ['Bazaar / Turathna', 'Book Club', 'History Talk', 'Workshop', 'Other'];
const BOOKING_VALUES = ['none', 'open', 'reserved'];
const MAX_DAYS_AHEAD = 730;
const DAY_MS = 86400000;

// Egypt's calendar day and clock, so "today" is the same for everyone
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const cairoNowTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// A real calendar date (rejects 2026-02-31), not in the past, at most two years ahead
function upcomingDate(value) {
    const parsed = typeof value === 'string' && DATE_RE.test(value) ? new Date(value + 'T00:00:00Z') : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        throw new Error('Please provide a valid date.');
    }
    if (value < cairoToday()) throw new Error('The event date cannot be in the past.');
    const limit = new Date(Date.now() + MAX_DAYS_AHEAD * DAY_MS).toISOString().slice(0, 10);
    if (value > limit) throw new Error('Events can be listed up to two years ahead.');
    return true;
}

// Optional end date for multi-day events: a real date, not before the start, and not absurdly long
function endAfterStart(maxDays) {
    return (value, { req }) => {
        if (!value) return true;
        const parsed = typeof value === 'string' && DATE_RE.test(value) ? new Date(value + 'T00:00:00Z') : null;
        if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
            throw new Error('Please provide a valid end date.');
        }
        const start = req.body.date;
        if (typeof start === 'string' && DATE_RE.test(start)) {
            if (value < start) throw new Error('The end date cannot be before the start date.');
            if (maxDays && (parsed - new Date(start + 'T00:00:00Z')) / DAY_MS > maxDays) {
                throw new Error(`Events can last up to ${maxDays} days.`);
            }
        }
        return true;
    };
}

// If the event is today, the time must still be ahead of us
function laterIfToday(value, { req }) {
    if (value && req.body.date === cairoToday() && value <= cairoNowTime()) {
        throw new Error('Please choose a time later today.');
    }
    return true;
}

// A pin needs both numbers (or neither)
const pairedWith = (other) => (value, { req }) => {
    if (value && !req.body[other]) throw new Error('Latitude and longitude must be set together.');
    return true;
};

const submitEventRules = [
    body('title').trim().notEmpty().withMessage('Event title is required.')
        .isLength({ min: 3, max: 150 }).withMessage('Event title must be 3–150 characters.'),
    body('description').trim().notEmpty().withMessage('Description is required.')
        .isLength({ min: 20, max: 2000 }).withMessage('Description must be 20–2000 characters.'),
    body('date').notEmpty().withMessage('Date is required.').custom(upcomingDate),
    body('endDate').optional({ checkFalsy: true }).custom(endAfterStart(90)),
    body('time').notEmpty().withMessage('Time is required.')
        .matches(TIME_RE).withMessage('Please provide a valid time.')
        .custom(laterIfToday),
    body('location').trim().notEmpty().withMessage('Location is required.')
        .isLength({ min: 3, max: 150 }).withMessage('Location must be 3–150 characters.'),
    body('category').trim().notEmpty().withMessage('Please select a category.')
        .isIn(SUBMIT_CATEGORIES).withMessage('Please choose a category from the list.'),
    body('ticketUrl').optional({ checkFalsy: true })
        .isURL(URL_OPTS).withMessage('Booking link must be a valid http(s) URL.'),
    body('image').optional({ checkFalsy: true }).trim()
        .custom(v => isAllowedImageUrl(v)).withMessage('Invalid image.'),
    body('lat').optional({ checkFalsy: true }).isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude.'),
    body('lng').optional({ checkFalsy: true }).isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude.')
];

const createEventRules = [
    body('title').trim().notEmpty().withMessage('Event title is required.')
        .isLength({ max: 150 }).withMessage('Event title must be under 150 characters.'),
    body('location').trim().notEmpty().withMessage('Location is required.')
        .isLength({ max: 150 }).withMessage('Location must be under 150 characters.'),
    body('image').trim().notEmpty().withMessage('An image is required.')
        .custom(v => isHttpOrAssetUrl(v)).withMessage('Invalid image.'),
    body('date').notEmpty().withMessage('Date is required.').custom(upcomingDate),
    body('endDate').optional({ checkFalsy: true }).custom(endAfterStart(365)),
    body('time').optional({ checkFalsy: true })
        .matches(TIME_RE).withMessage('Please provide a valid time.')
        .custom(laterIfToday),
    body('category').optional({ checkFalsy: true }).trim().isLength({ max: 60 }).withMessage('Category is too long.'),
    body('type').optional({ checkFalsy: true }).isIn(['official', 'business', 'community']).withMessage('Invalid event type.'),
    // The pin is optional now: without one, the event page maps the location text
    body('lat').optional({ checkFalsy: true }).isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude.').custom(pairedWith('lng')),
    body('lng').optional({ checkFalsy: true }).isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude.').custom(pairedWith('lat')),
    body('description').optional({ checkFalsy: true })
        .isLength({ max: 2000 }).withMessage('Description must be under 2000 characters.'),
    body('ticketUrl').optional({ checkFalsy: true })
        .isURL(URL_OPTS).withMessage('Booking link must be a valid http(s) URL.'),
    body('bookingStatus').optional({ checkFalsy: true })
        .isIn(BOOKING_VALUES).withMessage('Invalid booking option.')
        .custom((value, { req }) => {
            if (value === 'reserved' && !req.body.ticketUrl) throw new Error('A booking link is required when booking is required.');
            return true;
        }),
    body('featured').optional().isBoolean().withMessage('Invalid featured value.')
];

// Editing an existing event may keep an old date (e.g. fixing a typo in a past event)
const updateEventRules = [
    body('title').optional({ checkFalsy: true }).trim()
        .isLength({ max: 150 }).withMessage('Event title must be under 150 characters.'),
    body('location').optional({ checkFalsy: true }).trim()
        .isLength({ max: 150 }).withMessage('Location must be under 150 characters.'),
    body('image').optional({ checkFalsy: true }).trim()
        .custom(v => isHttpOrAssetUrl(v)).withMessage('Invalid image.'),
    body('description').optional({ checkFalsy: true })
        .isLength({ max: 2000 }).withMessage('Description must be under 2000 characters.'),
    body('bookingStatus').optional({ checkFalsy: true })
        .isIn(BOOKING_VALUES).withMessage('Invalid booking option.'),
    body('date').optional({ checkFalsy: true }).isISO8601().withMessage('Please provide a valid date.'),
    body('endDate').optional({ checkFalsy: true }).custom(endAfterStart(365)),
    body('time').optional({ checkFalsy: true }).matches(TIME_RE).withMessage('Please provide a valid time.'),
    body('category').optional({ checkFalsy: true }).trim().isLength({ max: 60 }).withMessage('Category is too long.'),
    body('ticketUrl').optional({ checkFalsy: true })
        .isURL(URL_OPTS).withMessage('Booking link must be a valid http(s) URL.'),
    body('featured').optional().isBoolean().withMessage('Invalid featured value.'),
    body('lat').optional({ checkFalsy: true }).isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude.').custom(pairedWith('lng')),
    body('lng').optional({ checkFalsy: true }).isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude.').custom(pairedWith('lat')),
    body('type').optional({ checkFalsy: true }).isIn(['official', 'business', 'community']).withMessage('Invalid event type.')
];

const rejectEventRules = [
    body('reason').optional({ checkFalsy: true }).isString().withMessage('Invalid reason.')
        .isLength({ max: 500 }).withMessage('The reason must be under 500 characters.')
];

module.exports = { handleValidationErrors, submitEventRules, createEventRules, updateEventRules, rejectEventRules };