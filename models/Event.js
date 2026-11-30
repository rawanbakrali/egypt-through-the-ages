const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    type: { type: String, enum: ['official', 'business', 'community'], default: 'official' },
    category: String,
    date: Date,
    endDate: { type: Date, default: null },          // only for events that last several days
    time: String,
    location: String,
    coordinates: { lat: Number, lng: Number },       // optional exact pin
    description: String,
    image: String,
    // none = no booking needed · reserved = booking link required · open = older events (treated like none)
    booking: { type: String, enum: ['none', 'open', 'reserved'], default: 'none' },
    ticketUrl: String,
    featured: { type: Boolean, default: false },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'pending' },
    rejectionReason: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });

eventSchema.index({ status: 1, date: 1 }); // public events list
eventSchema.index({ submittedBy: 1 });     // "My submissions" on the profile

module.exports = mongoose.model('Event', eventSchema);