# Registry

This folder builds the catalogue for Ultimate Extensions. The contract is in [docs/spec.md](../docs/spec.md).

## What it does

The crawler reads GitHub. It finds repos with the topic `ultimate-extension`. It checks each release. It writes three files:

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
- `.github/workflows/crawl.yml` runs the crawler every 30 minutes and pushes the output to the `catalogue` branch.
