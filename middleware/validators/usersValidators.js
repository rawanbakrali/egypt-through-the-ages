const { body } = require('express-validator');
const { handleValidationErrors } = require('../errorHandlers');

const updateUserRules = [
    body('username')
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ min: 3, max: 30 }).withMessage('Username must be between 3 and 30 characters.'),
    body('email')
        .optional({ checkFalsy: true })
        .trim()
        .isEmail().withMessage('Please provide a valid email.')
        .isLength({ max: 254 }).withMessage('Email is too long.'),
    body('role')
        .optional({ checkFalsy: true })
        .isIn(['user', 'admin']).withMessage('Role must be either User or Admin.')
];

module.exports = { handleValidationErrors, updateUserRules };