const mongoose = require('mongoose');
const { isValidObjectId } = mongoose;
const Review = require('../models/Reviews');
const Place = require('../models/Place');
const Event = require('../models/Event');
const Booking = require('../models/Booking');
const { isAllowedImageUrl } = require('../utils/imageUrl');
const { removeByUrls } = require('../utils/storage');

exports.createReview = async (req, res) => {
    try {
        const { placeId, eventId, rating, reviewText, tags, images } = req.body;
        const userId = req.session.user.id;

        // Validators already checked these; this is the last line of defence before saving
        const cleanTags = Array.isArray(tags)
            ? [...new Set(tags.map(t => String(t).trim()).filter(Boolean))].slice(0, 10)
            : [];
        const cleanImages = Array.isArray(images) ? images.filter(isAllowedImageUrl).slice(0, 6) : [];

        if (placeId) {
            const place = await Place.findById(placeId);
            if (!place || place.status !== 'published') {
                return res.status(404).json({ success: false, message: 'Place not found.' });
            }

            const existing = await Review.findOne({ userId, placeId });
            if (existing) {
                return res.status(400).json({ success: false, message: 'You have already reviewed this place.' });
            }

            const newReview = new Review({
                userId,
                placeId,
                placeName: place.name,
                rating: Number(rating),
                reviewText: reviewText || '',
                tags: cleanTags,
                images: cleanImages
            });
            await newReview.save();
            return res.json({ success: true, review: newReview });
        }

        // Event review — only someone who attended the event can review it
        const event = await Event.findById(eventId);
        if (!event) {
            return res.status(404).json({ success: false, message: 'Event not found.' });
        }

        const attended = await Booking.findOne({ userId, eventId, status: 'attended' });
        if (!attended) {
            return res.status(403).json({ success: false, message: 'Only attendees can review this event.' });
        }

        const existingEventReview = await Review.findOne({ userId, eventId });
        if (existingEventReview) {
            return res.status(400).json({ success: false, message: 'You have already reviewed this event.' });
        }

        const newEventReview = new Review({
            userId,
            eventId,
            eventTitle: event.title,
            rating: Number(rating),
            reviewText: reviewText || '',
            tags: cleanTags,
            images: cleanImages
        });
        await newEventReview.save();
        res.json({ success: true, review: newEventReview });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'You have already reviewed this.' });
        }
        console.error('Create review error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.deleteReview = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(404).json({ success: false, message: 'Review not found.' });
        }
        const review = await Review.findById(req.params.id);
        if (!review) {
            return res.status(404).json({ success: false, message: 'Review not found.' });
        }

        const isOwner = review.userId.toString() === req.session.user.id;
        const isAdmin = req.session.user.role === 'admin';
        if (!isOwner && !isAdmin) {
            return res.status(403).json({ success: false, message: 'You can only delete your own reviews.' });
        }

        await Review.findByIdAndDelete(review._id);
        await removeByUrls(review.images); // free the storage space too
        res.json({ success: true });
    } catch (err) {
        console.error('Delete review error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

// Newest 50 reviews for display; the average and count come from ALL reviews
async function loadReviews(field, id) {
    const oid = new mongoose.Types.ObjectId(id);
    const [reviews, stats] = await Promise.all([
        Review.find({ [field]: oid }).sort({ createdAt: -1 }).limit(50).populate('userId', 'username').lean(),
        Review.aggregate([
            { $match: { [field]: oid } },
            { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }
        ])
    ]);
    return {
        reviews: reviews.map(formatReview),
        summary: stats[0] ? { average: stats[0].average, count: stats[0].count } : null
    };
}

exports.getReviewsForPlace = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.placeId)) {
            return res.status(400).json({ success: false, message: 'Invalid place.' });
        }
        res.json({ success: true, ...(await loadReviews('placeId', req.params.placeId)) });
    } catch (err) {
        console.error('Get reviews error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

exports.getReviewsForEvent = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.eventId)) {
            return res.status(400).json({ success: false, message: 'Invalid event.' });
        }
        res.json({ success: true, ...(await loadReviews('eventId', req.params.eventId)) });
    } catch (err) {
        console.error('Get event reviews error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};

function formatReview(r) {
    return {
        id: r._id,
        ownerId: r.userId ? r.userId._id.toString() : null,
        username: r.userId ? r.userId.username : 'Unknown',
        rating: r.rating,
        reviewText: r.reviewText,
        tags: r.tags,
        images: r.images,
        createdAt: r.createdAt
    };
}