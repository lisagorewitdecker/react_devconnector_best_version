const express = require('express');
const router = express.Router();
const crypto = require('node:crypto');
const gravatar = require('gravatar');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const jwtSecret = require('../../config/jwt');
const { check, validationResult } = require('express-validator');
const normalize = require('normalize-url');

const User = require('../../models/User');
const {
  createVerificationToken,
  sendVerificationEmail
} = require('../../utils/emailVerification');

router.post('/verify', async (req, res) => {
  const { token } = req.body;

  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({ msg: 'Invalid or expired verification link' });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOneAndUpdate(
      {
        emailVerificationTokenHash: tokenHash,
        emailVerified: false,
        emailVerificationExpires: { $gt: new Date() }
      },
      {
        $set: { emailVerified: true },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpires: 1
        }
      },
      { new: true }
    );

    if (!user) {
      return res.status(400).json({ msg: 'Invalid or expired verification link' });
    }

    res.json({ msg: 'Email verified. You can now sign in.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server error');
  }
});
const { sendVerificationEmail } = require('../../utils/email');

const verificationExpiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
const hashVerificationToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const createVerificationToken = () => {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, tokenHash: hashVerificationToken(token) };
};

const verificationResponse =
  'If an unverified account exists for this email, a verification link will be sent.';
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @route    POST api/users
// @desc     Register user
// @access   Public
router.post(
  '/',
  check('name', 'Name is required').isString().bail().notEmpty(),
  check('email', 'Please include a valid email').isString().bail().isEmail(),
  check(
    'password',
    'Please enter a password with 6 or more characters'
  ).isString().bail().isLength({ min: 6 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, password } = req.body;
    const email = req.body.email.trim().toLowerCase();

    if (typeof email !== 'string') {
      return res.status(400).json({ errors: [{ msg: 'Invalid email' }] });
    }

    try {
      let user = await User.findOne({
        email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' }
      });

      if (user && user.emailVerified !== false) {
        return res
          .status(400)
          .json({ errors: [{ msg: 'User already exists' }] });
      if (user) {
        if (user.emailVerified === true) {
          return res
            .status(400)
            .json({ errors: [{ msg: 'User already exists' }] });
        }

        const now = new Date();
        const expiresAt = new Date(user.emailVerificationExpires);
        if (
          user.emailVerificationExpires &&
          Number.isFinite(expiresAt.getTime()) &&
          expiresAt > now
        ) {
          return res.status(400).json({
            errors: [
              {
                msg: 'Check your email for the verification link or request a new one.'
              }
            ]
          });
        }

        const deleted = await User.deleteOne({
          _id: user._id,
          emailVerified: { $ne: true },
          $or: [
            { emailVerificationExpires: { $lte: now } },
            { emailVerificationExpires: { $exists: false } },
            { emailVerificationExpires: null }
          ]
        });
        if (!deleted.deletedCount) {
          return res.status(400).json({
            errors: [{ msg: 'User already exists or needs email verification' }]
          });
        }
      }

      const avatar = normalize(
        gravatar.url(email, {
          s: '200',
          r: 'pg',
          d: 'mm'
        }),
        { forceHttps: true }
      );

      user = new User({
        name,
        email,
        avatar,
        password,
        emailVerified: false
      });

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);
      const { token, tokenHash } = createVerificationToken();

      if (!user) {
        user = new User({ email });
      }
      user.name = name;
      user.avatar = avatar;
      user.password = hashedPassword;
      user.emailVerified = false;
      user.verificationToken = tokenHash;
      user.verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const { token, tokenHash } = createVerificationToken();
      user.emailVerificationTokenHash = tokenHash;
      user.emailVerificationExpires = verificationExpiry();

      await user.save();
      await sendVerificationEmail(email, token);
      res.status(202).json({
        msg: 'Registration received. Please verify your email address before signing in.'
      try {
        await sendVerificationEmail(user.email, user.name, token);
      } catch (err) {
        await User.deleteOne({
          _id: user._id,
          emailVerified: false,
          emailVerificationTokenHash: tokenHash
        });
        throw err;
      }

      return res.status(201).json({
        msg: 'Registration successful. Check your email to verify your account.'
      });
    } catch (err) {
      if (err.code === 11000) {
        return res
          .status(400)
          .json({ errors: [{ msg: 'User already exists' }] });
      }
      console.error(err.message);
      res.status(503).json({
        errors: [{ msg: 'Unable to send verification email. Please try again.' }]
      });
      return res.status(500).send('Server error');
    }
  }
);

router.post('/verify-email', async (req, res) => {
  const token = req.body?.token;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({ msg: 'Verification link is invalid or expired' });
  }

  try {
    const user = await User.findOneAndUpdate(
      {
        emailVerificationTokenHash: hashVerificationToken(token),
        emailVerified: false,
        emailVerificationExpires: { $gt: new Date() }
      },
      {
        $set: { emailVerified: true },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpires: 1
        }
      },
      { new: true }
    );

    if (!user) {
      return res.status(400).json({ msg: 'Verification link is invalid or expired' });
    }

    const jwtToken = jwt.sign(
      { user: { id: user.id } },
      jwtSecret,
      { expiresIn: '5 days' }
    );
    return res.json({ token: jwtToken });
  } catch (err) {
    console.error(err.message);
    return res.status(500).send('Server error');
  }
});

router.post('/resend-verification', async (req, res) => {
  const email = typeof req.body?.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';

  try {
    if (email) {
      const user = await User.findOne({
        email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' }
      });
      if (user && user.emailVerified !== true) {
        const { token, tokenHash } = createVerificationToken();
        user.emailVerificationTokenHash = tokenHash;
        user.emailVerificationExpires = verificationExpiry();
        await user.save();
        try {
          await sendVerificationEmail(user.email, user.name, token);
        } catch (err) {
          console.error(err.message);
        }
      }
    }
  } catch (err) {
    console.error(err.message);
  }

  return res.json({ msg: verificationResponse });
});

module.exports = router;
