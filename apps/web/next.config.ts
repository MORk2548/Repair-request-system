import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // the e2e server sets this, so it can run beside a dev server in the same checkout without sharing a build folder
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // both packages ship TypeScript source with no build step
  transpilePackages: ['@repair/core', '@repair/api'],
  // the monorepo root; otherwise Next guesses from any lockfile it finds further up the disk
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  // `next dev` would write its own AGENTS.md into apps/web; this repo keeps one at the root
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // proxy.ts sends the full Content-Security-Policy on every page it serves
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
