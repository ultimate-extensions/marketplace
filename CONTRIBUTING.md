# Contributing

Ultimate Extensions is a community catalogue of extensions for [Ultimate](https://github.com/HazAT/ultimate). It is not official. Listings are not reviewed.

## List your extension

You do not open a pull request here. A crawler finds your repo on GitHub and lists each release that passes the checks.

1. Read the [listing rules](docs/listing-rules.md). They say what may be listed and what happens when a rule is broken.
2. Follow [Publish an extension](https://ultimate-extensions.pages.dev/publish/): a public repo with a license, the topic `ultimate-extension`, a tag `<id>/vX.Y.Z` and a release with `<id>-<version>.tar.gz`.
3. Or let Ultimate do it with the [publish skill](https://ultimate-extensions.pages.dev/skills/publish-extension/SKILL.md). It checks the rules and asks you before it pushes.
4. After about 30 minutes, find your tag in [`report.json`](https://ultimate-extensions.pages.dev/report.json). A rejected release lists its reasons.

## Report an extension

- Malware, a license problem, a policy breach, or the author wants it removed: use the [takedown form](https://github.com/ultimate-extensions/marketplace/issues/new?template=takedown.yml).
- Other problems, such as a broken extension: use the [report form](https://github.com/ultimate-extensions/marketplace/issues/new?template=report.yml).
- The [policy](https://ultimate-extensions.pages.dev/policy/) says how we handle reports and blocks.

## Change this repo

- Open an issue first for a large change.
- `docs/spec.md` is the data contract. A change to the catalogue, the checks or the crawler updates it in the same commit.
- Run the tests of the part you change: `pnpm test` in `registry/` or `worker/`, and `pnpm build` in `site/`.
- Write short, plain sentences in the docs and on the site.
