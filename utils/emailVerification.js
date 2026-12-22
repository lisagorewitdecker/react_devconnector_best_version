const crypto = require('crypto');

const createVerificationToken = () => {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  return { token, tokenHash };
};

const sendVerificationEmail = async (email, token) => {
  const { EMAIL_FROM, RESEND_API_KEY, CLIENT_URL } = process.env;

  if (!EMAIL_FROM || !RESEND_API_KEY || !CLIENT_URL) {
    throw new Error('Email verification is not configured');
  }

  const verificationUrl = new URL('/verify-email', CLIENT_URL);
  if (!['http:', 'https:'].includes(verificationUrl.protocol)) {
    throw new Error('Invalid CLIENT_URL');
  }
  verificationUrl.searchParams.set('token', token);

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: 'Bearer ' + RESEND_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email],
      subject: 'Verify your DevConnector email address',
      html: `<p>Click <a href="${verificationUrl.toString().replace(/&/g, '&amp;')}">here</a> to verify your email address.</p>`
    })
  });

  if (!response.ok) {
    throw new Error('Email verification message could not be sent');
  }
};

module.exports = { createVerificationToken, sendVerificationEmail };
