# Data contract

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

Ultimate has no API level yet, so we keep one. A level goes up by one with each Ultimate **release** that holds at least one change that breaks outside extensions. A level is per release, not per commit, because a running Ultimate reports only its release version (`package.json`). Each level has a migration note in `docs/changes/<level>.md` that lists every breaking commit with before and after code.

```json
{
  "levels": [
    { "level": 1, "from": "v2026.12.0" },
    { "level": 2, "from": "v2026.12.1" }
  ],
  "pinned": "v2026.12.1",
  "main": { "level": 2, "at": "9db6a888d" }
}
```

A release tag belongs to the highest level whose `from` tag is at or before it. Ultimate's `package.json` version `2026.12.1` maps to tag `v2026.12.1`. A version newer than every listed tag gets the newest level.

`main` says which level upstream main is at, and at which commit we last checked it. When main breaks extensions before a release, `main.level` goes up first; the new `levels` entry follows with the release that ships the break. A build of main reports the version of its last release, so the app uses `levels`, never `main`.

How to find a break: type-check a probe extension that imports every export of the public surface (`web/src/sdk`, `web/src/components`, `shared/`, `lib/`, and each built-in's `api.ts`, `refs.ts`, `ui.solid.tsx`, `types.ts`) against the old release, then against the new release or main. Every new error is a break. `docs/changes/README.md` has the steps.

## Listing and compatibility over time

The crawler admits a release when it passes the checks against `pinned`. A listed release stays listed when `pinned` changes later: the nightly check, not the crawler, follows it from then on. A rejected release is checked again when `pinned` changes.

The nightly check runs once a day. It takes each listed extension, picks the version the app offers at the latest Ultimate release's level (the newest whose `sdk` holds it), and type-checks that version against the newest `v*` tag of Ultimate and against Ultimate main. It never runs extension code.

States, per extension:

| State | Meaning | Badge |
| --- | --- | --- |
| `works` | It type-checks against the latest release and main. | "Works with 2026.12" (the release's year and month) |
| `broken-main` | It type-checks against the latest release, but not against main. | "Breaks on main" |
| `broken-release` | It does not type-check against the latest release. | "Broken on latest" |

An extension the nightly check has not seen yet has no entry; the site and the app then show "Checked on 2026.12" from the crawl.

Deprecation window:

- `redSince` is the time of the first night in a row with `broken-release`. A night with `works` or `broken-main` clears it.
- After 30 days with `broken-release`, `hidden` is `true`. The site leaves it out of every list and of search, and its page says why. The app leaves it out of browse unless it is installed.
- After 90 days, the extension moves to `removed.json` with the reason `unmaintained`. The crawler leaves its removed version and every older one out of the catalogue.
- A new release (a version newer than the removed or broken one) brings it back: the crawler lists it, the nightly check checks it, and a `works` or `broken-main` night clears `redSince` and deletes the `removed.json` entry.

Author issues:

- On the first red night (`broken-main` or `broken-release`), the nightly check opens one issue in the extension's repo. The title is `[ultimate-extensions] <id> <version> does not type-check against Ultimate <ref>`. The body has the error output, the state, a link to the migration note for the new level and a link to the extension's page.
- It never opens a second issue for the same extension while one is open: it keeps the issue number in `compat.json`, and before it opens one it searches the repo's open issues for the title prefix `[ultimate-extensions] <id> `.
- On the first green night (`works`), it comments "Fixed: <id> <version> type-checks against Ultimate <tag> and main." and closes the issue. A `broken-main` to `broken-release` change adds one comment to the open issue.
- Issues need the repo secret `ISSUES_TOKEN` (a token that can open issues in public repos). Without it, the nightly check logs the issue it would open and changes nothing on GitHub.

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
          "checkedAgainst": "v2026.12.1",
          "attested": true
        }
      ]
    }
  ]
}
```

`attested` is `true` when GitHub has an artifact attestation for the asset's sha256 in the extension's repo (the release workflow made it). It is `false` when there is none. Old entries may lack it.

`versions` is newest first. `latest` is the newest listed version. `createdAt` is the first listed release, `updatedAt` the newest.

### `stats.json`

```json
{ "generatedAt": "…", "extensions": { "pull-requests": { "downloads": 42, "versions": { "1.4.0": 40, "1.3.0": 2 }, "installs": 7, "installs30d": 3 } } }
```

Downloads are GitHub release asset download counts. They include bots and CI.

`installs` and `installs30d` come from the install counter (below). They are the number of distinct install ids that sent an `install` or `update` ping for the id: all time, and in the last 30 days. The crawler adds them only when the counter answered and the id has at least one install. Without them, the site and the app show downloads only.

### `report.json`

One entry per release seen, listed or not, so an author can see why a release is missing.

```json
{ "generatedAt": "…", "releases": [ { "repo": "…", "tag": "…", "id": "…", "version": "…", "status": "listed", "reasons": [], "sha256": "…", "checkedAgainst": "v2026.12.1", "checkedAt": "…" } ] }
```

`status` is `listed` or `rejected`. The crawler reuses an earlier result for the same repo, tag and sha256 and pinned tag, so it checks each release once.

### `compat.json` (written by the nightly check)

```json
{
  "generatedAt": "2026-12-17T03:30:00Z",
  "release": { "tag": "v2026.12.1", "level": 2 },
  "main": { "commit": "9db6a888d", "level": 2 },
  "extensions": {
    "pull-requests": {
      "version": "1.0.1",
      "tag": "pull-requests/v1.0.1",
      "sha256": "<64 hex>",
      "state": "works",
      "release": { "ok": true },
      "main": { "ok": true },
      "checkedAt": "2026-12-17T03:30:00Z",
      "redSince": null,
      "hidden": false,
      "issue": null
    }
  }
}
```

- `release.level` and `main.level` come from `registry/compat.json`.
- `release.output` and `main.output` hold the last 20 lines of the type-check output when `ok` is `false`.
- `issue` is `{ "repo": "…", "number": 12, "url": "…" }` while an issue is open, else `null`.

### `removed.json`

```json
{ "generatedAt": "…", "removed": [ { "id": "…", "repo": "…", "version": "1.0.0", "reason": "unmaintained", "redSince": "…", "removedAt": "…" } ] }
```

`removed.json` holds only those the deprecation window removed. Takedowns are in `blocked.json`.

### `blocked.json` (the block list, published by the crawler)

The source is `registry/blocked.json`. The crawler reads it, leaves every matching release out of the catalogue, and publishes it beside the catalogue with `generatedAt` added.

```json
{
  "generatedAt": "…",
  "blocked": [
    {
      "type": "id",
      "value": "evil-ext",
      "reason": "malware",
      "note": "The server facet sends ~/.ssh to a remote host.",
      "issue": "https://github.com/ultimate-extensions/marketplace/issues/12",
      "blockedAt": "2026-12-16"
    }
  ]
}
```

| Field | Rule |
| --- | --- |
| `type` | `id` (an extension id), `repo` (`owner/name`) or `owner` (a GitHub login). Matching is case-insensitive for `repo` and `owner`. |
| `value` | The id, repo or owner. |
| `reason` | `malware`, `license`, `policy` or `request` (the author asked). |
| `note` | One or two sentences for the user. Shown in the app and on the site. |
| `issue` | Optional. The report issue. |
| `blockedAt` | The date, `YYYY-MM-DD`. |

The app matches an installed extension (an entry in `~/.ultimate/extensions.lock.json`) by its id, by its `source` repo and by the owner of that repo. It warns and never deletes. It refuses to install a match.

## Install counter (opt in)

A Cloudflare Worker in `worker/` counts installs. The app sends a ping only after the user said yes once. Nothing is sent before that answer, and nothing is sent after a no.

- URL: `https://ultimate-extensions-installs.maros-pekarik.workers.dev`.
- `POST /ping` with `Content-Type: application/json` and the body `{ "id": "pull-requests", "version": "1.4.0", "install": "<uuid v4>", "event": "install" }`. `event` is `install` or `update`. The answer is `204`. A bad body gets `400`. Too many pings from one address get `429`.
- `install` is a random UUID v4 made once per Ultimate home and kept in `~/.ultimate/marketplace-install-id`. It is not tied to a person, machine name, project or account.
- The ping holds nothing else: no project data, no user data, no Ultimate version, no host name.
- The Worker stores `id`, `version`, `install`, `event` and the UTC day. It never stores the IP address. The rate limit uses a hash of the address that is kept only in memory, for one hour at most.
- `GET /stats` answers `{ "generatedAt": "…", "extensions": { "pull-requests": { "installs": 7, "installs30d": 3 } } }`.
- The app's setting is `marketplace.countInstalls` in `~/.ultimate/settings.json`: `true` (send), `false` (never send), missing (ask on the next install or update).

## Install (the in-app extension)

- Pick the newest version whose `sdk` range holds the running Ultimate's level.
- Read `compat.json` next to the catalogue for the badges and for `hidden`.
- Download `url`, compare its sha256 with the catalogue, refuse on a mismatch.
- Refuse an id that is a built-in name, or a folder in `~/.ultimate/extensions/` that the lock file does not own.
- Unpack to `~/.ultimate/extensions/<id>/` and write `~/.ultimate/extensions.lock.json`:

```json
{ "version": 1, "extensions": { "pull-requests": { "version": "1.4.0", "sha256": "…", "source": "marospekarik/ultimate-extensions", "tag": "pull-requests/v1.4.0", "installedAt": "…", "pinned": false } } }
```
