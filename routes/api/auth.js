const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const auth = require('../../middleware/auth');
const jwt = require('jsonwebtoken');
const jwtSecret = require('../../config/jwt');
const { check, validationResult } = require('express-validator');

const User = require('../../models/User');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @route    GET api/auth
// @desc     Get user by token
// @access   Private
router.get('/', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    res.json(user);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route    POST api/auth
// @desc     Authenticate user & get token
// @access   Public
router.post(
  '/',
  check('email', 'Please include a valid email').isString().bail().isEmail(),
  check('password', 'Password is required').isString().bail().notEmpty(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const email = req.body.email.trim().toLowerCase();
    const { password } = req.body;

    try {
      const user = await User.findOne({
        email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' }
      });

      if (!user) {
        return res
          .status(400)
          .json({ errors: [{ msg: 'Invalid Credentials' }] });
      }

      const isMatch = await bcrypt.compare(password, user.password);

      if (!isMatch) {
        return res
          .status(400)
          .json({ errors: [{ msg: 'Invalid Credentials' }] });
      }

      if (user.emailVerified === false) {
        return res.status(403).json({
          errors: [{ msg: 'Please verify your email before logging in.' }]
      if (user.emailVerified !== true) {
        return res.status(403).json({
          msg: 'Please verify your email address before logging in'
        });
      }

      const payload = {
        user: {
          id: user.id
        }
      };

      const token = jwt.sign(
        payload,
        jwtSecret,
        { expiresIn: '5 days' }
      );
      return res.json({ token });
    } catch (err) {
      console.error(err.message);
      res.status(500).send('Server error');
    }
  }
);

module.exports = router;
