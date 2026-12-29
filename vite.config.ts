import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

// Phones can't reach "localhost", so in dev the TV's QR code points at this LAN address instead.
function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '';
}

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Content-Security-Policy for production builds (dev needs inline scripts for HMR).
// gstatic hosts the Google Cast SDKs; https:/wss: covers the PeerJS signaling server.
// The phone may hit LNA_PROBE_URL (src/phone/localNetwork.ts) to trigger Chrome's local network prompt.
const cspPolicy = (isTv: boolean) =>
  [
    "default-src 'self'",
    "script-src 'self' https://www.gstatic.com",
    // The Cast receiver talks to the Chromecast platform over ws://localhost:8008.
    `connect-src 'self' https: wss:${isTv ? ' ws://localhost:8008' : ' http://10.255.255.254'}`,
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:",
    'frame-src https://www.gstatic.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml(html, ctx) {
      const isTv = ctx.path.includes('/tv/');
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${cspPolicy(isTv)}" />`);
    },
  };
}

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), tailwindcss(), csp()],
  define: {
    __LAN_HOST__: JSON.stringify(lanAddress()),
  },
  build: {
    rollupOptions: {
      input: {
        main: root('./index.html'),
        tv: root('./tv/index.html'),
      },
    },
  },
});
