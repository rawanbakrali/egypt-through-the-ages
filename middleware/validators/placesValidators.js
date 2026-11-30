const { body } = require('express-validator');
const { handleValidationErrors } = require('../errorHandlers');
const { isHttpOrAssetUrl, parseUrlList } = require('../../utils/imageUrl');

const isSketchfabEmbed = (v) =>
    typeof v === 'string' && /^https:\/\/sketchfab\.com\/models\/[a-z0-9]+\/embed(\?[A-Za-z0-9_=&.%-]*)?$/i.test(v);

const shortText = (field, label) =>
    body(field).optional({ checkFalsy: true }).isString().isLength({ max: 200 }).withMessage(`${label} must be under 200 characters.`);

const extras = [
    body('thumbnails').optional()
        .custom(v => { const list = parseUrlList(v); return list.length <= 12 && list.every(isHttpOrAssetUrl); })
        .withMessage('Thumbnails must be valid image links (max 12).'),
    body('tags').optional()
        .custom(v => Array.isArray(v) ? v.length <= 8 : (typeof v === 'string' && v.length <= 300))
        .withMessage('Tags must be a short comma-separated list (max 8).'),
    body('embed3D').optional({ checkFalsy: true })
        .custom(isSketchfabEmbed).withMessage('3D tour must be a Sketchfab embed link (https://sketchfab.com/models/<id>/embed).'),
    body('interactive').optional().isBoolean().withMessage('Invalid value for reviews setting.'),
    shortText('built', 'Built'), shortText('founder', 'Founder'), shortText('style', 'Style'), shortText('function', 'Function'),
    shortText('hours', 'Opening hours'), shortText('bestTime', 'Best time'), shortText('dressCode', 'Dress code'), shortText('entryFee', 'Entry fee')
];

const createPlaceRules = [
    body('name').trim().notEmpty().withMessage('Place name is required.')
        .isLength({ max: 100 }).withMessage('Place name must be under 100 characters.'),
    body('era').trim().notEmpty().withMessage('Please select an era.'),
    body('category').trim().notEmpty().withMessage('Please select a category.'),
    body('location').trim().notEmpty().withMessage('Location is required.')
        .isLength({ max: 150 }).withMessage('Location must be under 150 characters.'),
    body('image').trim().notEmpty().withMessage('An image is required.')
        .custom(v => isHttpOrAssetUrl(v)).withMessage('Invalid image.'),
    body('lat').notEmpty().withMessage('Please pick a location on the map.')
        .isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude.'),
    body('lng').notEmpty().withMessage('Please pick a location on the map.')
        .isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude.'),
    body('description').optional({ checkFalsy: true })
        .isLength({ max: 2000 }).withMessage('Description must be under 2000 characters.'),
    body('history').optional({ checkFalsy: true })
        .isLength({ max: 5000 }).withMessage('History must be under 5000 characters.'),
    body('status').optional({ checkFalsy: true })
        .isIn(['published', 'draft']).withMessage('Status must be either Published or Draft.'),
    ...extras
];

const updatePlaceRules = [
    body('name').optional({ checkFalsy: true }).trim()
        .isLength({ max: 100 }).withMessage('Place name must be under 100 characters.'),
    body('location').optional({ checkFalsy: true }).trim()
        .isLength({ max: 150 }).withMessage('Location must be under 150 characters.'),
    body('image').optional({ checkFalsy: true }).trim()
        .custom(v => isHttpOrAssetUrl(v)).withMessage('Invalid image.'),
    body('description').optional({ checkFalsy: true })
        .isLength({ max: 2000 }).withMessage('Description must be under 2000 characters.'),
    body('history').optional({ checkFalsy: true })
        .isLength({ max: 5000 }).withMessage('History must be under 5000 characters.'),
    body('status').optional({ checkFalsy: true })
        .isIn(['published', 'draft']).withMessage('Status must be either Published or Draft.'),
    body('lat').optional({ checkFalsy: true }).isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude.'),
    body('lng').optional({ checkFalsy: true }).isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude.'),
    ...extras
];

module.exports = { handleValidationErrors, createPlaceRules, updatePlaceRules };