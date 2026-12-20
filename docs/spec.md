# Data contract

This file is the contract between the registry, the site, the in-app `marketplace` extension and the authors. Change it only together with the code that reads it.

## The manifest: `ultimate.json`

An extension folder can have `ultimate.json` next to its `README.md`. The JSON Schema is `registry/schema/ultimate.schema.json`. The manifest is optional: see [Without `ultimate.json`](#without-ultimatejson).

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
| `license` | Optional. An SPDX id. The repo license is used when it is missing. One of the two is required. |
| `fork` | Optional. `owner/repo` of a public fork of `HazAT/ultimate` that the extension needs. The fork must belong to the same GitHub account as the extension repo. The release is then listed "not checked" (see below). |

Categories: `agents`, `code-and-reviews`, `docs-and-notes`, `integrations`, `phone`, `usage-and-costs`, `appearance`, `workflow`.

### Without `ultimate.json`

The crawler infers the manifest (`registry/src/infer.ts`):

| Field | From |
| --- | --- |
| `id` | The folder name (the tag path). |
| `version` | The tag. |
| `name` | The README's first `# heading`, else the id in title case. |
| `description` | The first sentence of the README's first paragraph, at most 140 characters. |
| `sdk` | `>=N`, where N is the level of the pinned Ultimate. |
| `category` | `workflow`. |
| `permissions` | A text scan of the code. The catalogue entry gets `"inferred": true`, and the site and the app show them as "Detected", not "Declared". |
| `screenshots` | Files named `screenshot*` at the folder's top. |

## How an author lists an extension

1. Add the GitHub topic `ultimate-extension` to the repo.
2. Push a tag: `vX.Y.Z` in a repo with one extension at its root (it needs `ultimate.json`), or `<id>/vX.Y.Z` for the folder named `<id>`.
3. Publish a GitHub release for that tag with one asset `<id>-<version>.tar.gz`. The archive holds one top-level folder `<id>/`. The release workflow in `registry/templates/release.yml` does steps 2–3 from a tag push.

The publish skill (`skills/publish-extension/SKILL.md`, served at `https://ultimate-extensions.pages.dev/skills/publish-extension/SKILL.md`) does all steps for an author. It pushes only after the author's yes.

The listing rules (`docs/listing-rules.md`, served at `/rules/` and `/rules.md`) say what may be listed. The crawler checks rules 1–11; the others rest on the author and on reports. `/llms.txt` is the entry point for agents.

Drafts and prereleases are skipped. Forks and archived repos are skipped.

### Where the folder can be

The crawler reads the repo tree at the tag once (`registry/src/source.ts`, `findFolder`). The folder named `<id>` must hold `server.ts` or `web.solid.tsx`, and it must be one of:

- `<id>/`,
- `extensions/<id>/`,
- `**/.ultimate/extensions/<id>/` (for example `home/.ultimate/extensions/<id>/` in a dotfiles repo).

Exactly one folder may match. No match, or more than one, rejects the release with the reason in `report.json`. `release.yml` uses the same rule. The catalogue's `path` is the folder found. Setups will use the same search and the same license rule, without a tag.

### Id clashes

The first repo to list an id keeps it. A later repo with the same folder name lists as `<owner>-<id>` (the owner in lower case). Its catalogue entry has `"folder": "<id>"`, the folder name inside the archive. The catalogue, the page URL, the lock file key and the install counter use `<owner>-<id>`.

The app installs it into `~/.ultimate/extensions/<id>/`, the archive's folder, with `"folder": "<id>"` in its lock entry. Ultimate loads an extension only when its `name` equals its folder (`server/extensions.ts`), and the archive is the author's code with a fixed sha256, so it cannot be renamed. A user can therefore install only one of two clashing extensions. The app refuses the second with a clear message. A clash whose `<owner>-<id>` is not a valid id, or is taken too, is rejected.

## Checks per release

The crawler lists a release when all of these pass:

- The asset exists, unpacks safely (no absolute paths, no `..`, no links out of the folder) and is under 20 MB.
- Exactly one folder matches the tag (see above).
- The repo or `ultimate.json` has a license. A release with no license is rejected: others may not copy or install the code.
- When `ultimate.json` exists, it is valid, and its `id` and `version` match the tag and asset name.
- The folder has `README.md` and `server.ts` or `web.solid.tsx`.
- The `id` is not a built-in name. A later clash lists as `<owner>-<id>` (see above).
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
  "pinned": "v2026.12.1"
}
```

A release tag belongs to the highest level whose `from` tag is at or before it. Ultimate's `package.json` version `2026.12.1` maps to tag `v2026.12.1`. A version newer than every listed tag gets the newest level.

How to find a break: type-check a probe extension that imports every export of the public surface (`web/src/sdk`, `web/src/components`, `shared/`, `lib/`, and each built-in's `api.ts`, `refs.ts`, `ui.solid.tsx`, `types.ts`) against the old release, then against the new release. Every new error is a break. `docs/changes/README.md` has the steps.

## Listing and compatibility over time

The crawler admits a release when it passes the checks against `pinned`. A listed release stays listed when `pinned` changes later: the compatibility check, not the crawler, follows it from then on. A rejected release is checked again when `pinned` changes.

The compatibility check (`.github/workflows/compatibility.yml`) runs once a week, on Monday at 03:30 UTC. It also runs when Ultimate publishes a new release: each Crawl run reads the newest `v*` tag of Ultimate, and when it differs from the tag in `compat.json`, it starts the check (at most once in 6 hours). It takes each listed extension, picks the version the app offers at the latest Ultimate release's level (the newest whose `sdk` holds it), and type-checks that version against the newest `v*` tag of Ultimate. It does not check Ultimate main. It never runs extension code.

States, per extension:

| State | Meaning | Badge |
| --- | --- | --- |
| `works` | It type-checks against the latest release. | "Works with 2026.12" (the release's year and month) |
| `broken-release` | It does not type-check against the latest release. | "Broken on latest" |

A `compat.json` from before 2026-12-17 can hold the old state `broken-main` (it worked on the release, but not on main). The check, the site and the app read it as `works`.

An extension the compatibility check has not seen yet has no entry; the site and the app then show "Checked on 2026.12" from the crawl.

Deprecation window:

- `redSince` is the time of the first run in a row with `broken-release`. A run with `works` clears it. The days count from `redSince`, not by runs.
- After 30 days with `broken-release`, `hidden` is `true`. The site leaves it out of every list and of search, and its page says why. The app leaves it out of browse unless it is installed.
- After 90 days, the extension moves to `removed.json` with the reason `unmaintained`. The crawler leaves its removed version and every older one out of the catalogue.
- A new release (a version newer than the removed or broken one) brings it back: the crawler lists it, the compatibility check checks it, and a `works` run clears `redSince` and deletes the `removed.json` entry.

Author issues:

- On the first red run (`broken-release`), the compatibility check opens one issue in the extension's repo. The title is `[ultimate-extensions] <id> <version> does not type-check against Ultimate <ref>`. The body has the error output, the state, a link to the migration note for the new level and a link to the extension's page.
- It never opens a second issue for the same extension while one is open: it keeps the issue number in `compat.json`, and before it opens one it searches the repo's open issues for the title prefix `[ultimate-extensions] <id> `.
- On the first green run (`works`), it comments "Fixed: <id> <version> type-checks against Ultimate <tag>." and closes the issue.
- Issues need the repo secret `ISSUES_TOKEN` (a token that can open issues in public repos). Without it, the compatibility check logs the issue it would open and changes nothing on GitHub.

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

`folder` (optional) is the folder name in the archive when it differs from `id`. `inferred` (optional, `true`) means the repo has no `ultimate.json`, so the permissions are detected.

`attested` is `true` when GitHub has an artifact attestation for the asset's sha256 in the extension's repo (the release workflow made it). It is `false` when there is none. Old entries may lack it.

`fork` (optional, on a version and on the extension) is the `owner/repo` of the fork from `ultimate.json`. The extension is "not checked": the crawler checks the archive, the license and the block list, but it does not type-check the code against any Ultimate. For such a version `checkedAgainst` is `null` (in `report.json` too), and the compatibility check skips it. The crawler rejects the release when the fork does not exist, is private, is not a fork of `HazAT/ultimate`, or belongs to another GitHub account than the extension repo. It checks this on every run. There is no fallback to the upstream check. An inferred manifest has no `fork`.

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

### `compat.json` (written by the compatibility check)

```json
{
  "generatedAt": "2026-12-17T03:30:00Z",
  "release": { "tag": "v2026.12.1", "level": 2 },
  "extensions": {
    "pull-requests": {
      "version": "1.0.1",
      "tag": "pull-requests/v1.0.1",
      "sha256": "<64 hex>",
      "state": "works",
      "release": { "ok": true },
      "checkedAt": "2026-12-17T03:30:00Z",
      "redSince": null,
      "hidden": false,
      "issue": null
    }
  }
}
```

- `release.level` comes from `registry/compat.json`.
- `release.output` holds the last 20 lines of the type-check output when `ok` is `false`.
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
