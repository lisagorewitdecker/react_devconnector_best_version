const express = require('express');
const router = express.Router();
const gravatar = require('gravatar');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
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
    const user = await User.findOne({
      verificationToken: tokenHash,
      verificationExpires: { $gt: new Date() }
    });

    if (!user) {
      return res.status(400).json({ msg: 'Invalid or expired verification link' });
    }

    user.emailVerified = true;
    user.verificationToken = undefined;
    user.verificationExpires = undefined;
    await user.save();

    res.json({ msg: 'Email verified. You can now sign in.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server error');
  }
});

// @route    POST api/users
// @desc     Register user
// @access   Public
router.post(
  '/',
  check('name', 'Name is required').notEmpty(),
  check('email', 'Please include a valid email').isEmail(),
  check(
    'password',
    'Please enter a password with 6 or more characters'
  ).isLength({ min: 6 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, email, password } = req.body;

    if (typeof email !== 'string') {
      return res.status(400).json({ errors: [{ msg: 'Invalid email' }] });
    }

    try {
      let user = await User.findOne({ email: { $eq: email } });

      if (user && user.emailVerified !== false) {
        return res
          .status(400)
          .json({ errors: [{ msg: 'User already exists' }] });
      }

      const avatar = normalize(
        gravatar.url(email, {
          s: '200',
          r: 'pg',
          d: 'mm'
        }),
        { forceHttps: true }
      );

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

      await user.save();
      await sendVerificationEmail(email, token);
      res.status(202).json({
        msg: 'Registration received. Please verify your email address before signing in.'
      });
    } catch (err) {
      console.error(err.message);
      res.status(503).json({
        errors: [{ msg: 'Unable to send verification email. Please try again.' }]
      });
    }
  }
);

module.exports = router;
