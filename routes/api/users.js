const express = require('express');
const router = express.Router();
const crypto = require('node:crypto');
const gravatar = require('gravatar');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const jwtSecret = require('../../config/jwt');
const { body, validationResult } = require('express-validator');
const normalizeUrlModule = require('normalize-url');
const normalize = normalizeUrlModule.default ?? normalizeUrlModule;

const User = require('../../models/User');
const { sendVerificationEmail } = require('../../utils/email');
const findUserByEmail = require('../../utils/userLookup');

const verificationExpiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
const resendCooldownMs = 5 * 60 * 1000;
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
  body('name', 'Name is required').isString().bail().notEmpty(),
  body('email', 'Please include a valid email').isString().bail().isEmail(),
  body(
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
      const existingUsers = await User.find({
        email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' }
      }).limit(2);

      if (existingUsers.length > 1) {
        return res
          .status(400)
          .json({ errors: [{ msg: 'User already exists' }] });
      }

      let user = existingUsers[0] || null;

      if (user) {
        if (user.emailVerified === true || user.registrationPending !== true) {
          return res
            .status(400)
            .json({ errors: [{ msg: 'User already exists' }] });
        }

        const deleted = await User.deleteOne({
          _id: user._id,
          registrationPending: true,
          emailVerified: { $ne: true }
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
        emailVerified: false,
        registrationPending: true,
        emailVerificationSentAt: new Date()
      });

      const salt = await bcrypt.genSalt(10);

      user.password = await bcrypt.hash(password, salt);

      const { token, tokenHash } = createVerificationToken();
      user.emailVerificationTokenHash = tokenHash;
      user.emailVerificationExpires = verificationExpiry();

      await user.save();
      try {
        await sendVerificationEmail(user.email, user.name, token);
      } catch (err) {
        await User.deleteOne({
          _id: user._id,
          emailVerified: false,
          registrationPending: true,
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
      return res.status(500).send('Server error');
    }
  }
);

router.post('/verify-email', async (req, res) => {
  const token = req.body?.token;
  const password = req.body?.password;
  if (
    typeof token !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(token) ||
    typeof password !== 'string'
  ) {
    return res.status(400).json({ msg: 'Verification link is invalid or expired' });
  }

  try {
    const tokenHash = hashVerificationToken(token);
    const now = new Date();
    const tokenQuery = {
      emailVerified: { $ne: true },
      $or: [
        {
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpires: { $gt: now }
        },
        {
          emailVerificationTokens: {
            $elemMatch: { hash: tokenHash, expires: { $gt: now } }
          }
        }
      ]
    };
    const user = await User.findOne(tokenQuery);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ msg: 'Verification link is invalid or expired' });
    }

    const verifiedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        ...tokenQuery
      },
      {
        $set: { emailVerified: true },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpires: 1,
          emailVerificationTokens: 1,
          emailVerificationSentAt: 1,
          registrationPending: 1
        }
      },
      { new: true }
    );

    if (!verifiedUser) {
      return res.status(400).json({ msg: 'Verification link is invalid or expired' });
    }

    const jwtToken = jwt.sign(
      { user: { id: verifiedUser.id } },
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
    ? req.body.email.trim()
    : '';

  try {
    if (email) {
      const user = await findUserByEmail(User, email, {
        emailVerified: { $ne: true }
      });
      if (user && user.emailVerified !== true) {
        const now = new Date();
        await User.updateOne(
          { _id: user._id, emailVerified: { $ne: true } },
          { $pull: { emailVerificationTokens: { expires: { $lte: now } } } }
        );

        const claimTime = new Date();
        const cooldownCutoff = new Date(claimTime.getTime() - resendCooldownMs);
        const previousSentAt = user.emailVerificationSentAt;
        const { token, tokenHash } = createVerificationToken();
        const claimedUser = await User.findOneAndUpdate(
          {
            _id: user._id,
            emailVerified: { $ne: true },
            $or: [
              { emailVerificationSentAt: { $exists: false } },
              { emailVerificationSentAt: null },
              { emailVerificationSentAt: { $lte: cooldownCutoff } }
            ]
          },
          {
            $set: { emailVerificationSentAt: claimTime },
            $push: {
              emailVerificationTokens: {
                hash: tokenHash,
                expires: verificationExpiry()
              }
            }
          },
          { new: true }
        );

        if (claimedUser) {
          try {
            await sendVerificationEmail(user.email, user.name, token);
          } catch (err) {
            const rollback = {
              $pull: { emailVerificationTokens: { hash: tokenHash } }
            };
            if (previousSentAt) {
              rollback.$set = { emailVerificationSentAt: previousSentAt };
            } else {
              rollback.$unset = { emailVerificationSentAt: 1 };
            }
            await User.updateOne(
              { _id: user._id, emailVerificationSentAt: claimTime },
              rollback
            );
            console.error(err.message);
          }
        }
      }
    }
  } catch (err) {
    console.error(err.message);
  }

  return res.json({ msg: verificationResponse });
});

module.exports = router;
