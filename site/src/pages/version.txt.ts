import { execSync } from 'node:child_process';

// The build marker: the commit sha of the built main and the build time.
// A live check polls it to know that the new deploy is live (scripts/live-check.sh).
export const GET = () => {
  const sha = process.env.GITHUB_SHA || execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  return new Response(`${sha}\n${new Date().toISOString()}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
