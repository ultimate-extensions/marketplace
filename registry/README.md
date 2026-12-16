# Registry

This folder builds the catalogue for Ultimate Extensions. The contract is in [docs/spec.md](../docs/spec.md).

## What it does

The crawler reads GitHub. It finds repos with the topic `ultimate-extension`. It checks each release. It writes three files (the nightly check adds `compat.json` and `removed.json`):

- `catalogue/v1.json` lists the extensions.
- `stats.json` holds the download counts.
- `report.json` tells why each release is listed or rejected.

The crawler never runs extension code. It type-checks each extension with `scripts/check-extension.ts` of the pinned Ultimate.

## Run it

You need Node 26, a `GITHUB_TOKEN` and a checkout of Ultimate at the tag in `compat.json`. Install that checkout with `pnpm install`.

```sh
GITHUB_TOKEN=$(gh auth token) ULTIMATE_CLONE=/path/to/ultimate node registry/src/crawl.ts out
```

The crawler reads `out/report.json` first. It reuses the result for the same repo, tag, sha256 and pinned tag.

## Nightly check

The nightly check runs once a day. It reads `out/catalogue/v1.json`. For each extension, it picks the version that fits the API level of the newest Ultimate release. It type-checks that version against the release and against Ultimate main. It never runs extension code.

It writes two files:

- `compat.json` holds the state of each extension: `works`, `broken-main` or `broken-release`.
- `removed.json` lists the extensions that stayed `broken-release` for 90 days.

After 30 days with `broken-release`, the extension is `hidden`. The crawler leaves out a removed version and all older versions. A newer version brings the extension back.

The check opens one issue in the author's repo on the first red night. It comments and closes the issue on the first green night. It needs the repo secret `ISSUES_TOKEN`: a token that can open issues in public repos. Without it, the check only logs what it would do.

```sh
GITHUB_TOKEN=$(gh auth token) \
ULTIMATE_RELEASE_CLONE=/path/to/release ULTIMATE_MAIN_CLONE=/path/to/main \
RELEASE_TAG=v2026.12.1 MAIN_COMMIT=9db6a888d \
node registry/src/nightly.ts out
```

The check reuses a result when the sha256, the release tag and the main commit are the same.

## Test

```sh
cd registry
pnpm test
pnpm check
```

## Files

- `schema/ultimate.schema.json` is the JSON Schema of `ultimate.json`.
- `src/manifest.ts` validates a manifest and parses `sdk` ranges.
- `src/compat.ts` maps an Ultimate tag to an API level.
- `src/surface.ts` lists the exports that a new Ultimate removed from the public surface. Run `node registry/src/surface.ts <old clone> <new clone>`. `docs/changes/README.md` tells how to add a level.
- `compat.json` holds the levels and the pinned tag. Raise a level when Ultimate breaks outside extensions.
- `blocked.json` lists blocked repos, owners and ids.
- `builtins.json` lists the built-in extension names. Make it again with `node registry/src/builtins.ts <ultimate clone>` when `pinned` changes.
- `templates/release.yml` is the release workflow for authors. They copy it to their repo.
- `src/nightly.ts` is the nightly check.
- `.github/workflows/nightly.yml` runs the nightly check at 03:30 UTC. Then it starts the crawl workflow to rebuild the site.
- `.github/workflows/crawl.yml` runs the crawler every 30 minutes and pushes the output to the `catalogue` branch.
