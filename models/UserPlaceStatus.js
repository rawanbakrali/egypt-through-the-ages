const mongoose = require('mongoose');

const userPlaceStatusSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    placeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Place', required: true },
    placeName: { type: String, required: true },
    type: { type: String, enum: ['favorite', 'wishlist', 'visited'], required: true }
}, { timestamps: true });

userPlaceStatusSchema.index({ userId: 1, placeId: 1, type: 1 }, { unique: true });
userPlaceStatusSchema.index({ placeId: 1 }); // deleting a place removes its list entries

module.exports = mongoose.model('UserPlaceStatus', userPlaceStatusSchema);