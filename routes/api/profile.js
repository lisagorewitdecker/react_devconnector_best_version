const express = require('express');
const axios = require('axios');
const config = require('config');
const router = express.Router();
const auth = require('../../middleware/auth');
const { body, check, validationResult } = require('express-validator');
// bring in normalize to give us a proper url, regardless of what user entered
const normalize = require('normalize-url');
const checkObjectId = require('../../middleware/checkObjectId');

const Profile = require('../../models/Profile');
const User = require('../../models/User');
const Post = require('../../models/Post');

const normalizeProfileUrl = (value) => {
  if (typeof value !== 'string') return null;

  try {
    const trimmedValue = value.trim();
    if (!trimmedValue) return '';

    const hasHttpProtocol = /^https?:\/\//i.test(trimmedValue);
    const hostPortMatch = trimmedValue.match(
      /^(\[[^\]]+\]|[^/?#:\s]+):(\d+)(?:[/?#].*)?$/
    );
    const hostname = hostPortMatch?.[1].toLowerCase();
    const isHostPort = Boolean(hostPortMatch) && (
      hostname === 'localhost' || hostname.includes('.') || hostname.startsWith('[')
    );
    const scheme = trimmedValue.match(/^([a-zA-Z][a-zA-Z\d+\-.]*):/);
    if (scheme && !hasHttpProtocol && !isHostPort) return null;

    const normalized = normalize(
      hasHttpProtocol ? trimmedValue : `https://${trimmedValue}`,
      { forceHttps: true }
    );
    const parsed = new URL(normalized);
    const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    return isHttp && Boolean(parsed.hostname) && !parsed.username && !parsed.password
      ? normalized
      : null;
  } catch {
    return null;
  }
};

const isValidUrl = (value) => {
  if (value === undefined || value === null || value === '') return true;
  return normalizeProfileUrl(value) !== null;
};

const rejectQueryProfileFields = (req, res, next) => {
  const fields = [
    'status',
    'skills',
    'website',
    'youtube',
    'twitter',
    'instagram',
    'linkedin',
    'facebook'
  ];
  if (fields.some((field) => Object.hasOwn(req.query, field))) {
    return res.status(400).json({
      errors: [{ msg: 'Profile fields must be sent in the request body' }]
    });
  }
  return next();
};

// @route    GET api/profile/me
// @desc     Get current users profile
// @access   Private
router.get('/me', auth, async (req, res) => {
  try {
    const profile = await Profile.findOne({
      user: req.user.id
    }).populate('user', ['name', 'avatar']);

    if (!profile) {
      return res.status(400).json({ msg: 'There is no profile for this user' });
    }

    res.json(profile);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route    POST api/profile
// @desc     Create or update user profile
// @access   Private
router.post(
  '/',
  auth,
  check('status', 'Status is required').notEmpty(),
  check('skills', 'Skills is required').notEmpty(),
  check('website', 'Website must be a valid HTTP or HTTPS URL').custom(isValidUrl),
  check('youtube', 'Social links must be valid HTTP or HTTPS URLs').custom(isValidUrl),
  check('twitter', 'Social links must be valid HTTP or HTTPS URLs').custom(isValidUrl),
  check('instagram', 'Social links must be valid HTTP or HTTPS URLs').custom(isValidUrl),
  check('linkedin', 'Social links must be valid HTTP or HTTPS URLs').custom(isValidUrl),
  check('facebook', 'Social links must be valid HTTP or HTTPS URLs').custom(isValidUrl),
  check('skills', 'Skills must be a non-empty string or an array of strings')
  rejectQueryProfileFields,
  body('status', 'Status is required').notEmpty(),
  body('skills', 'Skills must be a non-empty string or an array of strings')
    .custom((_value, { req }) => {
      const value = req.body.skills;
      return (
        (typeof value === 'string' && value.trim().length > 0) ||
        (Array.isArray(value) &&
          value.length > 0 &&
          value.every((skill) => typeof skill === 'string'))
      );
    }),
  body('website', 'Website must be a valid HTTP or HTTPS URL')
    .optional({ nullable: true })
    .custom(isValidUrl),
  ...['youtube', 'twitter', 'instagram', 'linkedin', 'facebook'].map((field) =>
    body(field, `${field} must be a valid HTTP or HTTPS URL`)
      .optional({ nullable: true })
      .custom(isValidUrl)
  ),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    // destructure and allowlist request fields
    const {
      company,
      website,
      location,
      status,
      skills,
      bio,
      githubusername,
      youtube,
      twitter,
      instagram,
      linkedin,
      facebook
    } = req.body;

    try {
      const normalizedWebsite = website ? normalizeProfileUrl(website) : '';

      if (normalizedWebsite === null) {
        return res
          .status(400)
          .json({ msg: 'Website must be a valid HTTP or HTTPS URL' });
      }

      // Build socialFields object
      const socialFields = { youtube, twitter, instagram, linkedin, facebook };

      // normalize social fields to ensure valid url
      for (const [key, value] of Object.entries(socialFields)) {
        if (value && value.length > 0) {
          socialFields[key] = normalizeProfileUrl(value);
          if (socialFields[key] === null) {
            return res
              .status(400)
              .json({ msg: `${key} must be a valid HTTP or HTTPS URL` });
          }
        }
      }

      // build a profile from explicitly allowed fields
      const profileFields = {
        user: req.user.id,
        company,
        location,
        status,
        bio,
        githubusername,
        website:
          website && website !== ''
            ? normalize(website, { forceHttps: true })
            : '',
        skills: Array.isArray(skills)
          ? skills
          : skills.split(',').map((skill) => ' ' + skill.trim())
      };

      // Build socialFields object
      const socialFields = { youtube, twitter, instagram, linkedin, facebook };

      // normalize social fields to ensure valid url
      for (const [key, value] of Object.entries(socialFields)) {
        if (value && value.length > 0)
          socialFields[key] = normalize(value, { forceHttps: true });
      }
      // add to profileFields
      profileFields.social = socialFields;

        website: normalizedWebsite,
        skills: Array.isArray(skills)
          ? skills
          : skills.split(',').map((skill) => ` ${skill.trim()}`),
        social: socialFields
      };

      // Using upsert option (creates new doc if no match is found):
      let profile = await Profile.findOneAndUpdate(
        { user: req.user.id },
        { $set: profileFields },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      return res.json(profile);
    } catch (err) {
      console.error(err.message);
      return res.status(500).send('Server Error');
    }
  }
);

// @route    GET api/profile
// @desc     Get all profiles
// @access   Public
router.get('/', async (req, res) => {
  try {
    const profiles = await Profile.find().populate('user', ['name', 'avatar']);
    res.json(profiles);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route    GET api/profile/user/:user_id
// @desc     Get profile by user ID
// @access   Public
router.get(
  '/user/:user_id',
  checkObjectId('user_id'),
  async ({ params: { user_id } }, res) => {
    try {
      const profile = await Profile.findOne({
        user: user_id
      }).populate('user', ['name', 'avatar']);

      if (!profile) return res.status(400).json({ msg: 'Profile not found' });

      return res.json(profile);
    } catch (err) {
      console.error(err.message);
      return res.status(500).json({ msg: 'Server error' });
    }
  }
);

// @route    DELETE api/profile
// @desc     Delete profile, user & posts
// @access   Private
router.delete('/', auth, async (req, res) => {
  try {
    // Remove user posts
    // Remove profile
    // Remove user
    await Promise.all([
      Post.deleteMany({ user: req.user.id }),
      Profile.findOneAndDelete({ user: req.user.id }),
      User.findOneAndDelete({ _id: req.user.id })
    ]);

    res.json({ msg: 'User deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route    PUT api/profile/experience
// @desc     Add profile experience
// @access   Private
router.put(
  '/experience',
  auth,
  check('title', 'Title is required').notEmpty(),
  check('company', 'Company is required').notEmpty(),
  check('from', 'From date is required and needs to be from the past')
    .notEmpty()
    .custom((value, { req }) => (req.body.to ? value < req.body.to : true)),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const profile = await Profile.findOne({ user: req.user.id });

      if (!profile) {
        return res.status(404).json({ msg: 'Profile not found' });
      }

      const {
        title,
        company,
        location,
        from,
        to,
        current,
        description
      } = req.body;
      profile.experience.unshift({
        title,
        company,
        location,
        from,
        to,
        current,
        description
      });

      await profile.save();

      res.json(profile);
    } catch (err) {
      console.error(err.message);
      res.status(500).send('Server Error');
    }
  }
);

// @route    DELETE api/profile/experience/:exp_id
// @desc     Delete experience from profile
// @access   Private

router.delete('/experience/:exp_id', auth, async (req, res) => {
  try {
    const foundProfile = await Profile.findOne({ user: req.user.id });

    if (!foundProfile) {
      return res.status(404).json({ msg: 'Profile not found' });
    }

    foundProfile.experience = foundProfile.experience.filter(
      (exp) => exp._id.toString() !== req.params.exp_id
    );

    await foundProfile.save();
    return res.status(200).json(foundProfile);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ msg: 'Server error' });
  }
});

// @route    PUT api/profile/education
// @desc     Add profile education
// @access   Private
router.put(
  '/education',
  auth,
  check('school', 'School is required').notEmpty(),
  check('degree', 'Degree is required').notEmpty(),
  check('fieldofstudy', 'Field of study is required').notEmpty(),
  check('from', 'From date is required and needs to be from the past')
    .notEmpty()
    .custom((value, { req }) => (req.body.to ? value < req.body.to : true)),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const profile = await Profile.findOne({ user: req.user.id });

      if (!profile) {
        return res.status(404).json({ msg: 'Profile not found' });
      }

      const {
        school,
        degree,
        fieldofstudy,
        from,
        to,
        current,
        description
      } = req.body;
      profile.education.unshift({
        school,
        degree,
        fieldofstudy,
        from,
        to,
        current,
        description
      });

      await profile.save();

      res.json(profile);
    } catch (err) {
      console.error(err.message);
      res.status(500).send('Server Error');
    }
  }
);

// @route    DELETE api/profile/education/:edu_id
// @desc     Delete education from profile
// @access   Private

router.delete('/education/:edu_id', auth, async (req, res) => {
  try {
    const foundProfile = await Profile.findOne({ user: req.user.id });

    if (!foundProfile) {
      return res.status(404).json({ msg: 'Profile not found' });
    }

    foundProfile.education = foundProfile.education.filter(
      (edu) => edu._id.toString() !== req.params.edu_id
    );
    await foundProfile.save();
    return res.status(200).json(foundProfile);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ msg: 'Server error' });
  }
});

// @route    GET api/profile/github/:username
// @desc     Get user repos from Github
// @access   Public
router.get('/github/:username', async (req, res) => {
  try {
    const username = (req.params.username || '').trim();
    const githubUsernameRegex = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

    if (!githubUsernameRegex.test(username)) {
      return res.status(400).json({ msg: 'Invalid GitHub username' });
    }

    const uri = `https://api.github.com/users/${encodeURIComponent(
      username
    )}/repos?per_page=5&sort=created:asc`;
    const headers = {
      'user-agent': 'node.js'
    };
    const githubToken =
      process.env.GITHUB_TOKEN ||
      (config.has('githubToken') ? config.get('githubToken') : null);

    if (githubToken) {
      headers.Authorization = `token ${githubToken}`;
    }

    const gitHubResponse = await axios.get(uri, { headers });
    return res.json(gitHubResponse.data);
  } catch (err) {
    console.error(err.message);
    return res.status(404).json({ msg: 'No Github profile found' });
  }
});

module.exports = router;
