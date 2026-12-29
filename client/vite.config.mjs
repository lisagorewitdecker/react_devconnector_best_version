import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const port = process.env.PORT ?? '5000';
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const proxyTarget = process.env.API_PROXY_TARGET ?? `http://localhost:${port}`;
let proxyUrl;
try {
  proxyUrl = new URL(proxyTarget);
} catch {
  throw new Error('API_PROXY_TARGET must be a valid http or https URL');
}

if (proxyUrl.protocol !== 'http:' && proxyUrl.protocol !== 'https:') {
  throw new Error('API_PROXY_TARGET must be a valid http or https URL');
}

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': proxyTarget
    }
  }
});
