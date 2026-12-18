import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Serves the publish skill from the repo's skills/ folder, so authors install it with one curl.
// The build runs from site/.
export const GET = () =>
  new Response(readFileSync(resolve('../skills/publish-extension/SKILL.md'), 'utf8'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
