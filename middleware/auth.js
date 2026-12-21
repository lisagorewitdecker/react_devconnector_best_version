const jwt = require('jsonwebtoken');
const jwtSecret = require('../config/jwt');
const User = require('../models/User');

module.exports = async function (req, res, next) {
  // Get token from header
  const token = req.header('x-auth-token');

  // Check if not token
  if (!token) {
    return res.status(401).json({ msg: 'No token, authorization denied' });
  }

  // Verify token
  let decoded;
  try {
    decoded = jwt.verify(token, jwtSecret);
  } catch (err) {
    return res.status(401).json({ msg: 'Token is not valid' });
  }

  if (!decoded || !decoded.user || !decoded.user.id) {
    return res.status(401).json({ msg: 'Token is not valid' });
  }

  try {
    const user = await User.exists({ _id: decoded.user.id });
    if (!user) {
      return res.status(401).json({ msg: 'Token is not valid' });
    }
  } catch (err) {
    console.error('something wrong with auth middleware');
    return res.status(500).json({ msg: 'Server Error' });
  }

  req.user = decoded.user;
  return next();
};
