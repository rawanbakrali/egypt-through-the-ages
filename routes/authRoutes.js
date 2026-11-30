const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const authController = require('../controllers/authController');
const {
    handleValidationErrors,
    registerRules,
    loginRules,
    forgotPasswordRules,
    resetPasswordRules,
    updateAccountRules,
    deleteAccountRules
} = require('../middleware/validators/authValidators');
const {
    loginLimiter,
    registerLimiter,
    forgotPasswordLimiter,
    resetPasswordLimiter,
    resendVerificationLimiter,
    accountLimiter
} = require('../middleware/rateLimiters');

router.post('/forgot-password', forgotPasswordLimiter, forgotPasswordRules, handleValidationErrors, authController.forgotPassword);
router.get('/reset-password/:token', authController.showResetPasswordPage);
router.post('/reset-password/:token', resetPasswordLimiter, resetPasswordRules, handleValidationErrors, authController.resetPassword);
router.get('/verify-email/:token', authController.verifyEmail);
router.post('/resend-verification', resendVerificationLimiter, requireAuth, authController.resendVerification);
router.post('/login', loginLimiter, loginRules, handleValidationErrors, authController.login);
router.post('/register', registerLimiter, registerRules, handleValidationErrors, authController.register);
router.post('/logout', authController.logout);
router.put('/account', accountLimiter, requireAuth, updateAccountRules, handleValidationErrors, authController.updateAccount);
router.delete('/account', accountLimiter, requireAuth, deleteAccountRules, handleValidationErrors, authController.deleteAccount);

module.exports = router;