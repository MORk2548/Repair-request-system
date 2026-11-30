import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // the e2e server sets this, so it can run beside a dev server in the same checkout without sharing a build folder
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // both packages ship TypeScript source with no build step
  transpilePackages: ['@repair/core', '@repair/api'],
  // the monorepo root; otherwise Next guesses from any lockfile it finds further up the disk
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // no other site may frame these pages (clickjacking); a full CSP still needs testing against Next's inline scripts
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default config;
