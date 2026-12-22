const assert = require('node:assert/strict');
const { after, test } = require('node:test');

process.env.JWT_SECRET = 'test-secret-with-at-least-32-characters';

const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const auth = require('../../middleware/auth');
const jwtSecret = require('../../config/jwt');

const originalExists = User.exists;
User.exists = async ({ _id }) =>
  _id === '507f1f77bcf86cd799439011' ? { _id } : null;

after(() => {
  User.exists = originalExists;
});

function response() {
  return {
    statusCode: null,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('rejects a valid token when its user account no longer exists', async () => {
  const res = response();
  let nextCalled = false;
  const token = jwt.sign({ user: { id: '507f1f77bcf86cd799439012' } }, jwtSecret);

  await auth(
    { header: () => token },
    res,
    () => {
      nextCalled = true;
    }
  );

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { msg: 'Token is not valid' });
  assert.equal(nextCalled, false);
});

test('accepts a valid token when its user account exists', async () => {
  const token = jwt.sign({ user: { id: '507f1f77bcf86cd799439011' } }, jwtSecret);
  const req = { header: () => token };
  const res = response();
  let nextCalled = false;

  await auth(req, res, () => {
    nextCalled = true;
  });

  assert.deepEqual(req.user, { id: '507f1f77bcf86cd799439011' });
  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});
