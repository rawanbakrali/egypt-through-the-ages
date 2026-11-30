const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');

const COOKIE_NAME = 'auth_token';
const TOKEN_MAX_AGE = 1000 * 60 * 60 * 24; // 24 hours

function setAuthCookie(res, user) {
    const token = jwt.sign(
        { id: user.id, username: user.username, email: user.email, role: user.role, emailVerified: user.emailVerified !== false },
        process.env.JWT_SECRET,
        { expiresIn: TOKEN_MAX_AGE / 1000, algorithm: 'HS256' }
    );
    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: TOKEN_MAX_AGE
    });
}

function clearAuthCookie(res) {
    res.clearCookie(COOKIE_NAME);
}

// Cheap, DB-free: reads the JWT so views can show login state.
// NOT enough to authorise actions: requireAuth/requireVerified/requireAdmin re-check the database.
function attachUserToLocals(req, res, next) {
    req.session = { user: null };

    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (token) {
        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
            req.session.user = {
                id: decoded.id,
                username: decoded.username,
                email: decoded.email,
                role: decoded.role,
                emailVerified: decoded.emailVerified !== false,
                iat: decoded.iat
            };
        } catch (err) {
            // expired or tampered token: treat as logged out
        }
    }

    res.locals.isLoggedIn = !!req.session.user;
    res.locals.currentUser = req.session.user || null;
    next();
}

// Confirms the user still exists, has their current role, hasn't changed their password since
// this token was issued, and reads their real verification state. Returns the fresh user or null.
async function verifyAgainstDb(req, res) {
    const sessionUser = req.session.user;
    if (!sessionUser || !mongoose.isValidObjectId(sessionUser.id)) return null;

    const doc = await User.findById(sessionUser.id).select('username email role passwordChangedAt emailVerified').lean();
    if (!doc) return null;
    if (doc.passwordChangedAt && Math.floor(doc.passwordChangedAt.getTime() / 1000) > sessionUser.iat) return null;

    req.session.user = {
        ...sessionUser,
        username: doc.username,
        email: doc.email,
        role: doc.role,
        emailVerified: doc.emailVerified !== false
    };
    res.locals.isLoggedIn = true;
    res.locals.currentUser = req.session.user;
    return req.session.user;
}

async function requireAuth(req, res, next) {
    try {
        if (!req.session.user) {
            return res.status(401).json({ success: false, message: 'You must be signed in to do that.' });
        }
        const fresh = await verifyAgainstDb(req, res);
        if (!fresh) {
            clearAuthCookie(res);
            return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
        }
        next();
    } catch (err) {
        next(err);
    }
}

// For anything that creates content (reviews, photos, events, bookings, saved places)
async function requireVerified(req, res, next) {
    try {
        if (!req.session.user) {
            return res.status(401).json({ success: false, message: 'You must be signed in to do that.' });
        }
        const fresh = await verifyAgainstDb(req, res);
        if (!fresh) {
            clearAuthCookie(res);
            return res.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
        }
        if (!fresh.emailVerified && fresh.role !== 'admin') {
            return res.status(403).json({
                success: false,
                code: 'EMAIL_NOT_VERIFIED',
                message: 'Please verify your email address first. Check your inbox (and spam folder), or resend the email from your profile.'
            });
        }
        next();
    } catch (err) {
        next(err);
    }
}

async function requireAdmin(req, res, next) {
    try {
        const fresh = req.session.user ? await verifyAgainstDb(req, res) : null;
        if (!fresh || fresh.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }
        next();
    } catch (err) {
        next(err);
    }
}

// For HTML pages (e.g. /admin): non-admins get the normal 404 page instead of raw JSON
async function requireAdminPage(req, res, next) {
    try {
        const fresh = req.session.user ? await verifyAgainstDb(req, res) : null;
        if (!fresh || fresh.role !== 'admin') {
            return res.status(404).render('404', {
                title: 'Page Not Found | Egypt Through the Ages',
                path: req.originalUrl
            });
        }
        next();
    } catch (err) {
        next(err);
    }
}

module.exports = {
    attachUserToLocals,
    requireAuth,
    requireVerified,
    requireAdmin,
    requireAdminPage,
    setAuthCookie,
    clearAuthCookie
};