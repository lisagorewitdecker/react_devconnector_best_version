const nodemailer = require('nodemailer');

const getVerificationUrl = (token) => {
  const configuredUrl = process.env.APP_URL ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
  let appUrl;

  try {
    appUrl = new URL(configuredUrl);
  } catch {
    throw new Error('APP_URL must be a valid HTTP or HTTPS URL');
  }

  if (
    !['http:', 'https:'].includes(appUrl.protocol) ||
    (process.env.NODE_ENV === 'production' && appUrl.protocol !== 'https:') ||
    appUrl.username ||
    appUrl.password
  ) {
    throw new Error('APP_URL must be a valid HTTP or HTTPS URL');
  }

  return new URL(`/verify-email?token=${encodeURIComponent(token)}`, appUrl).toString();
};

const sendVerificationEmail = async (to, name, token) => {
  const verificationUrl = getVerificationUrl(token);
  const host = process.env.SMTP_HOST;

  if (!host) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP_HOST must be configured to send verification emails');
    }

    console.info(`Email verification link for ${to}: ${verificationUrl}`);
    return;
  }

  const port = Number(process.env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port');
  }

  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error('SMTP_USER and SMTP_PASS must both be configured');
  }

  const from = process.env.EMAIL_FROM;
  if (!from) {
    throw new Error('EMAIL_FROM must be configured to send verification emails');
  }

  const secure = process.env.SMTP_SECURE === 'true';
  const requireTls = process.env.NODE_ENV === 'production' ||
    process.env.SMTP_REQUIRE_TLS !== 'false';
  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(!secure && requireTls ? { requireTLS: true } : {}),
    tls: { minVersion: 'TLSv1.2' },
    ...(user && pass ? { auth: { user, pass } } : {})
  });

  await transport.sendMail({
    from,
    to,
    subject: 'Verify your DevConnector email address',
    text: `Hello ${name},\n\nVerify your email address by opening this link:\n${verificationUrl}\n\nThis link expires in 24 hours.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>Verify your email address by clicking the link below. It expires in 24 hours.</p><p><a href="${escapeHtml(verificationUrl)}">Verify email address</a></p>`
  });
};

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

module.exports = { sendVerificationEmail };