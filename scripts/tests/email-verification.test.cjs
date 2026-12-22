const assert = require('node:assert/strict');
const { test, mock } = require('node:test');
const {
  createVerificationToken,
  sendVerificationEmail
} = require('../../utils/emailVerification');

test('verification tokens are random and stored as one-way hashes', () => {
  const first = createVerificationToken();
  const second = createVerificationToken();

  assert.match(first.token, /^[a-f0-9]{64}$/);
  assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(first.token, first.tokenHash);
  assert.notEqual(first.token, second.token);
});

test('verification email uses the configured client URL and recipient', async () => {
  const originalEnv = {
    EMAIL_FROM: process.env.EMAIL_FROM,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    CLIENT_URL: process.env.CLIENT_URL
  };
  process.env.EMAIL_FROM = 'DevConnector <noreply@example.com>';
  process.env.RESEND_API_KEY = 'test-key';
  process.env.CLIENT_URL = 'https://devconnector.example';
  const fetch = mock.method(global, 'fetch', async () => ({ ok: true }));

  try {
    await sendVerificationEmail('user@example.com', 'a'.repeat(64));
    const [url, options] = fetch.mock.calls[0].arguments;
    const payload = JSON.parse(options.body);
    const verificationUrl = new URL(payload.html.match(/href="([^"]+)"/)[1]);

    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(
      options.headers.Authorization.slice(7),
      process.env.RESEND_API_KEY
    );
    assert.deepEqual(payload.to, ['user@example.com']);
    assert.equal(verificationUrl.origin, 'https://devconnector.example');
    assert.equal(verificationUrl.pathname, '/verify-email');
    assert.equal(verificationUrl.searchParams.get('token'), 'a'.repeat(64));
  } finally {
    fetch.mock.restore();
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('verification email fails closed without mail configuration', async () => {
  const originalEnv = {
    EMAIL_FROM: process.env.EMAIL_FROM,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    CLIENT_URL: process.env.CLIENT_URL
  };
  delete process.env.EMAIL_FROM;
  delete process.env.RESEND_API_KEY;
  delete process.env.CLIENT_URL;

  try {
    await assert.rejects(
      sendVerificationEmail('user@example.com', 'a'.repeat(64)),
      /not configured/
    );
  } finally {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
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

  const matches = (user, query) => Object.entries(query).every(([key, condition]) => {
    if (key === '$or') return condition.some((clause) => matches(user, clause));
    const value = user[key];
    if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
      return Object.entries(condition).every(([operator, expected]) => {
        if (operator === '$regex') {
          return new RegExp(expected, condition.$options).test(value || '');
        }
        if (operator === '$options') return true;
        if (operator === '$ne') return value !== expected;
        if (operator === '$gt') return value > expected;
        if (operator === '$lte') return value <= expected;
        if (operator === '$exists') return Object.hasOwn(user, key) === expected;
        return false;
      });
    }
    if (condition === null) return value == null;
    return value === condition;
  });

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
      return [...users.values()].find((user) => matches(user, query)) || null;
    }

    static async deleteOne(query) {
      const user = [...users.values()].find((candidate) => matches(candidate, query));
      if (!user) return { deletedCount: 0 };
      users.delete(user.email);
      return { deletedCount: 1 };
    }

    static async findOneAndUpdate(query, update) {
      const user = [...users.values()].find((candidate) => matches(candidate, query));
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

  const queryAuth = await post('/api/auth?email=query@example.com', {
    password: 'query-password'
  });
  assert.equal(queryAuth.status, 400);
  const querySignup = await post('/api/users?email=query@example.com', {
    name: 'Query User',
    password: 'query-password'
  });
  assert.equal(querySignup.status, 400);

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
  assert.equal(user.registrationPending, true);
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
  const staleVerification = await post('/api/users/verify-email', {
    token: firstToken,
    password: 'correct horse battery'
  });
  assert.equal(staleVerification.status, 400);

  const wrongPasswordVerification = await post('/api/users/verify-email', {
    token: sentEmails[1].token,
    password: 'wrong-password'
  });
  assert.equal(wrongPasswordVerification.status, 400);
  assert.equal(user.emailVerified, false);
  assert.ok(user.emailVerificationTokenHash);

  const verification = await post('/api/users/verify-email', {
    token: sentEmails[1].token,
    password: 'correct horse battery'
  });
  assert.equal(verification.status, 200);
  const verifiedBody = await verification.json();
  assert.ok(verifiedBody.token);
  assert.equal(user.emailVerified, true);
  assert.equal(user.emailVerificationTokenHash, undefined);
  assert.equal(user.emailVerificationExpires, undefined);
  assert.equal(user.registrationPending, undefined);

  const replayedVerification = await post('/api/users/verify-email', {
    token: sentEmails[1].token,
    password: 'correct horse battery'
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
  const legacyRegistration = await post('/api/users', {
    name: 'Replacement User',
    email: 'legacy@example.com',
    password: 'replacement-password'
  });
  assert.equal(legacyRegistration.status, 400);
  assert.equal(users.get('Legacy@Example.com'), legacyUser);
  assert.equal(legacyUser.registrationPending, undefined);

  const legacyResend = await post('/api/users/resend-verification', {
    email: 'legacy@example.com'
  });
  assert.equal(legacyResend.status, 200);
  assert.equal(sentEmails.length, 3);
  assert.equal(sentEmails[2].to, 'Legacy@Example.com');
  assert.equal(legacyUser.emailVerified, undefined);
  assert.ok(legacyUser.emailVerificationTokenHash);
});

  const attackerRegistration = await post('/api/users', {
    name: 'Attacker',
    email: 'victim@example.com',
    password: 'attacker-password'
  });
  assert.equal(attackerRegistration.status, 201);
  const replacementRegistration = await post('/api/users', {
    name: 'Victim',
    email: 'victim@example.com',
    password: 'victim-password'
  });
  assert.equal(replacementRegistration.status, 201);
  assert.equal(sentEmails.length, 5);

  const victim = users.get('victim@example.com');
  const attackerPasswordAttempt = await post('/api/users/verify-email', {
    token: sentEmails[4].token,
    password: 'attacker-password'
  });
  assert.equal(attackerPasswordAttempt.status, 400);
  assert.equal(victim.emailVerified, false);
  assert.ok(victim.emailVerificationTokenHash);

  const victimVerification = await post('/api/users/verify-email', {
    token: sentEmails[4].token,
    password: 'victim-password'
  });
  assert.equal(victimVerification.status, 200);
  assert.equal(victim.emailVerified, true);
});
