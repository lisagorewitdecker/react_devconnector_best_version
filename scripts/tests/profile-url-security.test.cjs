const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const { test } = require('node:test');

process.env.JWT_SECRET = 'profile-url-security-test-secret-at-least-32-bytes';

const express = require('express');
const jwt = require('jsonwebtoken');
const app = express();
app.use(express.json());
app.use('/api/profile', require('../../routes/api/profile'));

test('profile updates reject unsafe website and social URLs', {
  timeout: 5000,
}, async (t) => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  await once(server, 'listening');

  const token = jwt.sign({ user: { id: '507f1f77bcf86cd799439011' } }, process.env.JWT_SECRET);
  for (const field of ['website', 'youtube', 'twitter', 'instagram', 'linkedin', 'facebook']) {
    const response = await new Promise((resolve, reject) => {
      const request = http.request({
        hostname: '127.0.0.1',
        port: server.address().port,
        method: 'POST',
        path: '/api/profile',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
      }, resolve);
      request.on('error', reject);
      request.end(JSON.stringify({
        status: 'developer',
        skills: 'javascript',
        [field]: 'javascript://host%0aalert(1)',
      }));
    });

    assert.equal(response.statusCode, 400, `${field} must reject javascript: URLs`);
    response.resume();
  }
});
