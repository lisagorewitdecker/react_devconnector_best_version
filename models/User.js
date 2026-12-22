const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true,
    unique: true
  },
  password: {
    type: String,
    required: true
  },
  emailVerified: {
    type: Boolean,
    default: false
  },
  registrationPending: {
    type: Boolean
  },
  emailVerificationTokenHash: {
    type: String,
    select: false,
    index: true
  },
  emailVerificationExpires: {
    type: Date
  },
  emailVerificationTokens: {
    type: [{
      hash: { type: String, required: true },
      expires: { type: Date, required: true }
    }],
    select: false
  },
  emailVerificationSentAt: {
    type: Date
  },
  avatar: {
    type: String
  },
  date: {
    type: Date,
    default: Date.now
  }
});

UserSchema.index({ 'emailVerificationTokens.hash': 1 });

module.exports = mongoose.model('user', UserSchema);
