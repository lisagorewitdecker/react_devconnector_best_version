const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');

test('profile URLs are normalized safely and mutation fields come from the body', {
  timeout: 10000
}, async (t) => {
  let savedProfile;
  const restoreModules = [];
  const stubModule = (request, exports) => {
    const modulePath = require.resolve(request);
    const previousModule = require.cache[modulePath];
    restoreModules.push(() => {
      if (previousModule) require.cache[modulePath] = previousModule;
      else delete require.cache[modulePath];
    });
    require.cache[modulePath] = {
      id: modulePath,
      filename: modulePath,
      loaded: true,
      exports
    };
  };

  stubModule('../../middleware/auth', (req, res, next) => {
    req.user = { id: 'test-user-id' };
    next();
  });
  stubModule('../../models/Profile', {
    findOneAndUpdate: async (_query, update) => {
      savedProfile = update.$set;
      return savedProfile;
    }
  });
  stubModule('../../models/User', {});
  stubModule('../../models/Post', {});

  const express = require('express');
  const rateLimit = require('express-rate-limit');
  const app = express();
  app.use(express.json());
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));
  app.use('/api/profile', require('../../routes/api/profile'));

  const server = http.createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    restoreModules.forEach((restore) => restore());
    return new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/profile`;
  const post = (path, body) => fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const validProfile = { status: 'Developer', skills: ['Node.js'] };

  const domainPort = await post('/', {
    ...validProfile,
    website: 'example.com:8443'
  });
  assert.equal(domainPort.status, 200);
  assert.equal(new URL(savedProfile.website).protocol, 'https:');
  assert.equal(new URL(savedProfile.website).port, '8443');

  const localPort = await post('/', {
    ...validProfile,
    website: 'localhost:3000'
  });
  assert.equal(localPort.status, 200);
  assert.equal(new URL(savedProfile.website).hostname, 'localhost');
  assert.equal(new URL(savedProfile.website).port, '3000');

  for (const website of [
    'javascript:alert(1)',
    'javascript:4444',
    'data:text/html,<script>alert(1)</script>',
    'http:example.com'
  ]) {
    const invalidUrl = await post('/', { ...validProfile, website });
    assert.equal(invalidUrl.status, 400, `${website} should be rejected`);
  }

  const querySkills = await post('/?skills=Node.js', { status: 'Developer' });
  assert.equal(querySkills.status, 400);
  const queryWebsite = await post('/?website=javascript%3Aalert(1)', validProfile);
  assert.equal(queryWebsite.status, 400);

  const afterInvalidInput = await post('/', {
    ...validProfile,
    website: 'https://example.com'
  });
  assert.equal(afterInvalidInput.status, 200);
});