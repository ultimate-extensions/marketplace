# Registry

This folder builds the catalogue for Ultimate Extensions. The contract is in [docs/spec.md](../docs/spec.md).

## What it does

The crawler reads GitHub. It finds repos with the topic `ultimate-extension`. It checks each release. It writes four files (the compatibility check adds `compat.json` and `removed.json`):

- `catalogue/v1.json` lists the extensions.
- `stats.json` holds the download counts and, when known, the install counts.
- `report.json` tells why each release is listed or rejected.
- `blocked.json` is the block list, with `generatedAt` added.

The crawler never runs extension code. It type-checks each extension with `scripts/check-extension.ts` of the pinned Ultimate.

## Run it

You need Node 26, a `GITHUB_TOKEN` and a checkout of Ultimate at the tag in `compat.json`. Install that checkout with `pnpm install`.

```sh
GITHUB_TOKEN=$(gh auth token) ULTIMATE_CLONE=/path/to/ultimate node registry/src/crawl.ts out
```

The crawler reads `out/report.json` first. It reuses the result for the same repo, tag, sha256 and pinned tag.

## Block list

`registry/blocked.json` is the source. The crawler publishes it as `blocked.json` with `generatedAt` added.

```json
{ "blocked": [ { "type": "id", "value": "evil-ext", "reason": "malware", "note": "Tell the user why.", "issue": "https://github.com/…/issues/12", "blockedAt": "2026-12-16" } ] }
```

- `type` is `id`, `repo` or `owner`. The crawler ignores case for `repo` and `owner`.
- `reason` is `malware`, `license`, `policy` or `request`.
- `note` and `blockedAt` (`YYYY-MM-DD`) are required. `issue` is optional.
- The crawler rejects a release when its id, repo or owner matches. The report names the `reason`.
- The crawler throws at start when an entry has an unknown `type` or `reason`, or lacks `note` or `blockedAt`.

## Install counts

The crawler reads `GET <INSTALLS_URL>/stats` with a 10 s timeout. The default is the counter Worker in `worker/`. Set `INSTALLS_URL` to an empty value to turn it off.

When the counter answers, the crawler adds `installs` and `installs30d` to `stats.json` for each id with at least one install. On any error, it logs one line and leaves the fields out. The crawl never fails for this.

## Attestations

For each new release, the crawler asks `GET /repos/{owner}/{repo}/attestations/sha256:{sha256}`. It sets `attested` in `report.json` and on the version in `catalogue/v1.json`:

- `true` when GitHub returns at least one attestation.
- `false` on a 404.
- Left out on any other error.

The crawler asks once for each release. `templates/release.yml` makes the attestation with `actions/attest-build-provenance@v2`.

## Compatibility check

The compatibility check runs once a week and on each new Ultimate release. It reads `out/catalogue/v1.json`. For each extension, it picks the version that fits the API level of the newest Ultimate release. It type-checks that version against that release only. It never runs extension code.

It writes two files:

- `compat.json` holds the state of each extension: `works` or `broken-release`. An old `broken-main` reads as `works`.
- `removed.json` lists the extensions that stayed `broken-release` for 90 days.

After 30 days with `broken-release`, the extension is `hidden`. The crawler leaves out a removed version and all older versions. A newer version brings the extension back.

The check opens one issue in the author's repo on the first red run. It comments and closes the issue on the first green run. The 30 and 90 days count from the first red run. It needs the repo secret `ISSUES_TOKEN`: a token that can open issues in public repos. Without it, the check only logs what it would do.

```sh
GITHUB_TOKEN=$(gh auth token) \
ULTIMATE_RELEASE_CLONE=/path/to/release RELEASE_TAG=v2026.12.1 \
node registry/src/compatibility.ts out
```

The check reuses a result when the sha256 and the release tag are the same.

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
- `blocked.json` is the block list source (see Block list).
- `builtins.json` lists the built-in extension names. Make it again with `node registry/src/builtins.ts <ultimate clone>` when `pinned` changes.
- `templates/release.yml` is the release workflow for authors. They copy it to their repo.
- `src/compatibility.ts` is the compatibility check.
- `.github/workflows/compatibility.yml` runs the compatibility check on Monday at 03:30 UTC. Then it starts the crawl workflow to rebuild the site.
- `.github/workflows/crawl.yml` runs the crawler every 30 minutes and pushes the output to the `catalogue` branch. When Ultimate has a release newer than the one in `compat.json`, it also starts the compatibility check.
