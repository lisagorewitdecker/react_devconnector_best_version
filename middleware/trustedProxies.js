const getTrustedProxies = (value = process.env.TRUSTED_PROXIES) => {
  const proxies = (value || '')
    .split(',')
    .map((proxy) => proxy.trim())
    .filter(Boolean);

  return proxies.length ? proxies : false;
};

module.exports = getTrustedProxies;
