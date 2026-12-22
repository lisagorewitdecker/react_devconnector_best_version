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
  emailVerified: {
    type: Boolean,
    default: true
  },
  verificationToken: {
    type: String
  },
  verificationExpires: {
    type: Date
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
  avatar: {
    type: String
  },
  date: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('user', UserSchema);
