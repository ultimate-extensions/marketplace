import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The site map for agents (llmstxt.org format). The short rules come from docs/listing-rules.md:
// the bold first sentence of each numbered rule. The build runs from site/.
const SITE = 'https://ultimate-extensions.pages.dev';
const REPO = 'https://github.com/ultimate-extensions/marketplace';

export const GET = () => {
  const rules = readFileSync(resolve('../docs/listing-rules.md'), 'utf8')
    .split('\n')
    .filter((l) => /^\d+\. \*\*/.test(l))
    .map((l) => l.replace(/^(\d+)\. \*\*(.+?)\*\*.*$/, '$1. $2'));
  const body = `# Ultimate Extensions

> A community catalogue of extensions for Ultimate (https://github.com/HazAT/ultimate), the agent web UI. A crawler lists each extension from GitHub. Listings are not reviewed. The catalogue is not official.

An extension runs with the user's full rights. Read its source before you install it.

## How to list an extension

1. Install the publish skill: \`mkdir -p ~/.ultimate/skills/publish-extension && curl -fsSL ${SITE}/skills/publish-extension/SKILL.md -o ~/.ultimate/skills/publish-extension/SKILL.md\`. Then tell Ultimate "publish my <name> extension". The skill does steps 2 to 6 and asks the author before it pushes.
2. Put the extension folder at \`<id>/\`, \`extensions/<id>/\` or \`.ultimate/extensions/<id>/\` in a public GitHub repo with a license.
3. Optional: add \`ultimate.json\` in the folder (fields in the spec).
4. Add the GitHub topic \`ultimate-extension\` to the repo.
5. Push the tag \`<id>/vX.Y.Z\` and publish a GitHub release with the asset \`<id>-<version>.tar.gz\`.
6. The crawler runs about every 30 minutes. Read \`report.json\` for the result: \`listed\` or \`rejected\` with \`reasons\`.

## Listing rules (short form)

Rules 1-11 are checked by the crawler; a failed release is rejected. Rules 12-18 rest on the author and on reports; a breach gets the id, repo or owner blocked. Full text with the reason and the result for each rule: ${SITE}/rules.md

${rules.join('\n')}

## Docs

- [Listing rules](${SITE}/rules.md): what may be listed, in Markdown.
- [Publish skill](${SITE}/skills/publish-extension/SKILL.md): an Ultimate skill that publishes an extension and checks the rules first.
- [Publish guide](${SITE}/publish/): the steps for people, with the manifest fields.
- [Data contract](${REPO}/blob/main/docs/spec.md): the catalogue format, the checks, compatibility and blocks.
- [Policy](${SITE}/policy/): not reviewed, reports, takedown and privacy.

## Data

- [Catalogue](${SITE}/catalogue/v1.json): every listed extension, its versions, archive URL and sha256.
- [Crawl report](${SITE}/report.json): one entry for each release the crawler saw, with \`listed\` or \`rejected\` and the reasons.
- [Block list](${SITE}/blocked.json): blocked ids, repos and owners, with a reason.
- [Compatibility](${SITE}/compat.json): the state of each extension against the latest Ultimate release.

## Optional

- [Source repo](${REPO}): the crawler, the site and the install counter. See AGENTS.md and CONTRIBUTING.md.
- [Report an extension](${REPO}/issues/new?template=report.yml), or [ask for a takedown](${REPO}/issues/new?template=takedown.yml).
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
