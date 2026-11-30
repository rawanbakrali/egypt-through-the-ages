const eras = require('../data/eras');
const Place = require('../models/Place');
const Event = require('../models/Event');
const Review = require('../models/Reviews');
const UserPlaceStatus = require('../models/UserPlaceStatus');
const User = require('../models/User');
const Booking = require('../models/Booking');
const cache = require('../utils/cache');
const { flattenPlaces, buildEraCategoryMap } = require('../models/helpers');
const { clearAuthCookie } = require('../middleware/auth');

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const shortDate = (d) => d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const validCoords = (c) => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite);

exports.home = (req, res) => {
    res.render('home', { title: 'Egypt Through the Ages | Explore Historical Egypt' });
};

exports.eraPage = async (req, res, next) => {
    try {
        const eraSlug = req.params.slug;
        // hasOwn: "/era/constructor" or "/era/__proto__" must be a 404, not a crash
        if (!hasOwn(eras, eraSlug)) {
            return res.status(404).render('404', {
                title: 'Page Not Found | Egypt Through the Ages',
                path: req.originalUrl
            });
        }
        const era = eras[eraSlug];

        const publishedPlaces = await cache.getOrSet(`era:${eraSlug}`, 60 * 1000, () =>
            Place.find({ era: eraSlug, status: 'published' }).lean());

        const categoryData = {};
        (era.categories || []).forEach(cat => {
            categoryData[cat.key] = publishedPlaces
                .filter(p => p.category === cat.key)
                .map(p => ({
                    placeId: p._id.toString(),
                    name: p.name,
                    location: p.location,
                    fullLocation: p.fullLocation,
                    image: p.image,
                    thumbnails: p.thumbnails || [],
                    desc: p.desc,
                    history: p.history,
                    tags: p.tags || [],
                    interactive: p.interactive,
                    embed3D: p.embed3D,
                    coords: validCoords(p.coords) ? p.coords : null, // used for the Street View link
                    quickFacts: p.quickFacts,
                    visitorInfo: p.visitorInfo
                }));
        });

        const markersData = publishedPlaces
            .filter(p => validCoords(p.coords))
            .map(p => ({
                placeId: p._id.toString(),
                name: p.name,
                coords: p.coords,
                category: (era.categories.find(c => c.key === p.category) || {}).label || p.category,
                location: p.fullLocation || p.location,
                desc: p.desc,
                image: p.image
            }));

        res.render('era', {
            title: `${era.name} | Egypt Through the Ages`,
            era: { ...era, categoryData, markersData }
        });
    } catch (err) {
        next(err);
    }
};

exports.adminDashboard = async (req, res, next) => {
    try {
        const [flatPlaces, allEvents, allUsers, allBookings] = await Promise.all([
            flattenPlaces(),
            Event.find({}).sort({ createdAt: -1 }).lean(),
            User.find({}).sort({ createdAt: -1 }).lean(),
            Booking.find({})
                .populate('userId', 'username email')
                .populate('eventId', 'image')
                .sort({ createdAt: -1 })
                .lean()
        ]);

        const flatBookings = allBookings.map(b => {
            const id = b._id.toString();
            return {
                id, // the REAL id: the admin override calls the API with it
                shortId: '#' + id.slice(-6).toUpperCase(),
                eventTitle: b.eventTitle,
                eventImage: b.eventId && b.eventId.image ? b.eventId.image : '/assets/hero/events-hero.jpg',
                bookedBy: b.userId ? b.userId.username : 'Deleted user',
                email: b.userId ? b.userId.email : '—',
                status: b.status,
                date: shortDate(b.createdAt)
            };
        });

        res.render('admin', {
            title: 'Admin Management UI — Egypt Through the Ages',
            places: flatPlaces,
            eraCategoryMap: buildEraCategoryMap(),
            events: allEvents,
            bookings: flatBookings,
            users: allUsers.map(u => ({
                id: u._id.toString(),
                username: u.username,
                email: u.email,
                role: u.role,
                joined: shortDate(u.createdAt)
            }))
        });
    } catch (err) {
        next(err);
    }
};

exports.profile = async (req, res, next) => {
    try {
        // Guests are sent home with the sign-in modal open (see auth.js)
        if (!req.session.user) return res.redirect('/?login=1');

        const userId = req.session.user.id;

        const [currentUserDoc, statusEntries, reviewEntries, attendedBookings, submissionDocs] = await Promise.all([
            User.findById(userId),
            UserPlaceStatus.find({ userId }).populate('placeId').sort({ createdAt: -1 }),
            Review.find({ userId }).populate('placeId').populate('eventId').sort({ createdAt: -1 }),
            Booking.find({ userId, status: 'attended' }).populate('eventId').sort({ updatedAt: -1 }),
            Event.find({ submittedBy: userId })
                .sort({ createdAt: -1 })
                .select('title slug status rejectionReason date endDate createdAt')
                .lean()
        ]);

        // Account was deleted but the cookie is still valid
        if (!currentUserDoc) {
            clearAuthCookie(res);
            return res.redirect('/');
        }
        if (currentUserDoc.role === 'admin') return res.redirect('/admin');

        const myRatingsByPlaceId = {};
        reviewEntries.forEach(r => {
            if (r.placeId) myRatingsByPlaceId[r.placeId._id.toString()] = r.rating;
        });

        const places = statusEntries
            .filter(entry => entry.placeId)
            .map(entry => ({
                status: entry.type, // "favorite" | "wishlist" | "visited"
                rating: myRatingsByPlaceId[entry.placeId._id.toString()] || 0,
                name: entry.placeId.name,
                location: entry.placeId.fullLocation || entry.placeId.location,
                date: entry.createdAt.toISOString(),
                image: entry.placeId.image
            }));

        const reviews = reviewEntries.map(entry => {
            const base = {
                rating: entry.rating,
                text: entry.reviewText,
                time: shortDate(entry.createdAt),
                date: entry.createdAt.toISOString() // real date, so the activity feed sorts correctly
            };

            if (entry.eventTitle) {
                return { ...base, placeName: entry.eventTitle, category: (entry.eventId && entry.eventId.category) || 'Event' };
            }

            const era = (entry.placeId && hasOwn(eras, entry.placeId.era) && eras[entry.placeId.era]) || {};
            const placeCategory = entry.placeId && entry.placeId.category;
            const categoryInfo = (era.categories || []).find(c => c.key === placeCategory) || {};
            return {
                ...base,
                placeName: entry.placeName,
                category: categoryInfo.label || placeCategory || ''
            };
        });

        const attendedEvents = attendedBookings
            .filter(entry => entry.eventId)
            .map(entry => ({
                title: entry.eventId.title,
                slug: entry.eventId.slug,
                location: entry.eventId.location,
                image: entry.eventId.image,
                date: entry.eventId.date ? entry.eventId.date.toISOString() : null,
                attendedOn: entry.updatedAt.toISOString()
            }));

        const formatDates = req.app.locals.formatEventDates;
        const submissions = submissionDocs.map(e => ({
            title: e.title,
            slug: e.slug,
            status: e.status,                       // pending | approved | rejected
            reason: e.rejectionReason || '',
            dates: formatDates(e.date, e.endDate),
            submitted: shortDate(e.createdAt)
        }));

        res.render('profile', {
            title: 'My Profile | Egypt Through the Ages',
            profile: {
                name: currentUserDoc.username,
                handle: currentUserDoc.username.toLowerCase(),
                bio: currentUserDoc.bio,
                location: currentUserDoc.location,
                email: currentUserDoc.email,
                emailVerified: currentUserDoc.emailVerified !== false,
                joined: currentUserDoc.createdAt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
                avatar: ''
            },
            places,
            reviews,
            attendedEvents,
            submissions
        });
    } catch (err) {
        next(err);
    }
};
// ---------- Static pages (footer / navbar links) ----------
const STATIC_PAGES = {
    about: {
        title: 'About | Egypt Through the Ages',
        description: 'About Egypt Through the Ages, an interactive historical atlas of Egypt.',
        label: 'ABOUT',
        heading: 'About Egypt Through the Ages',
        sections: [
            
{
    paragraphs: [
        "Egypt Through the Ages is an interactive historical atlas that offers an immersive journey through Egypt's rich and diverse heritage, tracing its history from the age of the pharaohs to the present day across five defining eras: Ancient Egyptian, Greco-Roman, Coptic, Islamic and Modern.",
        
        "Each era brings its history to life through a curated collection of monuments, an interactive timeline, an exploration of its enduring legacy and a dedicated geographical map. Visitors can discover the stories behind historical sites, share their own reviews and photographs, save places to their favourites and wishlists, and explore events and activities taking place across Egypt, from cultural exhibitions and heritage celebrations to local bazaars and fairs. By bringing together the country's historical treasures and contemporary cultural scene, the platform offers a richer way to experience Egypt, both past and present."
    ]
},
{
    heading: 'The Team',
    paragraphs: [
       " Developed by a team of students at Misr International University (MIU): Rawan Bakr (Landing Page and Historical Era Pages), Malak Waleed (Events), Engy Elkotb (User Profile) and Belal Azim (Administration Dashboard)."
    ]
},
{
    heading: 'Credits',
    paragraphs: [
        "The project incorporates Leaflet and OpenStreetMap for its interactive mapping features, while its three-dimensional models are embedded from Sketchfab. Photographic materials are sourced from Pexels, with due credit and acknowledgement given to their respective photographers."
    ]
}

        ]
    },
    privacy: {
        title: 'Privacy Policy | Egypt Through the Ages',
        description: 'How Egypt Through the Ages handles your data.',
        label: 'LEGAL',
        heading: 'Privacy Policy',
        sections: [
            { heading: 'What we collect', paragraphs: [
                "When you create an account we store your username, email address and a hashed password (we never store your password itself). We email you a link to confirm your address. We also store what you create on the site: reviews, tags, photos, favourites, wishlist and visited lists, and your event bookings.",
                "We use one cookie, to keep you signed in. It is not used for advertising or tracking."
            ] },
            { heading: 'Services we use', paragraphs: [
                "Photos you upload are stored with Supabase. Verification and password-reset emails are sent through Gmail. Questions you type into the chat assistant are sent to an AI provider (OpenRouter) to produce an answer, so please don't enter personal information there. Maps and 3D models are loaded from OpenStreetMap/CARTO, Google Maps and Sketchfab, which may receive your IP address."
            ] },
            { heading: 'Your choices', paragraphs: [
                "You can edit your profile and change your password at any time. You can delete your account from the Settings tab of your profile; this removes your reviews, photos, lists and bookings. To ask about anything else, use the Contact page."
            ] }
        ]
    },
    terms: {
        title: 'Terms of Service | Egypt Through the Ages',
        description: 'The rules for using Egypt Through the Ages.',
        label: 'LEGAL',
        heading: 'Terms of Service',
        sections: [
            { heading: 'Using the site', paragraphs: [
                "Egypt Through the Ages is free to browse. By creating an account you agree to use it respectfully and not to post anything unlawful, abusive, misleading or spam."
            ] },
            { heading: 'Your content', paragraphs: [
                "You keep ownership of the reviews and photos you post, but you give us permission to display them on the site. Only upload photos you took or have the right to share. We may remove content, and events submitted by the public may be rejected, at our discretion."
            ] },
            { heading: 'Accuracy and availability', paragraphs: [
                "We work to keep historical information, opening hours and prices accurate, but they can change. Check with the venue before you travel. The site is provided as is, without guarantees, and may change or be unavailable at times."
            ] }
        ]
    },
    contact: {
        title: 'Contact | Egypt Through the Ages',
        description: 'Get in touch with the Egypt Through the Ages team.',
        label: 'CONTACT',
        heading: 'Contact us',
        sections: [
            { paragraphs: [
                "Questions, corrections or ideas for a place we should add? We would like to hear from you."
            ] }
        ]
    }
};

exports.staticPage = (key) => (req, res) => {
    res.render('page', { ...STATIC_PAGES[key], contactEmail: key === 'contact' ? (process.env.CONTACT_EMAIL || '') : '' });
};