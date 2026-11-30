const { validationResult } = require('express-validator');

const GENERIC_MESSAGE = 'Something went wrong on our end. Please try again.';

// the navbar partial needs these two values to render.
function ensureViewLocals(res) {
    if (res.locals.isLoggedIn === undefined) res.locals.isLoggedIn = false;
    if (res.locals.currentUser === undefined) res.locals.currentUser = null;
}

// Used by every validator file: answers with the first validation error
function handleValidationErrors(req, res, next) {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }
    next();
}

function notFoundHandler(req, res) {
    ensureViewLocals(res);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        return res.status(404).json({ success: false, message: 'Not found.' });
    }
    res.status(404).render('404', {
        title: 'Page Not Found | Egypt Through the Ages',
        path: req.originalUrl
    });
}

function globalErrorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    console.error('Unhandled error:', err);
    ensureViewLocals(res);

    let status = err.status || err.statusCode || 500;
    if (!(status >= 400 && status < 600)) status = 500;

    let message = GENERIC_MESSAGE;
    if (err.name === 'CastError') {
        status = 400;
        message = 'Invalid identifier.';
    } else if (status < 500) {
        // 4xx messages (bad JSON, payload too large…) are safe to show; 5xx details never are
        message = err.expose ? err.message : 'Bad request.';
    }

    const wantsJson = (req.headers.accept && req.headers.accept.includes('application/json')) ||
        req.method !== 'GET' ||
        req.originalUrl.startsWith('/admin/') ||
        req.originalUrl.startsWith('/account');

    if (wantsJson) {
        return res.status(status).json({ success: false, message });
    }

    res.status(status).render('error', {
        title: 'Something Went Wrong | Egypt Through the Ages',
        message
    });
}

module.exports = { notFoundHandler, globalErrorHandler, handleValidationErrors };