require('dotenv').config();

console.log('--- ENVIRONMENT CHECK ---');
console.log('NODE_ENV:', process.env.NODE_ENV);
console.log('APP_URL exists:', Boolean(process.env.APP_URL));
console.log('APP_URL length:', process.env.APP_URL?.length || 0);
console.log('-------------------------');

const { validateEnv } = require('./utils/env');
validateEnv();

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const helmet = require('helmet');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const { attachUserToLocals } = require('./middleware/auth');
const authRoutes = require('./routes/authRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const placesRoutes = require('./routes/placesRoutes');
const eventsRoutes = require('./routes/eventsRoutes');
const pageRoutes = require('./routes/pageRoutes');
const reviewsRoutes = require('./routes/reviewsRoutes');
const userPlaceStatusRoutes = require('./routes/userPlaceStatusRoutes');
const bookingsRoutes = require('./routes/bookingsRoutes');
const usersRoutes = require('./routes/usersRoutes');
const chatRoutes = require('./routes/chatRoutes');
const { notFoundHandler, globalErrorHandler } = require('./middleware/errorHandlers');
const { eventState, formatEventDates } = require('./utils/eventTime');

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Vercel sits behind one proxy: needed for correct client IPs (rate limiting) and req.protocol
app.set('trust proxy', 1);

// Values every page can use: a one-time token for inline scripts, the site URL, the current path
app.locals.siteUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
app.use((req, res, next) => {
    res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
    res.locals.canonicalPath = req.path;
    next();
});

// Content Security Policy. CSP_REPORT_ONLY=true only LOGS violations in the browser console (use it to test).
app.use(helmet({
    contentSecurityPolicy: {
        useDefaults: false,
        reportOnly: process.env.CSP_REPORT_ONLY === 'true',
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", (req, res) => `'nonce-${res.locals.cspNonce}'`, 'https://unpkg.com'],
            scriptSrcAttr: ["'none'"],                          // no inline onclick="" anywhere
            styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com', 'https://fonts.googleapis.com'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            connectSrc: ["'self'"],
            frameSrc: ['https://maps.google.com', 'https://www.google.com', 'https://sketchfab.com'],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            frameAncestors: ["'self'"],
            ...(isProd ? { upgradeInsecureRequests: [] } : {})
        }
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

// Safe way to embed server data inside <script> tags: <%- safeJson(data) %>
app.locals.safeJson = (value) =>
    JSON.stringify(value === undefined ? null : value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------


// Used by the event templates (cards, pages, admin rows)
app.locals.formatEventDates = formatEventDates;
app.locals.eventHasEnded = (e) => eventState(e.date, e.endDate).hasEnded;
let dbPromise = null;

async function connectDB() {
    if (mongoose.connection.readyState === 1) return;
    if (!dbPromise) {
        dbPromise = mongoose
            .connect(process.env.MONGODB_URI, {
                serverSelectionTimeoutMS: 5000,
                maxPoolSize: 5,
                autoIndex: false,  // run `npm run sync-indexes` instead
                autoCreate: false
            })
            .then(() => console.log('✅ Connected to MongoDB Atlas'))
            .catch(err => {
                console.error('❌ MongoDB connection error:', err.message);
                dbPromise = null;
                throw err;
            });
    }
    await dbPromise;
}

mongoose.connection.on('disconnected', () => { dbPromise = null; });

// Pages that never touch the database skip the connection entirely
const NO_DB_PATHS = new Set(['/', '/about', '/privacy', '/terms', '/contact', '/robots.txt']);

// ---------------------------------------------------------------------------
// View engine + static files
// ---------------------------------------------------------------------------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(['/assets', '/css', '/js'], (req, res) => res.sendStatus(404));
app.get('/favicon.ico', (req, res) => res.sendStatus(204));

// ---------------------------------------------------------------------------
// Cross-site request guard
// ---------------------------------------------------------------------------
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
app.use((req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (!origin) return next();
    let originHost = null;
    try { originHost = new URL(origin).host; } catch (e) { /* malformed Origin */ }
    if (originHost !== req.get('host')) {
        return res.status(403).json({ success: false, message: 'Cross-site requests are not allowed.' });
    }
    next();
});

// ---------------------------------------------------------------------------
// Parsers + login state (JWT only, no database)
// ---------------------------------------------------------------------------
app.use(express.urlencoded({ extended: true, limit: '20kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(attachUserToLocals);

// ---------------------------------------------------------------------------
// Database connection (only for routes that need it)
// ---------------------------------------------------------------------------
app.use(async (req, res, next) => {
    if (NO_DB_PATHS.has(req.path)) return next();
    try {
        await connectDB();
        next();
    } catch (err) {
        if (req.path === '/chat') return next(); // the chatbot falls back to the built-in data
        next(err);
    }
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use(authRoutes);
app.use(uploadRoutes);
app.use(placesRoutes);
app.use(eventsRoutes);
app.use(pageRoutes);
app.use(reviewsRoutes);
app.use(userPlaceStatusRoutes);
app.use(bookingsRoutes);
app.use(usersRoutes);
app.use(chatRoutes);

app.use(notFoundHandler);
app.use(globalErrorHandler);

if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`Server is running at http://localhost:${PORT}`);
    });
}

module.exports = app;