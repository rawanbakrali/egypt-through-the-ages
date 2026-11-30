const { body, param } = require('express-validator');
const { handleValidationErrors } = require('../errorHandlers');

const registerRules = [
    body('username')
        .trim()
        .notEmpty().withMessage('Username is required.')
        .isLength({ min: 3, max: 30 }).withMessage('Username must be between 3 and 30 characters.'),
    body('email')
        .trim()
        .notEmpty().withMessage('Email is required.')
        .isEmail().withMessage('Please enter a valid email address.')
        .isLength({ max: 254 }).withMessage('Email is too long.'),
    body('password')
        .notEmpty().withMessage('Password is required.')
        // bcrypt silently ignores everything after 72 bytes
        .isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters.'),
    body('confirmPassword')
        .notEmpty().withMessage('Please confirm your password.')
];

const loginRules = [
    body('email')
        .trim()
        .notEmpty().withMessage('Email is required.')
        .isEmail().withMessage('Please enter a valid email address.'),
    body('password')
        .notEmpty().withMessage('Password is required.')
        .isLength({ max: 1000 }).withMessage('Password is too long.')
];

const forgotPasswordRules = [
    body('email')
        .trim()
        .notEmpty().withMessage('Email is required.')
        .isEmail().withMessage('Please enter a valid email address.')
];

const resetPasswordRules = [
    param('token')
        .matches(/^[a-f0-9]{64}$/).withMessage('This reset link is invalid or has expired.'),
    body('password')
        .notEmpty().withMessage('Password is required.')
        .isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters.'),
    body('confirmPassword')
        .notEmpty().withMessage('Please confirm your password.')
        .custom((value, { req }) => value === req.body.password).withMessage('Passwords do not match.')
];

const updateAccountRules = [
    body('username')
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ min: 3, max: 30 }).withMessage('Username must be between 3 and 30 characters.'),
    body('email')
        .optional({ checkFalsy: true })
        .trim()
        .isEmail().withMessage('Please enter a valid email address.')
        .isLength({ max: 254 }).withMessage('Email is too long.'),
    body('newPassword')
        .optional({ checkFalsy: true })
        .isLength({ min: 8, max: 72 }).withMessage('New password must be between 8 and 72 characters.'),
    body('bio')
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ max: 160 }).withMessage('Bio must be 160 characters or fewer.'),
    body('location')
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ max: 60 }).withMessage('Location must be 60 characters or fewer.')
];

const deleteAccountRules = [
    body('password')
        .notEmpty().withMessage('Password is required to delete your account.')
];

module.exports = {
    handleValidationErrors,
    registerRules,
    loginRules,
    forgotPasswordRules,
    resetPasswordRules,
    updateAccountRules,
    deleteAccountRules
};