const eras = require('../data/eras');
const Place = require('../models/Place');
const Review = require('../models/Reviews');
const UserPlaceStatus = require('../models/UserPlaceStatus');
const cache = require('../utils/cache');
const { parseUrlList } = require('../utils/imageUrl');
const { removeByUrls, removeReviewImages } = require('../utils/storage');

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const toBool = (v) => v === true || v === 'true';
const bustCaches = () => { cache.clear('era:'); cache.clear('chat:'); };

function parseTags(value) {
    const arr = Array.isArray(value) ? value : (typeof value === 'string' ? value.split(',') : []);
    return [...new Set(arr.map(t => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 8);
}

exports.createPlace = async (req, res) => {
    try {
        const {
            name, era, category, location, image, description, status, lat, lng, thumbnails,
            history, built, founder, style, function: func,
            hours, bestTime, dressCode, entryFee,
            tags, embed3D, interactive
        } = req.body;

        if (!hasOwn(eras, era)) {
            return res.status(400).json({ success: false, message: 'Invalid era.' });
        }
        if (!(eras[era].categories || []).some(c => c.key === category)) {
            return res.status(400).json({ success: false, message: 'Invalid category for this era.' });
        }

        const newPlace = new Place({
            name, era, category, location,
            fullLocation: location,
            image,
            coords: [parseFloat(lat), parseFloat(lng)],
            desc: description || '',
            history: history || '',
            tags: parseTags(tags),
            interactive: interactive === undefined ? true : toBool(interactive),
            embed3D: embed3D || null,
            status: status || 'published',
            thumbnails: parseUrlList(thumbnails),
            quickFacts: { built: built || '', founder: founder || '', style: style || '', function: func || '' },
            visitorInfo: { hours: hours || '', bestTime: bestTime || '', dressCode: dressCode || '', entryFee: entryFee || '' }
        });
        await newPlace.save();
        bustCaches();

        res.json({ success: true, place: newPlace });
    } catch (err) {
        console.error('Create place error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.updatePlace = async (req, res) => {
    try {
        const place = await Place.findById(req.params.id);
        if (!place) return res.status(404).json({ success: false, message: 'Place not found.' });

        const {
            name, era, category, location, image, description, status, lat, lng, thumbnails,
            history, built, founder, style, function: func,
            hours, bestTime, dressCode, entryFee,
            tags, embed3D, interactive
        } = req.body;

        const oldName = place.name;
        const oldImage = place.image;
        const oldThumbnails = (place.thumbnails || []).slice();

        if (era) {
            if (!hasOwn(eras, era)) {
                return res.status(400).json({ success: false, message: 'Invalid era.' });
            }
            if (era !== place.era && !category) {
                return res.status(400).json({ success: false, message: 'Please choose a category for the new era.' });
            }
            place.era = era;
        }

        if (category) {
            if (!(eras[place.era].categories || []).some(c => c.key === category)) {
                return res.status(400).json({ success: false, message: 'Invalid category for this era.' });
            }
            place.category = category;
        }

        if (name) place.name = name;
        if (location) { place.location = location; place.fullLocation = location; }
        if (image) place.image = image;
        if (lat !== undefined && lng !== undefined && lat !== '' && lng !== '') {
            place.coords = [parseFloat(lat), parseFloat(lng)];
        }
        if (description !== undefined) place.desc = description;
        if (history !== undefined) place.history = history;
        if (status) place.status = status;
        if (thumbnails !== undefined) place.thumbnails = parseUrlList(thumbnails);
        if (tags !== undefined) place.tags = parseTags(tags);
        if (embed3D !== undefined) place.embed3D = embed3D || null;
        if (interactive !== undefined) place.interactive = toBool(interactive);

        if (built !== undefined || founder !== undefined || style !== undefined || func !== undefined) {
            const qf = place.quickFacts || {};
            place.quickFacts = {
                built: built !== undefined ? built : (qf.built || ''),
                founder: founder !== undefined ? founder : (qf.founder || ''),
                style: style !== undefined ? style : (qf.style || ''),
                function: func !== undefined ? func : (qf.function || '')
            };
            place.markModified('quickFacts');
        }

        if (hours !== undefined || bestTime !== undefined || dressCode !== undefined || entryFee !== undefined) {
            const vi = place.visitorInfo || {};
            place.visitorInfo = {
                hours: hours !== undefined ? hours : (vi.hours || ''),
                bestTime: bestTime !== undefined ? bestTime : (vi.bestTime || ''),
                dressCode: dressCode !== undefined ? dressCode : (vi.dressCode || ''),
                entryFee: entryFee !== undefined ? entryFee : (vi.entryFee || '')
            };
            place.markModified('visitorInfo');
        }

        await place.save();

        // Keep the copies of the name (used on the profile page) in sync
        if (place.name !== oldName) {
            await Promise.all([
                Review.updateMany({ placeId: place._id }, { placeName: place.name }),
                UserPlaceStatus.updateMany({ placeId: place._id }, { placeName: place.name })
            ]);
        }

        // Free the storage used by images that were replaced or removed
        const orphaned = [];
        if (oldImage !== place.image) orphaned.push(oldImage);
        oldThumbnails.forEach(u => { if (!place.thumbnails.includes(u)) orphaned.push(u); });
        await removeByUrls(orphaned);

        bustCaches();
        res.json({ success: true, place });
    } catch (err) {
        console.error('Update place error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.deletePlace = async (req, res) => {
    try {
        const place = await Place.findById(req.params.id);
        if (!place) return res.status(404).json({ success: false, message: 'Place not found.' });

        await removeReviewImages({ placeId: place._id });
        await removeByUrls([place.image, ...(place.thumbnails || [])]);

        await Promise.all([
            Place.findByIdAndDelete(place._id),
            Review.deleteMany({ placeId: place._id }),
            UserPlaceStatus.deleteMany({ placeId: place._id })
        ]);
        bustCaches();

        res.json({ success: true });
    } catch (err) {
        console.error('Delete place error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.toggleStatus = async (req, res) => {
    try {
        const place = await Place.findById(req.params.id);
        if (!place) return res.status(404).json({ success: false, message: 'Place not found.' });

        place.status = place.status === 'published' ? 'draft' : 'published';
        await place.save();
        bustCaches();
        res.json({ success: true, status: place.status });
    } catch (err) {
        console.error('Toggle status error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};