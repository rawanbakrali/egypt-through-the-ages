const Event = require('../models/Event');
const Booking = require('../models/Booking');
const Review = require('../models/Reviews');
const User = require('../models/User');
const { eventState } = require('../utils/eventTime');
const { removeByUrls, removeReviewImages } = require('../utils/storage');
const { sendEventDecisionEmail, runInBackground } = require('../utils/mailer');

const DEFAULT_EVENT_IMAGE = '/assets/hero/events-hero.jpg'; // a file that exists in your repo
const toBool = (v) => v === true || v === 'true';
const siteBase = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const hasValue = (v) => v !== undefined && v !== null && v !== '';

// An end date only counts when it is after the start date
const cleanEnd = (start, end) => (end && start && new Date(end) > new Date(start) ? new Date(end) : null);

async function uniqueSlug(title) {
    const base = String(title).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'event';
    let slug = base;
    let n = 1;
    while (await Event.exists({ slug })) slug = `${base}-${++n}`;
    return slug;
}

exports.listEvents = async (req, res, next) => {
    try {
        const approved = await Event.find({ status: 'approved' }).lean();
        const upcoming = [];
        const past = [];
        approved.forEach(e => (eventState(e.date, e.endDate).hasEnded ? past : upcoming).push(e));
        const time = (e) => (e.date ? new Date(e.date).getTime() : 0);
        upcoming.sort((a, b) => time(a) - time(b)); // soonest first
        past.sort((a, b) => time(b) - time(a));     // most recent first

        res.render('events', {
            title: 'Events — Egypt Through the Ages',
            events: [...upcoming, ...past]
        });
    } catch (err) {
        next(err);
    }
};

exports.showEvent = async (req, res, next) => {
    try {
        const event = await Event.findOne({ slug: req.params.slug, status: 'approved' });
        if (!event) {
            return res.status(404).render('404', {
                title: 'Page Not Found | Egypt Through the Ages',
                path: req.originalUrl
            });
        }

        let myBookingStatus = null;
        if (req.session.user) {
            const booking = await Booking.findOne({ userId: req.session.user.id, eventId: event._id });
            if (booking) myBookingStatus = booking.status;
        }

        const { hasStarted, hasEnded } = eventState(event.date, event.endDate);
        res.render('event', {
            title: `${event.title} | Egypt Through the Ages`,
            event,
            myBookingStatus,
            hasStarted,
            hasEnded
        });
    } catch (err) {
        next(err);
    }
};

exports.submitEvent = async (req, res) => {
    try {
        const { submissionType, title, description, date, endDate, time, location, category, ticketUrl, image, lat, lng } = req.body;

        const type = submissionType === 'community' ? 'community' : 'business';
        const link = type === 'business' ? (ticketUrl || null) : null;
        const end = cleanEnd(date, endDate);

        const newEvent = new Event({
            slug: await uniqueSlug(title) + '-' + Math.random().toString(16).slice(2, 6),
            title,
            type,
            category,
            date,
            ...(end ? { endDate: end } : {}),
            time,
            location,
            // Visitors type a venue name and the event page maps it by name.
            // A pin is only stored when one was sent; an admin can add it later via Edit.
            ...((hasValue(lat) && hasValue(lng)) ? { coordinates: { lat: parseFloat(lat), lng: parseFloat(lng) } } : {}),
            description,
            image: image || DEFAULT_EVENT_IMAGE,
            booking: link ? 'reserved' : 'none', // a booking link means "booking required"
            ticketUrl: link,
            featured: false,
            status: 'pending',
            submittedBy: req.session.user.id
        });
        await newEvent.save();

        res.json({ success: true });
    } catch (err) {
        console.error('Event submission error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

// ---- Admin ----
exports.createEvent = async (req, res) => {
    try {
        const { title, type, category, date, endDate, time, bookingStatus, location, image, description, lat, lng, ticketUrl, featured } = req.body;
        const end = cleanEnd(date, endDate);

        const newEvent = new Event({
            slug: await uniqueSlug(title),
            title,
            type: type || 'official',
            category: category || 'General',
            date,
            ...(end ? { endDate: end } : {}),
            time: time || '',
            location,
            ...((hasValue(lat) && hasValue(lng)) ? { coordinates: { lat: parseFloat(lat), lng: parseFloat(lng) } } : {}),
            description: description || '',
            image,
            booking: bookingStatus || (ticketUrl ? 'reserved' : 'none'),
            ticketUrl: ticketUrl || null,
            featured: toBool(featured),
            status: 'approved'
        });
        await newEvent.save();

        res.json({ success: true, event: newEvent });
    } catch (err) {
        console.error('Create event error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.updateEvent = async (req, res) => {
    try {
        const event = await Event.findOne({ slug: req.params.slug });
        if (!event) return res.status(404).json({ success: false, message: 'Event not found.' });

        const { title, type, category, date, endDate, time, bookingStatus, location, image, description, lat, lng, ticketUrl, featured } = req.body;
        const oldImage = event.image;
        const oldTitle = event.title;

        if (title) event.title = title;
        if (type) event.type = type;
        if (category) event.category = category;
        if (date) event.date = date;
        if (endDate !== undefined) event.endDate = endDate ? new Date(endDate) : null;
        if (event.endDate && event.date && event.endDate <= event.date) event.endDate = null; // not really multi-day
        if (time !== undefined) event.time = time || '';
        if (bookingStatus) event.booking = bookingStatus;
        if (location) event.location = location;
        if (image) event.image = image;
        if (ticketUrl !== undefined) event.ticketUrl = ticketUrl || null;
        if (featured !== undefined) event.featured = toBool(featured);
        if (lat !== undefined && lng !== undefined) {
            if (hasValue(lat) && hasValue(lng)) {
                event.coordinates = { lat: parseFloat(lat), lng: parseFloat(lng) };
            } else { // the admin cleared the pin
                event.set('coordinates.lat', undefined);
                event.set('coordinates.lng', undefined);
            }
        }
        if (description !== undefined) event.description = description;

        await event.save();

        if (event.title !== oldTitle) {
            await Promise.all([
                Review.updateMany({ eventId: event._id }, { eventTitle: event.title }),
                Booking.updateMany({ eventId: event._id }, { eventTitle: event.title })
            ]);
        }
        if (oldImage !== event.image) await removeByUrls([oldImage]); // free the replaced file
        res.json({ success: true, event });
    } catch (err) {
        console.error('Update event error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.deleteEvent = async (req, res) => {
    try {
        const event = await Event.findOne({ slug: req.params.slug });
        if (!event) return res.status(404).json({ success: false, message: 'Event not found.' });

        // Delete stored photos first (review photos + the event image), then the records
        await removeReviewImages({ eventId: event._id });
        await removeByUrls([event.image]);

        await Promise.all([
            Event.findByIdAndDelete(event._id),
            Booking.deleteMany({ eventId: event._id }),
            Review.deleteMany({ eventId: event._id })
        ]);

        res.json({ success: true });
    } catch (err) {
        console.error('Delete event error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

// Deletes every rejected event together with its photos, bookings and reviews
exports.deleteRejected = async (req, res) => {
    try {
        const rejected = await Event.find({ status: 'rejected' }).select('_id image').lean();
        if (!rejected.length) return res.json({ success: true, deleted: 0 });

        const ids = rejected.map(e => e._id);
        await removeReviewImages({ eventId: { $in: ids } });
        await removeByUrls(rejected.map(e => e.image));
        await Promise.all([
            Event.deleteMany({ _id: { $in: ids } }),
            Booking.deleteMany({ eventId: { $in: ids } }),
            Review.deleteMany({ eventId: { $in: ids } })
        ]);

        res.json({ success: true, deleted: ids.length });
    } catch (err) {
        console.error('Delete rejected events error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

// ---- Approve / reject: save the decision, then tell the person who submitted it ----
async function notifySubmitter(event, base) {
    try {
        if (!event.submittedBy) return;
        const user = await User.findById(event.submittedBy).select('email');
        if (!user) return;
        await sendEventDecisionEmail(user.email, {
            title: event.title,
            approved: event.status === 'approved',
            reason: event.rejectionReason,
            eventUrl: `${base}/event/${encodeURIComponent(event.slug)}`,
            profileUrl: `${base}/profile#submissions`
        });
    } catch (err) {
        console.error('Event decision email error:', err.message);
    }
}

async function decide(req, res, status) {
    try {
        const event = await Event.findOne({ slug: req.params.slug });
        if (!event) return res.status(404).json({ success: false, message: 'Event not found.' });

        event.status = status;
        event.rejectionReason = status === 'rejected' && typeof req.body.reason === 'string'
            ? req.body.reason.trim().slice(0, 500)
            : '';
        await event.save();

        runInBackground(notifySubmitter(event, siteBase(req)));
        res.json({ success: true, event });
    } catch (err) {
        console.error(`Set event ${status} error:`, err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
}

exports.approveEvent = (req, res) => decide(req, res, 'approved');
exports.rejectEvent = (req, res) => decide(req, res, 'rejected');

// =====================================================================
// Admin map search: address / Google Maps link  →  coordinates
// =====================================================================
const COORD_RE = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
const inRange = (lat, lng) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

function coordsFromText(text) {
    const m = COORD_RE.exec(text || '');
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lng = parseFloat(m[2]);
    return inRange(lat, lng) ? { lat, lng } : null;
}

// Pulls what it can out of a Google Maps URL: exact pin, map centre, a place name or a search text
function parseMapUrl(href) {
    let url;
    try { url = new URL(href); } catch (e) { return null; }

    let full = url.href;
    try { full = decodeURIComponent(full); } catch (e) { /* keep the raw text */ }

    let coords = null;
    const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(full); // the exact pin Google stores
    if (pin) coords = { lat: parseFloat(pin[1]), lng: parseFloat(pin[2]) };
    if (!coords) {
        const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(full);   // where the map is centred
        if (at) coords = { lat: parseFloat(at[1]), lng: parseFloat(at[2]) };
    }

    let label = '';
    const place = /\/maps\/place\/([^/@?]+)/.exec(url.pathname);
    if (place) {
        try { label = decodeURIComponent(place[1].replace(/\+/g, ' ')); } catch (e) { label = place[1].replace(/\+/g, ' '); }
        const asCoords = coordsFromText(label);
        if (asCoords) { if (!coords) coords = asCoords; label = ''; }
    }
    for (const key of ['q', 'query', 'destination', 'daddr', 'll']) {
        const value = url.searchParams.get(key);
        if (!value) continue;
        const c = coordsFromText(value);
        if (c && !coords) coords = c;
        else if (!c && !label) label = value;
    }

    if (coords && !inRange(coords.lat, coords.lng)) coords = null;
    if (!coords && !label) return null;
    return { ...(coords || {}), label };
}

// Only Google's own hosts and its link shorteners are ever fetched (admin-only route)
const GOOGLE_HOST_RE = /(^|\.)google\.com(\.eg)?$/i;
const SHORT_HOST_RE = /^(maps\.app\.goo\.gl|goo\.gl)$/i;
function isAllowedMapUrl(value) {
    try {
        const u = new URL(value);
        return u.protocol === 'https:' && (GOOGLE_HOST_RE.test(u.hostname) || SHORT_HOST_RE.test(u.hostname));
    } catch (e) {
        return false;
    }
}

async function peekRedirect(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
        const res = await fetch(url, {
            redirect: 'manual',
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EgyptThroughTheAges/1.0)' }
        });
        const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
        if (res.body && res.body.cancel) res.body.cancel().catch(() => {});
        return location;
    } catch (e) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

// Follows short links (maps.app.goo.gl/...) a few hops, checking every hop's host
async function resolveMapLink(link) {
    let current = link;
    let best = null;
    for (let hop = 0; hop < 6; hop++) {
        if (!isAllowedMapUrl(current)) break;

        const u = new URL(current);
        if (/^consent\./i.test(u.hostname) && u.searchParams.get('continue')) { // EU cookie page: take the real target
            current = u.searchParams.get('continue');
            continue;
        }

        const parsed = parseMapUrl(current);
        if (parsed) {
            if (parsed.lat !== undefined) return parsed;
            best = best || parsed;
        }

        const next = await peekRedirect(current);
        if (!next) break;
        current = new URL(next, current).href;
    }
    return best;
}

// OpenStreetMap's free search (Egypt only). Usage policy: identify the app, about 1 request per second.
async function geocode(query) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
        const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5', countrycodes: 'eg', 'accept-language': 'en' });
        const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
            signal: controller.signal,
            headers: {
                'User-Agent': `EgyptThroughTheAges/1.0 (${process.env.CONTACT_EMAIL || 'admin contact via the website'})`,
                'Accept': 'application/json'
            }
        });
        if (!res.ok) throw new Error(`Search service answered ${res.status}`);
        const rows = await res.json();
        return rows
            .map(r => ({ label: r.display_name, lat: parseFloat(r.lat), lng: parseFloat(r.lon) }))
            .filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng));
    } finally {
        clearTimeout(timer);
    }
}

exports.mapLookup = async (req, res) => {
    try {
        let q = typeof req.body.q === 'string' ? req.body.q.trim().slice(0, 600) : '';
        if (q.length < 2) {
            return res.status(400).json({ success: false, message: 'Type an address or paste a Google Maps link.' });
        }
        if (/^(maps\.app\.goo\.gl|goo\.gl|(www\.)?google\.com)\//i.test(q)) q = 'https://' + q; // pasted without https://

        let results = [];
        if (/^https?:\/\//i.test(q)) {
            const found = await resolveMapLink(q);
            if (!found) {
                return res.status(400).json({ success: false, message: "I couldn't read that link. Paste a Google Maps link, or search by name instead." });
            }
            results = found.lat !== undefined
                ? [{ label: found.label || `${found.lat.toFixed(5)}, ${found.lng.toFixed(5)}`, lat: found.lat, lng: found.lng }]
                : await geocode(found.label);
        } else {
            const c = coordsFromText(q);
            results = c ? [{ label: `${c.lat}, ${c.lng}`, ...c }] : await geocode(q);
        }

        res.json({ success: true, results });
    } catch (err) {
        console.error('Map lookup error:', err.message);
        res.status(502).json({ success: false, message: 'The map search is unavailable right now. You can still type the location and save.' });
    }
};