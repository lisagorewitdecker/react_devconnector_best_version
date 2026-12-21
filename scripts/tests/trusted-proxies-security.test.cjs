const assert = require('node:assert/strict');
const { test } = require('node:test');
const getTrustedProxies = require('../../middleware/trustedProxies');

test('does not trust forwarded IP headers by default', () => {
  const configuredProxies = process.env.TRUSTED_PROXIES;
  delete process.env.TRUSTED_PROXIES;

  try {
    assert.equal(getTrustedProxies(), false);
  } finally {
    if (configuredProxies === undefined) delete process.env.TRUSTED_PROXIES;
    else process.env.TRUSTED_PROXIES = configuredProxies;
  }
});

test('trusts only explicitly configured proxy addresses and CIDRs', () => {
  assert.deepEqual(getTrustedProxies('127.0.0.1,10.0.0.0/8'), [
    '127.0.0.1',
    '10.0.0.0/8',
  ]);
  assert.deepEqual(getTrustedProxies(' 127.0.0.1, 10.0.0.0/8 '), [
    '127.0.0.1',
    '10.0.0.0/8',
  ]);
  assert.equal(getTrustedProxies(' , '), false);
});
