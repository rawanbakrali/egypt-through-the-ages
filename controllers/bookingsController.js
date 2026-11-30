const { isValidObjectId } = require('mongoose');
const Booking = require('../models/Booking');
const Event = require('../models/Event');
const { eventState } = require('../utils/eventTime');

const VALID_STATUSES = ['interested', 'attending', 'attended'];

exports.setStatus = async (req, res) => {
    try {
        const { eventId, status } = req.body;
        const userId = req.session.user.id;

        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status.' });
        }
        if (typeof eventId !== 'string' || !isValidObjectId(eventId)) {
            return res.status(400).json({ success: false, message: 'Invalid event.' });
        }

        const event = await Event.findOne({ _id: eventId, status: 'approved' });
        if (!event) {
            return res.status(404).json({ success: false, message: 'Event not found.' });
        }

        const existing = await Booking.findOne({ userId, eventId });

        // Clicking the same status again turns it off (always allowed)
        if (existing && existing.status === status) {
            await Booking.findByIdAndDelete(existing._id);
            return res.json({ success: true, status: null });
        }

        // "Attended" opens once the event day begins; "interested/attending" close once the day is over
        const { hasStarted, hasEnded } = eventState(event.date, event.endDate);
        if (status === 'attended' && !hasStarted) {
            return res.status(400).json({ success: false, message: 'You can only mark an event as attended once it has started.' });
        }
        if (status !== 'attended' && hasEnded) {
            return res.status(400).json({ success: false, message: 'This event has already taken place.' });
        }

        if (existing) {
            existing.status = status;
            await existing.save();
            return res.json({ success: true, status: existing.status });
        }

        const newBooking = await Booking.create({ userId, eventId, eventTitle: event.title, status });
        res.json({ success: true, status: newBooking.status });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'Booking already exists.' });
        }
        console.error('Set booking status error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};
// Admin override: really saved now (it used to only change the page)
exports.adminSetStatus = async (req, res) => {
    try {
        const { status } = req.body;
        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({ success: false, message: 'Status must be Interested, Attending or Attended.' });
        }
        const booking = await Booking.findById(req.params.id);
        if (!booking) return res.status(404).json({ success: false, message: 'Booking not found.' });

        booking.status = status;
        await booking.save();
        res.json({ success: true, status: booking.status });
    } catch (err) {
        console.error('Admin set booking status error:', err);
        res.status(500).json({ success: false, message: 'Something went wrong.' });
    }
};