const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');

test('email verification gates registration, login, and authenticated requests', {
  timeout: 10000
}, async (t) => {
  process.env.JWT_SECRET = 'email-verification-test-secret-at-least-32-bytes';

  const users = new Map();
  const sentEmails = [];

  class TestUser {
    constructor(fields) {
      Object.assign(this, fields);
      this._id = crypto.randomBytes(12).toString('hex');
      this.id = this._id;
    }

    async save() {
      users.set(this.email, this);
      return this;
    }

    static async findOne(query) {
      const emailQuery = query.email;
      if (emailQuery?.$regex) {
        const expression = new RegExp(emailQuery.$regex, emailQuery.$options);
        return [...users.values()].find((user) => expression.test(user.email)) || null;
      }
      const email = emailQuery?.$eq || emailQuery;
      return users.get(email) || null;
    }

    static async deleteOne(query) {
      const user = [...users.values()].find((candidate) =>
        candidate._id === query._id &&
        candidate.emailVerified !== true &&
        candidate.emailVerificationTokenHash === query.emailVerificationTokenHash
      );
      if (!user) return { deletedCount: 0 };
      users.delete(user.email);
      return { deletedCount: 1 };
    }

    static async findOneAndUpdate(query, update) {
      const user = [...users.values()].find((candidate) =>
        candidate.emailVerificationTokenHash === query.emailVerificationTokenHash &&
        candidate.emailVerified === query.emailVerified &&
        candidate.emailVerificationExpires > query.emailVerificationExpires.$gt
      );
      if (!user) return null;
      Object.assign(user, update.$set);
      for (const field of Object.keys(update.$unset)) delete user[field];
      return user;
    }

    static async exists(query) {
      return [...users.values()].some((user) =>
        user._id === query._id && user.emailVerified === query.emailVerified
      ) ? { _id: query._id } : null;
    }
  }

  const userPath = require.resolve('../../models/User');
  const emailPath = require.resolve('../../utils/email');
  require.cache[userPath] = {
    id: userPath,
    filename: userPath,
    loaded: true,
    exports: TestUser
  };
  require.cache[emailPath] = {
    id: emailPath,
    filename: emailPath,
    loaded: true,
    exports: {
      sendVerificationEmail: async (to, name, token) => {
        sentEmails.push({ to, name, token });
      }
    }
  };

  const express = require('express');
  const rateLimit = require('express-rate-limit');
  const jwt = require('jsonwebtoken');
  const auth = require('../../middleware/auth');
  const app = express();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100
  });
  app.use(express.json());
  app.use(limiter);
  app.use('/api/users', require('../../routes/api/users'));
  app.use('/api/auth', require('../../routes/api/auth'));
  app.get('/private', auth, (req, res) => res.json({ id: req.user.id }));

  const server = http.createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) => fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  const registration = await post('/api/users', {
    name: 'Test User',
    email: 'test@example.com',
    password: 'correct horse battery'
  });
  assert.equal(registration.status, 201);
  const registrationBody = await registration.json();
  assert.equal(registrationBody.token, undefined);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'test@example.com');

  const user = users.get('test@example.com');
  const firstToken = sentEmails[0].token;
  assert.equal(user.emailVerified, false);
  assert.notEqual(user.emailVerificationTokenHash, firstToken);
  assert.ok(user.emailVerificationExpires > new Date());

  const unverifiedLogin = await post('/api/auth', {
    email: 'test@example.com',
    password: 'correct horse battery'
  });
  assert.equal(unverifiedLogin.status, 403);

  const oldJwt = jwt.sign({ user: { id: user.id } }, process.env.JWT_SECRET);
  const deniedPrivateRequest = await fetch(`${baseUrl}/private`, {
    headers: { 'x-auth-token': oldJwt }
  });
  assert.equal(deniedPrivateRequest.status, 401);

  const unknownResend = await post('/api/users/resend-verification', {
    email: 'unknown@example.com'
  });
  assert.equal(unknownResend.status, 200);
  const genericMessage = await unknownResend.json();
  assert.equal(genericMessage.msg, 'If an unverified account exists for this email, a verification link will be sent.');
  assert.equal(sentEmails.length, 1);

  const emptyResend = await post('/api/users/resend-verification', {});
  assert.equal(emptyResend.status, 200);
  assert.deepEqual(await emptyResend.json(), genericMessage);

  const resend = await post('/api/users/resend-verification', {
    email: 'test@example.com'
  });
  assert.equal(resend.status, 200);
  assert.equal(sentEmails.length, 2);

  const invalidVerification = await post('/api/users/verify-email', { token: 'invalid' });
  assert.equal(invalidVerification.status, 400);
  const staleVerification = await post('/api/users/verify-email', { token: firstToken });
  assert.equal(staleVerification.status, 400);

  const verification = await post('/api/users/verify-email', {
    token: sentEmails[1].token
  });
  assert.equal(verification.status, 200);
  const verifiedBody = await verification.json();
  assert.ok(verifiedBody.token);
  assert.equal(user.emailVerified, true);
  assert.equal(user.emailVerificationTokenHash, undefined);
  assert.equal(user.emailVerificationExpires, undefined);

  const replayedVerification = await post('/api/users/verify-email', {
    token: sentEmails[1].token
  });
  assert.equal(replayedVerification.status, 400);

  const allowedPrivateRequest = await fetch(`${baseUrl}/private`, {
    headers: { 'x-auth-token': verifiedBody.token }
  });
  assert.equal(allowedPrivateRequest.status, 200);
  assert.deepEqual(await allowedPrivateRequest.json(), { id: user.id });

  const legacyUser = new TestUser({
    name: 'Legacy User',
    email: 'Legacy@Example.com',
    password: 'legacy-password-hash'
  });
  await legacyUser.save();
  const legacyResend = await post('/api/users/resend-verification', {
    email: 'legacy@example.com'
  });
  assert.equal(legacyResend.status, 200);
  assert.equal(sentEmails.length, 3);
  assert.equal(sentEmails[2].to, 'Legacy@Example.com');
  assert.equal(legacyUser.emailVerified, undefined);
  assert.ok(legacyUser.emailVerificationTokenHash);
});