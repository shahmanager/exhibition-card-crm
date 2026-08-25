import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

// Makes D1/KV bindings available under `next dev` as local emulations too.
initOpenNextCloudflareForDev();

const config: NextConfig = {
  // Pinned because a stray package-lock.json in the user's home directory makes Next
  // infer C:\Users\<user> as the workspace root, which silently changes module and
  // asset resolution. Without this the dev server starts but serves nothing.
  outputFileTracingRoot: __dirname,

  // Exhibition media is served only through short-lived same-origin signed URLs.
  images: { remotePatterns: [], unoptimized: true },

  // The seed and smoke scripts run under tsx outside the bundler; keep the build
  // honest about type errors rather than letting them through.
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: false },
};

export default config;
