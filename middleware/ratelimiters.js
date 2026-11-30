const rateLimit = require('express-rate-limit');

function limiter({ windowMs, limit, message, skipSuccessfulRequests = false }) {
    return rateLimit({
        windowMs,
        limit,
        skipSuccessfulRequests,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        handler: (req, res) => res.status(429).json({ success: false, message })
    });
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

module.exports = {
    loginLimiter: limiter({ windowMs: 15 * MIN, limit: 10, skipSuccessfulRequests: true, message: 'Too many sign-in attempts. Please try again in 15 minutes.' }),
    registerLimiter: limiter({ windowMs: HOUR, limit: 5, message: 'Too many accounts created from this network. Please try again later.' }),
    forgotPasswordLimiter: limiter({ windowMs: HOUR, limit: 5, message: 'Too many reset requests. Please try again later.' }),
    resetPasswordLimiter: limiter({ windowMs: HOUR, limit: 10, message: 'Too many attempts. Please try again later.' }),
    resendVerificationLimiter: limiter({ windowMs: HOUR, limit: 3, message: 'Too many verification emails requested. Please try again in an hour.' }),
    accountLimiter: limiter({ windowMs: 15 * MIN, limit: 10, skipSuccessfulRequests: true, message: 'Too many attempts. Please try again in 15 minutes.' }),
    eventSubmitLimiter: limiter({ windowMs: HOUR, limit: 5, message: 'You are submitting events too quickly. Please try again later.' }),
    mapLookupLimiter: limiter({ windowMs: 10 * MIN, limit: 40, message: 'Too many map searches. Please wait a few minutes.' }),
    uploadLimiter: limiter({ windowMs: HOUR, limit: 40, message: 'Upload limit reached. Please try again later.' }),
    chatBurstLimiter: limiter({ windowMs: MIN, limit: 8, message: 'Slow down a little — please wait a moment before asking again.' }),
    chatDailyLimiter: limiter({ windowMs: 24 * HOUR, limit: 100, message: 'Daily chat limit reached. Please come back tomorrow.' })
};