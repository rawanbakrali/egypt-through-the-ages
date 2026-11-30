const crypto = require('crypto');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const Booking = require('../models/Booking');
const Review = require('../models/Reviews');
const UserPlaceStatus = require('../models/UserPlaceStatus');
const { sendPasswordResetEmail, sendVerificationEmail } = require('../utils/mailer');
const { setAuthCookie, clearAuthCookie } = require('../middleware/auth');
const { removeReviewImages } = require('../utils/storage');

// Lets serverless finish the email after the response has been sent
let waitUntil = null;
try { ({ waitUntil } = require('@vercel/functions')); } catch (e) { /* not installed: fall back below */ }
function runInBackground(promise) {
    try {
        if (waitUntil) return waitUntil(promise);
    } catch (e) { /* ignore */ }
    promise.catch(() => {});
}

const RESET_GENERIC_MESSAGE = "If an account exists for this email, you'll receive a reset link shortly.";
const TOKEN_RE = /^[a-f0-9]{64}$/;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const allStrings = (...values) => values.every(v => typeof v === 'string');

// What goes into the login cookie
const sessionPayload = (user) => ({
    id: user._id.toString(),
    username: user.username,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified !== false
});

// Used so "unknown email" costs the same bcrypt time as "wrong password"
let dummyHash = null;
const getDummyHash = () => (dummyHash = dummyHash || bcrypt.hashSync('not-a-real-password', 10));

// Only same-site paths: blocks "//evil.com", "/\evil.com", "https://evil.com"
function safeRedirect(target) {
    if (typeof target !== 'string') return '/';
    if (!target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\') || /[\r\n]/.test(target)) return '/';
    return target;
}

function appBaseUrl(req) {
    if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
    return `${req.protocol}://${req.get('host')}`;
}

// Creates a fresh verification token (only its hash is stored) and emails the link. Never throws.
async function sendVerification(user, baseUrl) {
    try {
        const token = crypto.randomBytes(32).toString('hex');
        user.verifyToken = sha256(token);
        user.verifyTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
        await user.save();
        await sendVerificationEmail(user.email, `${baseUrl}/verify-email/${token}`);
    } catch (err) {
        console.error('Verification email error:', err.message);
    }
}

exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!allStrings(email, password)) {
            return res.status(400).json({ success: false, message: 'Invalid email or password.' });
        }

        const user = await User.findOne({ email: email.toLowerCase() });
        const passwordOk = await bcrypt.compare(password, user ? user.password : getDummyHash());

        if (!user || !passwordOk) {
            return res.status(401).json({ success: false, message: 'Invalid email or password.' });
        }

        setAuthCookie(res, sessionPayload(user));
        res.json({ success: true, redirectTo: safeRedirect(req.body.redirectTo) });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
};

exports.register = async (req, res) => {
    try {
        const { username, email, password, confirmPassword } = req.body;
        if (!allStrings(username, email, password, confirmPassword)) {
            return res.status(400).json({ success: false, message: 'Invalid registration details.' });
        }

        if (password !== confirmPassword) {
            return res.status(400).json({ success: false, message: 'Passwords do not match.' });
        }

        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) {
            return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
        }

        const newUser = new User({
            username,
            email: email.toLowerCase(),
            password, // hashed by the User model's pre-save hook
            role: 'user',
            emailVerified: false
        });
        await newUser.save();

        runInBackground(sendVerification(newUser, appBaseUrl(req)));

        setAuthCookie(res, sessionPayload(newUser));
        res.json({ success: true, redirectTo: '/' });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
        }
        console.error('Register error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
};

exports.logout = (req, res) => {
    clearAuthCookie(res);
    res.json({ success: true });
};

// GET /verify-email/:token (the link in the email)
exports.verifyEmail = async (req, res, next) => {
    try {
        const { token } = req.params;
        const user = TOKEN_RE.test(token)
            ? await User.findOne({ verifyToken: sha256(token), verifyTokenExpiry: { $gt: new Date() } })
            : null;

        // The token is in the URL: keep it out of Referer headers and caches
        res.set('Referrer-Policy', 'no-referrer');
        res.set('Cache-Control', 'no-store');

        const base = { noindex: true, description: 'Email verification', label: 'EMAIL', contactEmail: '' };

        if (!user) {
            return res.status(400).render('page', {
                ...base,
                title: 'Link expired | Egypt Through the Ages',
                heading: 'This link has expired',
                sections: [{ paragraphs: [
                    'This verification link is invalid or has expired. Sign in and open your profile to get a new one.'
                ] }],
                cta: { href: '/profile', label: 'GO TO PROFILE' }
            });
        }

        user.emailVerified = true;
        user.verifyToken = null;
        user.verifyTokenExpiry = null;
        await user.save();

        // If they're signed in on this browser, update their cookie right away
        if (req.session.user && req.session.user.id === user._id.toString()) {
            setAuthCookie(res, sessionPayload(user));
        }

        res.render('page', {
            ...base,
            title: 'Email verified | Egypt Through the Ages',
            heading: 'Email verified',
            sections: [{ paragraphs: [
                'Thank you. Your email address is confirmed, and you can now post reviews, save places and submit events.'
            ] }],
            cta: { href: '/', label: 'CONTINUE' }
        });
    } catch (err) {
        next(err);
    }
};

// POST /resend-verification
exports.resendVerification = async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
        if (user.emailVerified !== false) {
            return res.json({ success: true, message: 'Your email is already verified.' });
        }
        runInBackground(sendVerification(user, appBaseUrl(req)));
        res.json({ success: true, message: 'Verification email sent. Check your inbox and spam folder.' });
    } catch (err) {
        console.error('Resend verification error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
};

exports.updateAccount = async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Account not found.' });
        }

        const { username, email, currentPassword, newPassword } = req.body;

        // Changing email or password requires re-confirming the current password
        if (email || newPassword) {
            if (!currentPassword || typeof currentPassword !== 'string') {
                return res.status(400).json({ success: false, message: 'Current password is required to change email or password.' });
            }
            const isMatch = await user.comparePassword(currentPassword);
            if (!isMatch) {
                return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
            }
            if (newPassword && newPassword === currentPassword) {
                return res.status(400).json({ success: false, message: 'Your new password must be different from the current one.' });
            }
        }

        if (username) user.username = username;
        if (req.body.bio !== undefined) user.bio = req.body.bio;
        if (req.body.location !== undefined) user.location = req.body.location;

        let emailChanged = false;
        if (email && email.toLowerCase() !== user.email) {
            const existing = await User.findOne({ email: email.toLowerCase() });
            if (existing) {
                return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
            }
            user.email = email.toLowerCase();
            user.emailVerified = false; // the new address has to be confirmed
            emailChanged = true;
        }

        if (newPassword) {
            user.password = newPassword; // re-hashed by the pre-save hook (also invalidates older sessions)
        }

        await user.save();
        if (emailChanged) runInBackground(sendVerification(user, appBaseUrl(req)));
        setAuthCookie(res, sessionPayload(user));

        res.json({ success: true, message: 'Account updated successfully.' });
    } catch (err) {
        console.error('Update account error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
};

exports.deleteAccount = async (req, res) => {
    try {
        const { password } = req.body;
        if (!password || typeof password !== 'string') {
            return res.status(400).json({ success: false, message: 'Password is required to delete your account.' });
        }

        const user = await User.findById(req.session.user.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Account not found.' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Incorrect password.' });
        }

        // Delete the user's uploaded review photos from storage before the reviews disappear
        await removeReviewImages({ userId: user._id });

        await Promise.all([
            User.findByIdAndDelete(user._id),
            Booking.deleteMany({ userId: user._id }),
            Review.deleteMany({ userId: user._id }),
            UserPlaceStatus.deleteMany({ userId: user._id })
        ]);

        clearAuthCookie(res);
        res.json({ success: true, message: 'Account deleted successfully.' });
    } catch (err) {
        console.error('Delete account error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
};

// Does all the work AFTER the response, so response time never reveals whether the email exists
async function processPasswordReset(email, baseUrl) {
    try {
        const user = await User.findOne({ email });
        if (!user) return;

        const token = crypto.randomBytes(32).toString('hex');
        user.resetToken = sha256(token);                                  // only the hash is stored
        user.resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000);    // 1 hour
        await user.save();

        await sendPasswordResetEmail(user.email, `${baseUrl}/reset-password/${token}`);
    } catch (err) {
        console.error('Forgot password error:', err.message);
    }
}

exports.forgotPassword = (req, res) => {
    const { email } = req.body;
    if (typeof email !== 'string') {
        return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    runInBackground(processPasswordReset(email.toLowerCase(), appBaseUrl(req)));
    res.json({ success: true, message: RESET_GENERIC_MESSAGE });
};

exports.showResetPasswordPage = async (req, res, next) => {
    try {
        const { token } = req.params;
        const valid = TOKEN_RE.test(token) && !!(await User.exists({
            resetToken: sha256(token),
            resetTokenExpiry: { $gt: new Date() }
        }));

        res.set('Referrer-Policy', 'no-referrer');
        res.set('Cache-Control', 'no-store');

        res.render('reset-password', {
            title: 'Reset Password | Egypt Through the Ages',
            token: valid ? token : null,
            invalid: !valid
        });
    } catch (err) {
        next(err);
    }
};

exports.resetPassword = async (req, res) => {
    try {
        const { token } = req.params;
        const { password, confirmPassword } = req.body;

        if (!TOKEN_RE.test(token)) {
            return res.status(400).json({ success: false, message: 'This reset link is invalid or has expired.' });
        }
        if (password !== confirmPassword) {
            return res.status(400).json({ success: false, message: 'Passwords do not match.' });
        }

        const user = await User.findOne({
            resetToken: sha256(token),
            resetTokenExpiry: { $gt: new Date() }
        });

        if (!user) {
            return res.status(400).json({ success: false, message: 'This reset link is invalid or has expired.' });
        }

        user.password = password; // re-hashed by the pre-save hook; also signs out every older session
        user.resetToken = null;
        user.resetTokenExpiry = null;
        user.emailVerified = true; // they just proved they control this mailbox
        await user.save();

        res.json({ success: true, message: 'Password reset successfully. You can now sign in.' });
    } catch (err) {
        console.error('Reset password error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
    }
};