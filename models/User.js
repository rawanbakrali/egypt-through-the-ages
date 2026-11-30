const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, trim: true, maxlength: 50 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    password: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    bio: { type: String, default: '', maxlength: 160 },
    location: { type: String, default: 'Egypt', maxlength: 60 },
    // Existing accounts have no value and count as verified; register() sets false for new sign-ups
    emailVerified: { type: Boolean, default: true },
    verifyToken: { type: String, default: null },          // SHA-256 hash of the emailed token
    verifyTokenExpiry: { type: Date, default: null },
    resetToken: { type: String, default: null },           // SHA-256 hash of the emailed token
    resetTokenExpiry: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null }       // older sessions stop working after this
}, {
    timestamps: true
});

userSchema.index({ resetToken: 1 }, { partialFilterExpression: { resetToken: { $type: 'string' } } });
userSchema.index({ verifyToken: 1 }, { partialFilterExpression: { verifyToken: { $type: 'string' } } });

userSchema.pre('save', async function () {
    if (!this.isModified('password')) return;
    this.password = await bcrypt.hash(this.password, 10);
    if (!this.isNew) this.passwordChangedAt = new Date();
});

userSchema.methods.comparePassword = function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);