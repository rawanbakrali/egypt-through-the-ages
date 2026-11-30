const { body } = require('express-validator');
const { handleValidationErrors } = require('../errorHandlers');
const { isAllowedImageUrl } = require('../../utils/imageUrl');

const createReviewRules = [
    body('placeId')
        .optional({ checkFalsy: true })
        .isMongoId().withMessage('Invalid place.'),
    body('eventId')
        .optional({ checkFalsy: true })
        .isMongoId().withMessage('Invalid event.'),
    body().custom((payload) => {
        if (!payload.placeId === !payload.eventId) {
            throw new Error('Specify either a place or an event to review, not both.');
        }
        return true;
    }),
    body('rating')
        .notEmpty().withMessage('A star rating is required.')
        .isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5.'),
    body('reviewText')
        .optional({ checkFalsy: true })
        .isString().withMessage('Invalid review text.')
        .isLength({ max: 2000 }).withMessage('Review text must be under 2000 characters.'),
    body('tags')
        .optional()
        .isArray({ max: 10 }).withMessage('You can add up to 10 tags.'),
    body('tags.*')
        .isString().withMessage('Invalid tag.')
        .trim()
        .isLength({ min: 1, max: 30 }).withMessage('Each tag must be 1–30 characters.'),
    body('images')
        .optional()
        .isArray({ max: 6 }).withMessage('You can attach up to 6 photos.'),
    body('images.*')
        .custom(value => isAllowedImageUrl(value)).withMessage('One of the attached photos is invalid.')
];

module.exports = { handleValidationErrors, createReviewRules };