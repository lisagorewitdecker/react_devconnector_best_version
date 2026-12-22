const assert = require('node:assert/strict');
const { test } = require('node:test');

test('verification email requires HTTPS in production and enforces STARTTLS', async (t) => {
  const envKeys = [
    'NODE_ENV',
    'APP_URL',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_REQUIRE_TLS',
    'SMTP_USER',
    'SMTP_PASS',
    'EMAIL_FROM'
  ];
  const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  const nodemailerPath = require.resolve('nodemailer');
  const emailPath = require.resolve('../../utils/email');
  const originalNodemailer = require.cache[nodemailerPath];
  const originalEmail = require.cache[emailPath];
  const transports = [];

  require.cache[nodemailerPath] = {
    id: nodemailerPath,
    filename: nodemailerPath,
    loaded: true,
    exports: {
      createTransport: (options) => {
        transports.push(options);
        return { sendMail: async () => ({}) };
      }
    }
  };
  delete require.cache[emailPath];
  const { sendVerificationEmail } = require('../../utils/email');

  t.after(() => {
    if (originalNodemailer) require.cache[nodemailerPath] = originalNodemailer;
    else delete require.cache[nodemailerPath];
    if (originalEmail) require.cache[emailPath] = originalEmail;
    else delete require.cache[emailPath];
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  process.env.NODE_ENV = 'production';
  process.env.APP_URL = 'http://app.example.com';
  process.env.SMTP_HOST = 'smtp.example.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_REQUIRE_TLS = 'false';
  process.env.EMAIL_FROM = 'noreply@example.com';

  await assert.rejects(
    sendVerificationEmail('user@example.com', 'User', 'token'),
    /APP_URL must be a valid HTTP or HTTPS URL/
  );
  assert.equal(transports.length, 0);

  process.env.APP_URL = 'https://app.example.com';
  await sendVerificationEmail('user@example.com', 'User', 'token');
  assert.equal(transports[0].requireTLS, true);
  assert.equal(transports[0].tls.minVersion, 'TLSv1.2');

  process.env.NODE_ENV = 'development';
  await sendVerificationEmail('user@example.com', 'User', 'token');
  assert.equal(transports[1].requireTLS, undefined);
  assert.equal(transports[1].tls.minVersion, 'TLSv1.2');
});