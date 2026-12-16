# Phase 1 data contract

This file is the contract between the registry, the site, the in-app `marketplace` extension and the authors. Change it only together with the code that reads it.

## The manifest: `ultimate.json`

An extension folder has `ultimate.json` next to its `README.md`. The JSON Schema is `registry/schema/ultimate.schema.json`.

```json
{
  "id": "pull-requests",
  "name": "Pull requests",
  "description": "Review and merge GitHub PRs without leaving Ultimate.",
  "version": "1.4.0",
  "sdk": ">=1",
  "category": "code-and-reviews",
  "requires": ["gh"],
  "permissions": ["network", "shell", "secrets:GITHUB_TOKEN"],
  "screenshots": ["screenshot.webp"],
  "license": "MIT"
}
```

| Field | Rule |
| --- | --- |
| `id` | Required. `^[a-z][a-z0-9-]{1,39}$`. It is the folder name after install. It must not be a built-in extension name of the pinned Ultimate. |
| `name` | Required. 1–40 characters. |
| `description` | Required. One sentence, 10–140 characters. |
| `version` | Required. Semver `X.Y.Z`. It must equal the version in the release tag. |
| `sdk` | Required. A range of extension API levels: comparators separated by spaces, each `>=N`, `>N`, `<=N`, `<N` or `=N`, or `*`. Example: `>=1 <3`. |
| `category` | Required. One of the categories below. |
| `requires` | Optional. Programs or services the extension needs (`gh`, `docker`), shown on the page. |
| `permissions` | Optional. Any of `network`, `shell`, `files`, `models`, `secrets:<NAME>`. Not enforced; shown before install. |
| `screenshots` | Optional. Up to 6 paths inside the folder (`.webp`, `.png`, `.jpg`, `.gif`). The first is the card image. |
| `license` | Optional. An SPDX id. The repo license is used when it is missing. |

Categories: `agents`, `code-and-reviews`, `docs-and-notes`, `integrations`, `phone`, `usage-and-costs`, `appearance`, `workflow`.

## How an author lists an extension

1. Add the GitHub topic `ultimate-extension` to the repo.
2. Push a tag: `vX.Y.Z` in a repo with one extension at its root, or `<id>/vX.Y.Z` in a repo with many extensions, each in the folder `<id>/`.
3. Publish a GitHub release for that tag with one asset `<id>-<version>.tar.gz`. The archive holds one top-level folder `<id>/`. The release workflow in `registry/templates/release.yml` does steps 2–3 from a tag push.

Drafts and prereleases are skipped. Forks and archived repos are skipped.

## Checks per release

The crawler lists a release when all of these pass:

- The asset exists, unpacks safely (no absolute paths, no `..`, no links out of the folder) and is under 20 MB.
- `ultimate.json` is valid, and its `id` and `version` match the tag and asset name.
- The folder has `README.md` and `server.ts` or `web.solid.tsx`.
- The `id` is not a built-in name and no other repo listed it first.
- The repo, owner and id are not in `registry/blocked.json`.
- `node <clone>/scripts/check-extension.ts <folder>` passes against the pinned Ultimate (the newest tag in `registry/compat.json`).

The crawler never runs extension code.

## Compatibility table: `registry/compat.json`

Ultimate has no API level yet, so we keep one. A level goes up by one on each Ultimate change that breaks outside extensions.

```json
{ "levels": [ { "level": 1, "from": "v2026.12.0" } ], "pinned": "v2026.12.1" }
```

A release tag belongs to the highest level whose `from` tag is at or before it. Ultimate's `package.json` version `2026.12.1` maps to tag `v2026.12.1`. A version newer than every listed tag gets the newest level.

## Outputs

The crawler writes these files. The site and the app read them from `https://ultimate-extensions.pages.dev/`.

### `catalogue/v1.json` (frozen: fields are only added, never removed or renamed)

```json
{
  "schema": 1,
  "generatedAt": "2026-12-16T12:00:00Z",
  "compat": { "levels": [ { "level": 1, "from": "v2026.12.0" } ], "pinned": "v2026.12.1" },
  "extensions": [
    {
      "id": "pull-requests",
      "name": "Pull requests",
      "description": "Review and merge GitHub PRs without leaving Ultimate.",
      "category": "code-and-reviews",
      "author": { "login": "marospekarik", "url": "https://github.com/marospekarik" },
      "repo": "marospekarik/ultimate-extensions",
      "path": "pull-requests",
      "license": "MIT",
      "requires": ["gh"],
      "permissions": ["network", "shell"],
      "screenshots": ["https://raw.githubusercontent.com/<repo>/<tag>/<path>/screenshot.webp"],
      "readme": "https://raw.githubusercontent.com/<repo>/<tag>/<path>/README.md",
      "createdAt": "2026-12-16T12:00:00Z",
      "updatedAt": "2026-12-16T12:00:00Z",
      "latest": "1.4.0",
      "versions": [
        {
          "version": "1.4.0",
          "tag": "pull-requests/v1.4.0",
          "sdk": ">=1",
          "url": "https://github.com/<repo>/releases/download/<tag>/pull-requests-1.4.0.tar.gz",
          "sha256": "<64 hex>",
          "size": 12345,
          "publishedAt": "2026-12-16T12:00:00Z",
          "checkedAgainst": "v2026.12.1"
        }
      ]
    }
  ]
}
```

`versions` is newest first. `latest` is the newest listed version. `createdAt` is the first listed release, `updatedAt` the newest.

### `stats.json`

```json
{ "generatedAt": "…", "extensions": { "pull-requests": { "downloads": 42, "versions": { "1.4.0": 40, "1.3.0": 2 } } } }
```

Downloads are GitHub release asset download counts. They include bots and CI.

### `report.json`

One entry per release seen, listed or not, so an author can see why a release is missing.

```json
{ "generatedAt": "…", "releases": [ { "repo": "…", "tag": "…", "id": "…", "version": "…", "status": "listed", "reasons": [], "sha256": "…", "checkedAgainst": "v2026.12.1", "checkedAt": "…" } ] }
```

`status` is `listed` or `rejected`. The crawler reuses an earlier result for the same repo, tag and sha256 and pinned tag, so it checks each release once.

## Install (the in-app extension)

- Pick the newest version whose `sdk` range holds the running Ultimate's level.
- Download `url`, compare its sha256 with the catalogue, refuse on a mismatch.
- Refuse an id that is a built-in name, or a folder in `~/.ultimate/extensions/` that the lock file does not own.
- Unpack to `~/.ultimate/extensions/<id>/` and write `~/.ultimate/extensions.lock.json`:

```json
{ "version": 1, "extensions": { "pull-requests": { "version": "1.4.0", "sha256": "…", "source": "marospekarik/ultimate-extensions", "tag": "pull-requests/v1.4.0", "installedAt": "…", "pinned": false } } }
```
