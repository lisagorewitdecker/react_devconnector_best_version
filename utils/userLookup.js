const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findUserByEmail = async (User, email, filter = {}) => {
  if (typeof email !== 'string') return null;

  const trimmedEmail = email.trim();
  if (!trimmedEmail) return null;
  const hasFilter = Object.keys(filter).length > 0;

  const findExactMatch = async (address) => {
    const user = await User.findOne({ email: address, ...filter });
    if (user) return { user, exists: true };
    if (hasFilter && await User.findOne({ email: address })) {
      return { user: null, exists: true };
    }
    return { user: null, exists: false };
  };

  let exactMatch = await findExactMatch(trimmedEmail);
  if (exactMatch.user || exactMatch.exists) return exactMatch.user;

  const lowercaseEmail = trimmedEmail.toLowerCase();
  if (lowercaseEmail !== trimmedEmail) {
    exactMatch = await findExactMatch(lowercaseEmail);
    if (exactMatch.user || exactMatch.exists) return exactMatch.user;
  }

  const matches = await User.find({
    email: { $regex: `^${escapeRegex(lowercaseEmail)}$`, $options: 'i' }
  }).limit(2);

  if (matches.length !== 1) return null;
  if (!hasFilter) return matches[0];

  const user = await User.findOne({ _id: matches[0]._id, ...filter });
  if (user) return user;
  return null;
};

module.exports = findUserByEmail;