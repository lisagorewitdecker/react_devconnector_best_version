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
