import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Serves the listing rules as Markdown for agents. The build runs from site/.
export const GET = () =>
  new Response(readFileSync(resolve('../docs/listing-rules.md'), 'utf8'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
