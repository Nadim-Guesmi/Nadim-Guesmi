import type { NextConfig } from 'next';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

const config: NextConfig = {
  transpilePackages: ['@edoctour/crypto', '@edoctour/api'],
  // PGlite loads its WebAssembly and data files from its own package directory at runtime.
  serverExternalPackages: ['@electric-sql/pglite'],
  turbopack: { root },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  async headers() {
    // Keys live in this origin's IndexedDB: keep third-party scripts and framing out.
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
      ],
    }];
  },
};
export default config;
