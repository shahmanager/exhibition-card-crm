import type { NextConfig } from 'next';

const config: NextConfig = {
  // Pinned because a stray package-lock.json in the user's home directory makes Next
  // infer C:\Users\<user> as the workspace root, which silently changes module and
  // asset resolution. Without this the dev server starts but serves nothing.
  outputFileTracingRoot: __dirname,

  // Card images are served from R2 through short-lived signed URLs, never as public
  // objects — a visiting card is personal data and must not sit on a guessable URL.
  images: { remotePatterns: [{ protocol: 'https', hostname: '**.r2.cloudflarestorage.com' }] },

  // The seed and smoke scripts run under tsx outside the bundler; keep the build
  // honest about type errors rather than letting them through.
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: false },
};

export default config;
