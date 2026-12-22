const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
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
  let failNextEmail = false;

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
        if (operator === '$elemMatch') {
          return Array.isArray(value) && value.some((item) => matches(item, expected));
        }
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

    static find(query) {
      return {
        limit: async (count) => [...users.values()]
          .filter((user) => matches(user, query))
          .slice(0, count)
      };
    }

    static async updateOne(query, update) {
      const user = [...users.values()].find((candidate) => matches(candidate, query));
      if (!user) return { matchedCount: 0 };
      this.applyUpdate(user, update);
      return { matchedCount: 1 };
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
      this.applyUpdate(user, update);
      return user;
    }

    static applyUpdate(user, update) {
      Object.assign(user, update.$set || {});
      for (const field of Object.keys(update.$unset || {})) delete user[field];
      for (const [field, value] of Object.entries(update.$push || {})) {
        user[field] ||= [];
        user[field].push(value);
      }
      for (const [field, condition] of Object.entries(update.$pull || {})) {
        user[field] = (user[field] || []).filter((item) => !matches(item, condition));
      }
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
        if (failNextEmail) {
          failNextEmail = false;
          throw new Error('simulated mail delivery failure');
        }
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
  assert.equal(sentEmails.length, 1);

  user.emailVerificationSentAt = new Date(Date.now() - 5 * 60 * 1000 - 1);
  const cooledDownResend = await post('/api/users/resend-verification', {
    email: 'test@example.com'
  });
  assert.equal(cooledDownResend.status, 200);
  assert.equal(sentEmails.length, 2);
  assert.equal(user.emailVerificationTokenHash, crypto
    .createHash('sha256')
    .update(firstToken)
    .digest('hex'));
  assert.equal(user.emailVerificationTokens.length, 1);

  const invalidVerification = await post('/api/users/verify-email', { token: 'invalid' });
  assert.equal(invalidVerification.status, 400);

  const wrongPasswordVerification = await post('/api/users/verify-email', {
    token: firstToken,
    password: 'wrong-password'
  });
  assert.equal(wrongPasswordVerification.status, 400);
  assert.equal(user.emailVerified, false);
  assert.ok(user.emailVerificationTokenHash);

  const verification = await post('/api/users/verify-email', {
    token: firstToken,
    password: 'correct horse battery'
  });
  assert.equal(verification.status, 200);
  const verifiedBody = await verification.json();
  assert.ok(verifiedBody.token);
  assert.equal(user.emailVerified, true);
  assert.equal(user.emailVerificationTokenHash, undefined);
  assert.equal(user.emailVerificationExpires, undefined);
  assert.equal(user.emailVerificationTokens, undefined);
  assert.equal(user.emailVerificationSentAt, undefined);
  assert.equal(user.registrationPending, undefined);

  const replayedVerification = await post('/api/users/verify-email', {
    token: firstToken,
    password: 'correct horse battery'
  });
  assert.equal(replayedVerification.status, 400);

  const allowedPrivateRequest = await fetch(`${baseUrl}/private`, {
    headers: { 'x-auth-token': verifiedBody.token }
  });
  assert.equal(allowedPrivateRequest.status, 200);
  assert.deepEqual(await allowedPrivateRequest.json(), { id: user.id });

  const retainedRegistration = await post('/api/users', {
    name: 'Retained Link User',
    email: 'retained@example.com',
    password: 'retained-password'
  });
  assert.equal(retainedRegistration.status, 201);
  const retainedUser = users.get('retained@example.com');
  const retainedPrimaryToken = sentEmails[2].token;
  retainedUser.emailVerificationSentAt = new Date(Date.now() - 5 * 60 * 1000 - 1);
  const retainedResend = await post('/api/users/resend-verification', {
    email: 'retained@example.com'
  });
  assert.equal(retainedResend.status, 200);
  const retainedArrayToken = sentEmails[3].token;
  const retainedVerification = await post('/api/users/verify-email', {
    token: retainedArrayToken,
    password: 'retained-password'
  });
  assert.equal(retainedVerification.status, 200);
  assert.equal(retainedUser.emailVerified, true);

  const failedMailRegistration = await post('/api/users', {
    name: 'Mail Retry User',
    email: 'retry@example.com',
    password: 'retry-password'
  });
  assert.equal(failedMailRegistration.status, 201);
  const retryUser = users.get('retry@example.com');
  const retryToken = sentEmails[4].token;
  retryUser.emailVerificationSentAt = new Date(Date.now() - 5 * 60 * 1000 - 1);
  failNextEmail = true;
  const failedResend = await post('/api/users/resend-verification', {
    email: 'retry@example.com'
  });
  assert.equal(failedResend.status, 200);
  assert.equal(sentEmails.length, 5);
  const retryVerification = await post('/api/users/verify-email', {
    token: retryToken,
    password: 'retry-password'
  });
  assert.equal(retryVerification.status, 200);
  assert.equal(retryUser.emailVerified, true);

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
  assert.equal(sentEmails.length, 6);
  assert.equal(sentEmails[5].to, 'Legacy@Example.com');
  assert.equal(legacyUser.emailVerified, undefined);
  assert.equal(legacyUser.emailVerificationTokens.length, 1);

  const attackerRegistration = await post('/api/users', {
    name: 'Attacker',
    email: 'victim@example.com',
    password: 'attacker-password'
  });
  assert.equal(attackerRegistration.status, 201);
  const attackerToken = sentEmails[6].token;
  const replacementRegistration = await post('/api/users', {
    name: 'Victim',
    email: 'victim@example.com',
    password: 'victim-password'
  });
  assert.equal(replacementRegistration.status, 201);
  assert.equal(sentEmails.length, 8);

  const victim = users.get('victim@example.com');
  const attackerPasswordAttempt = await post('/api/users/verify-email', {
    token: attackerToken,
    password: 'attacker-password'
  });
  assert.equal(attackerPasswordAttempt.status, 400);
  assert.equal(victim.emailVerified, false);
  assert.ok(victim.emailVerificationTokenHash);

  const victimVerification = await post('/api/users/verify-email', {
    token: sentEmails[7].token,
    password: 'victim-password'
  });
  assert.equal(victimVerification.status, 200);
  assert.equal(victim.emailVerified, true);

  const exactCaseUser = new TestUser({
    name: 'Exact Case User',
    email: 'Case@example.com',
    password: await bcrypt.hash('exact-case-password', 10),
    emailVerified: true
  });
  const lowercaseCaseUser = new TestUser({
    name: 'Lowercase Case User',
    email: 'case@example.com',
    password: await bcrypt.hash('lowercase-password', 10),
    emailVerified: true
  });
  await exactCaseUser.save();
  await lowercaseCaseUser.save();

  const exactCaseLogin = await post('/api/auth', {
    email: 'Case@example.com',
    password: 'exact-case-password'
  });
  assert.equal(exactCaseLogin.status, 200);
  assert.equal(jwt.verify((await exactCaseLogin.json()).token, process.env.JWT_SECRET).user.id, exactCaseUser.id);

  const ambiguousSignup = await post('/api/users', {
    name: 'Ambiguous User',
    email: 'CASE@example.com',
    password: 'ambiguous-password'
  });
  assert.equal(ambiguousSignup.status, 400);
  assert.equal(sentEmails.length, 8);
});