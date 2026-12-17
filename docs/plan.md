# A marketplace for Ultimate extensions: assessment and plan

Conversation #211832, for @ultimate (#181196). Assessment only. Nothing was built, bought or created.

## Verdict

The plan is doable and cheap to run. The hard part is not the website. The hard part is compatibility: Ultimate's extension API changes many times per month and has no version number. Copy BB's model (no PR, a crawler, two frozen catalogue documents, install counts from the app). Add a weekly compatibility check against the latest Ultimate release, which none of the examples has. Start it as a community marketplace, and ask upstream for "official" status with a working MVP in hand.

## Reference table

| Section | What it covers |
| --- | --- |
| [The examples](#the-examples-compared) | Seven marketplaces compared |
| [What "As BB" can mean](#what-as-bb-can-mean) | The open question about the user's words |
| [What Ultimate is today](#what-ultimate-is-today) | Facts from the code, with counts |
| [The plan](#the-plan) | Eight parts, from governance to phases |
| [Costs](#running-costs) | Prices that need the user's yes |
| [Risks](#risks) | Upstream consent, upkeep, security |

## The examples compared

| Marketplace | How to submit | Versions and compatibility | Stats | Abandoned, security, takedowns | Who pays |
| --- | --- | --- | --- | --- | --- |
| [BB marketplace](https://getbb.app/marketplace) ([repo](https://github.com/get-bb/marketplace)) | No PR. The author adds the `bb-plugin` GitHub topic or npm keyword and pushes a `v1.2.3` tag. A crawler lists it within about 30 min. `bb plugin publish --check` runs the same checks locally. An agent skill does it for you. | Semver tags. The listing installs `>=<first release>`, so the user gets each new release that their BB version supports. Requirements ("BB 0.43.1+") are free text. Two catalogue documents: a frozen v1 and a richer v2, so old BB versions keep working. | `plugin_installed` events in PostHog. A daily job writes `stats.json` (all-time and 14-day distinct installs). Trending score = recent installs / (age+2)^1.5. | "Listings are not reviewed by BB." Report by an issue template. `blocked.json` takes repo IDs, owners or npm names. Forks, archived repos and deprecated npm versions are skipped. Reserved IDs for official plugins. | BB team: Cloudflare R2 for documents and images, GitHub Actions, PostHog. |
| [Obsidian Community](https://community.obsidian.md/) ([obsidian-releases](https://github.com/obsidianmd/obsidian-releases)) | Was a PR to `community-plugins.json` with a bot and a human review. Since May 2026, a developer dashboard with GitHub sign-in. An automated review returns in minutes ([blog](https://obsidian.md/blog/future-of-plugins/)). | `manifest.json` has `minAppVersion`. `versions.json` maps plugin versions to the app versions they need, so an old app gets the newest plugin that still fits. Files come from GitHub releases. | Downloads counted by Obsidian, published in `community-plugin-stats.json`. Each page shows downloads, release count, last update. | Every version is scanned (malware, policy, known vulnerabilities). A failed version leaves search within 24 h. A "Scorecard" with Health and Review per plugin. Unmaintained plugins that stop working are removed. Disclosures (network, files, clipboard) and verified authors are coming. Removed lists are kept in Git. | Obsidian (a company with paid products). |
| [Pi packages](https://pi.dev/packages) ([docs](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/packages.md)) | Publish to npm with the `pi-package` keyword. The catalogue picks it up. No review. | npm semver. Host packages are `peerDependencies: "*"`. `pi install npm:x@1.2.3` pins. | npm downloads per month. | A "report" link opens an issue on the Pi repo. Pi tells users to review source. Project packages load only after project trust. | Earendil; npm hosts the files for free. |
| [Raycast Store](https://www.raycast.com/store) ([raycast/extensions](https://github.com/raycast/extensions)) | `npm run publish` opens a PR into one monorepo. Raycast staff review each PR, also updates. | One shared `@raycast/api` package. Raycast migrates extensions in the monorepo itself (`migrations/`). | Install counts from the Raycast backend. | Staff review every change. Raycast can fix or remove any extension, because it owns the monorepo. | Raycast (funded company). The review load is high. |
| [Zed extensions](https://github.com/zed-industries/extensions) | A PR adds a Git submodule and an `extensions.toml` line. Every submission is reviewed; "not all make the cut". | `extension.toml` with `schema_version`. The `zed_extension_api` crate has a published table of which Zed versions it fits. WebAssembly sandbox for code. | Download counts in Zed's API. | Review, plus the Wasm sandbox. | Zed Industries. |
| [Open VSX](https://open-vsx.org/) ([wiki](https://github.com/eclipse/openvsx/wiki/Publishing-Extensions)) | `ovsx publish` with a token, after a Publisher Agreement. | `engines.vscode` range in `package.json`. | Download counts by the registry. | Scans for secrets, a hash blocklist and namespace look-alikes. Verified namespaces. | Eclipse Foundation (members and sponsors). |
| [VS Code Marketplace](https://marketplace.visualstudio.com/vscode) ([security](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)) | `vsce publish` to a publisher account. | `engines.vscode`. | Installs, ratings. | Malware scan of each version, sandbox runs, verified publishers by domain, a block list that uninstalls bad extensions, signed packages, a "trust this publisher" dialog. | Microsoft. |
| [Homebrew](https://docs.brew.sh/Acceptable-Formulae) taps | A PR to `homebrew/core`, or your own tap repo with no review. | Formula pins a version and a sha256. | Opt-out analytics, published as 30/90/365-day install counts. | `deprecate!` and `disable!` with dates, then removal. | Donations and sponsors. |

What the examples teach:

- Review by people does not scale. Obsidian moved to automated review in 2026 after a queue of 2,300 submissions. BB never reviewed.
- Every marketplace that survived long pins compatibility in the manifest (`minAppVersion`, `engines`, `schema_version`). Only Raycast fixes extensions itself, and it pays staff to do it.
- Hash pinning is cheap and real. Homebrew pins a sha256. Obsidian installs only from a tagged release.
- Stats come from the app (BB, Obsidian, Raycast) or from the file host (Pi uses npm). Counting in the app needs a ping, so it needs a privacy statement.
- BB froze its v1 document and added v2 beside it. That is how a catalogue survives its own breaking changes.

## What "As BB" can mean

BB is the agent tool the user used before Ultimate (memory `user-instructions`). The BB marketplace is BB's own, run by the BB team, and labelled "BB Official" for bundled plugins. Three readings are possible:

1. **"Like BB did":** copy BB's model for Ultimate. This fits the examples he gave.
2. **"In BB's role":** he acts as the maker who runs the official marketplace for Ultimate, as the BB team does for BB. That needs upstream's consent (below).
3. **Something else**, for example "as a BB user who misses this".

The links don't settle it. It goes on the card as a question.

## What Ultimate is today

Facts from the repository at `7cfe01456`, with commands run on 2026-12-16.

- **Extension model.** An extension is a folder: `server.ts` (a Pi Durable extension), `web.solid.tsx` (Solid UI), and optional `api.ts`, `refs.ts`, `ui.solid.tsx` contracts. It must have a `README.md`. Three places load extensions: built-in, `~/.ultimate/extensions/` (user) and `<project>/.ultimate/extensions/` (project, wins). Adding the folder turns it on ([places](/docs/extensions/places.md)).
- **No package manifest.** An extension has no `package.json`, no version, no id beyond its folder name and no declared Ultimate version. It imports `@/sdk/solid` and packages from the clone, so it can't carry its own dependencies.
- **Install today** is `git clone` plus a copy or symlink into `~/.ultimate/extensions`. There is no install command.
- **Trust.** Extensions run as the user with full rights. Only a project's `.ultimate/` waits for a trust decision (`~/.ultimate/trust.json`). User extensions have no trust step. There is no signing.
- **A checker exists.** `node <clone>/scripts/check-extension.ts <folder>` type-checks an outside extension against a clone and writes nothing. That is the base for registry CI.
- **Versions.** `package.json` says `2026.12.1`. Upstream tagged its first two releases on 2026-12-12 (`v2026.12.0`) and 2026-12-15 (`v2026.12.1`). There is no SDK or API level.
- **Change rate.** Since 2026-10-16, upstream has 3,909 commits; 648 of them touch `web/src/sdk`, `shared/extension-api.ts`, `shared/protocol.ts`, `extensions/*/api.ts` or `docs/extensions`. One author made 3,518 of the 3,909. In those two months I count at least ten breaking changes to what an outside extension uses:
  - `useAction` now takes an args accessor (`8a812e0e0`).
  - `panelBadges` and `titlebar.project` were dropped (`8a812e0e0`).
  - React facets (`web.tsx`) now load as an error card.
  - Board was renamed to Inbox (`96059add1`).
  - Side chat was replaced by Threads (`f9e335ee6`).
  - Questions were folded into messages and board (`4095e3b3c`).
  - Configuration panels were replaced by one Settings page (`6baf783f0`).
  - The info, tasks, activity, debug, phase and health extensions were removed (`a4574f48d`); docs examples pointed at some of them.
  - ACP and Antigravity were removed (`0c6c0488e`).
  - `lib/timers` was renamed to `lib/timers.shared.ts`.
- **Felt downstream.** The user's own `ultimate-extensions` repo needed follow-up commits for these changes (for example `c58b84f` "Follow upstream's lib/timers.shared.ts rename" and `4eb7d0a` "refs import the browser-safe actionRef").
- **Upstream.** [HazAT/ultimate](https://github.com/HazAT/ultimate) is MIT, 680 stars and 208 forks. We can only pull. "Official" needs the maintainer's consent.
- **A first catalogue.** [marospekarik/ultimate-extensions](https://github.com/marospekarik/ultimate-extensions) is public, has 182 commits, a README grid with screenshots, and about 25 extensions. `pull-requests` and `pr-fit` show the browse-and-act UI pattern.

## The plan

### 1. Name, domain and governance

- **Start as a community marketplace.** Call it "Ultimate Extensions", or a name of his own, and say "community" on every page until upstream agrees. Upstream sees a working MVP first, then gets one question: may we call it official, and will you expose an SDK level (see part 3)?
- **Domain.** `ultimate.dev` is taken (it has Cloudflare name servers). Free candidates I checked by DNS: `getultimate.dev`, `ultimatehub.dev`, `ultimate-extensions.dev`, `ultimateagent.dev`. A registrar check is the real test.
- **Who reviews.** Automated checks list a plugin. People review only for the "Verified" badge (part 6).
- **Takedown policy.** One page: report by an issue template, a block list in the registry repo, a 48-hour answer target, an immediate block for malware, and a public `removed.json` with reasons, as Obsidian keeps one.

### 2. The registry

A GitHub repo, for example `ultimate-extensions/registry`. Follow BB: listing data comes from the extension's own release, never from a PR.

- **Manifest in the extension.** A new `ultimate.json` next to `README.md` (the folder has no `package.json` today):

  ```json
  {
    "id": "pull-requests",
    "name": "Pull requests",
    "description": "Review and merge GitHub PRs without leaving Ultimate.",
    "version": "1.4.0",
    "sdk": ">=3 <5",
    "category": "code-and-reviews",
    "requires": ["gh"],
    "permissions": ["network", "shell", "secrets:GITHUB_TOKEN"],
    "screenshots": ["screenshot.webp"]
  }
  ```

- **Opt in.** Add the topic `ultimate-extension` and push a tag `v1.4.0`, or `pull-requests/v1.4.0` in a repo with many extensions (the user's repo is one). That keeps the user's current repo usable as is.
- **The crawler** (GitHub Actions, every 30 min) reads each tagged release, checks it, and writes a `report.json` verdict per source, like BB's.
- **CI per release:** clone Ultimate at the newest release tag and at main, run `check-extension.ts` on the extension, run its own `test/` if it has one, check that it imports only `@/sdk/*`, `@/components/*` and the clone's packages (the `pnpm deps` idea), scan for secrets, and check the manifest and screenshots.
- **Outputs:** `catalogue/v1.json` (frozen fields), `stats.json`, `compat.json`, `report.json`, all on Cloudflare R2 or Pages.

### 3. Compatibility over time (the survival core)

This is the part none of the examples solves for an API that changes this fast.

- **An SDK level.** Core exports one integer, `sdkLevel`, for example in `shared/extension-api.ts`, and shows it in system info. It goes up by one on each change that breaks outside extensions. It is not the CalVer release number, because one release can hold zero or five breaks.
  - With upstream: a one-line constant plus a rule in AGENTS.md ("a breaking SDK change bumps `sdkLevel` and adds a line to `docs/extensions/changes.md`").
  - Without upstream: the registry keeps a table from Ultimate release tags to levels, written by us when we see a break. That works but lags. This is the main reason to ask upstream.
- **Ranges.** Each release declares `"sdk": ">=3 <5"`. The in-app browser shows only fitting releases and installs the newest that fits, like Obsidian's `versions.json`.
- **Weekly CI.** Every listed extension is checked against the newest release tag, once a week and on each new Ultimate release. It does not check main (decision of 2026-12-17: monitoring stays small and cheap). Results go to `compat.json` with two states: works and broken on latest release.
- **Badges.** The site and the app show "Works with 2026.12" or "Broken on latest". The author gets a GitHub issue, opened automatically on the first red run.
- **Deprecation window.** An extension broken on the latest release for 30 days is hidden from search. After 90 days it moves to `removed.json` as "unmaintained". A new release brings it back.
- **The frozen catalogue.** Keep `catalogue/v1.json` frozen and add `v2.json` beside it, as BB does. Old Ultimate builds keep reading v1.
- **Migration notes.** A `changes.md` per SDK level, with a before and after for each break. An agent can then run "fix my extension for level 5". This turns Ultimate's fast change rate into a chore an agent does, not a reason to leave.

### 4. Install

- **In-app browser.** A user extension `marketplace` in the user's repo first: a surface with search, categories and a page per extension. It reuses the card style of `pull-requests`.
- **What install does.** A server action downloads the release tarball, checks its sha256 against the catalogue, unpacks it to `~/.ultimate/extensions/<id>/`, and writes `~/.ultimate/extensions.lock.json` (id, version, sha256, source). Adding the folder turns it on, so no core change is needed.
- **Update.** Show updates for releases that fit the running `sdkLevel`, with a changelog. Never update on its own.
- **Uninstall.** Remove the folder and the lock line.
- **Pin.** A pinned id is skipped by updates.
- **Project installs.** Write into `<project>/.ultimate/extensions/`, which the project's trust decision already guards.
- **CLI.** `node <clone>/scripts/ext.ts install pull-requests` in the same extension folder, or later an `ultimate ext` command in the `cli/` package (that needs upstream).
- **Conflicts.** Folder names collide with built-ins today: a user folder replaces the built-in. The installer refuses an id that is a built-in name.

### 5. Stats

- **Recommended:** an opt-in install ping from the in-app browser. It sends id, version and a random per-install id, never project or user data. It goes to a Cloudflare Worker that counts in D1 or Analytics Engine. The site shows all-time and 30-day installs, like BB and Obsidian.
- **Without a ping:** GitHub release download counts (the tarball's `download_count`) are public and free, but count CI and bots too. Show them as "downloads" until the ping has data.
- **Both:** downloads from GitHub at once, installs from the ping when there are enough. A privacy page says exactly what is sent.

### 6. Security

- **Say it plainly:** "Extensions run with your full rights. Listed is not reviewed." Use BB's line until there is review.
- **Hash pinning:** the catalogue holds each release's sha256. The installer refuses a mismatch. This blocks a changed tarball, not a bad author.
- **Permission manifest:** `permissions` in `ultimate.json` (network, shell, files outside the project, secrets by name, model calls). Ultimate doesn't enforce it. CI checks it against the code with a few rules (`fetch`, `exec`, `readSecret`, `node:fs`) and flags a gap. The page shows it before install, like Obsidian's coming disclosures.
- **Verified badge:** a person reviewed this release, and the author has two-factor sign-in on GitHub and a listing in good standing for 3 months. Verification is per release; a new release keeps the badge only after a review.
- **Signing:** later. GitHub artifact attestations are free and prove that a release came from a workflow in the named repo. Start with hash pinning.
- **Block list:** `blocked.json`. The in-app browser warns when an installed extension is blocked. It doesn't delete it.
- **Install confirm:** the first install from a new author shows a "trust this author" step, like VS Code.

### 7. The website

- **Stack:** Astro, built from `catalogue/v2.json`, `stats.json` and `compat.json` at each crawl, and deployed to Cloudflare Pages. Pagefind gives static search. Both are free and need no server.
- **Pages to match Obsidian:** a home page with Popular, New and Updated rows; a category page; a page per extension (screenshots, README, version, "Works with", installs, permissions, author, report link); an author page; a publish guide; a takedown and privacy page.
- **Quality bar:** use Ultimate's Keel look, dark and light themes, a phone layout first, and Open Graph cards per extension. The `designer` agent and the `ux-reviewer` judge it against community.obsidian.md screenshots.
- **Install from the web:** a button that copies an install line, and one that opens the in-app page when a local Ultimate runs.

### 8. Phases

| Phase | What ships | Branches | Time |
| --- | --- | --- | --- |
| 0. Decide | Name, domain (with his yes), community or official, the upstream question sent | 0 | days |
| 1. MVP | Registry repo with `ultimate.json`, crawler, `check-extension` CI, catalogue v1, the user's ~25 extensions listed. A static site with search, categories and pages. The in-app `marketplace` extension with install, uninstall, update, pin and hash check. GitHub download counts. | 4–5 | 2–3 weeks |
| 2. Survival | Weekly compat CI against the latest release, badges, issues to authors, the deprecation window, `changes.md` migration notes, the `sdkLevel` table (ours, or upstream's constant) | 3 | 2 weeks |
| 3. Trust and stats | Opt-in install ping on a Worker, permission manifest checks, the block list in the app, the Verified badge process, artifact attestations | 3 | 2–3 weeks |
| 4. Growth | Author pages, a "publish" skill so an agent lists an extension, collections, RSS, the `ultimate ext` CLI in upstream if it agrees | 2–3 | ongoing |

## Running costs

Everything that needs his explicit yes:

| Item | Price | Needed in |
| --- | --- | --- |
| A `.dev` domain at Cloudflare Registrar (at cost) | about $12–15 per year | Phase 1 |
| Cloudflare Pages, R2 (10 GB), Workers (100k requests a day), D1 | $0 on the free tiers | Phases 1–3 |
| GitHub Actions on a public repo | $0 | All |
| Workers Paid, only if the ping passes the free tier | $5 per month | Not before many users |

Expected total: about $1–2 per month, the domain only.

## Risks

- **Upstream consent.** Without the maintainer, the marketplace is community, `sdkLevel` lags behind, and the CLI can't go into `cli/`. With one author making 90% of commits, one conversation decides it. What the user sees: a "community" label, and badges a day late.
- **Change rate.** At least ten breaks in two months. Without migration notes and compat CI, most listings will rot within a quarter. What the user sees: red badges, and authors who leave.
- **Maintenance load.** The crawler and the compat CI run by themselves. The load that stays is takedown reports and Verified reviews. A scheduled `@checker` can watch the crawl report and wake @ultimate only on failures.
- **Security.** Full-rights code from strangers. A bad listing harms users and the name. Hash pinning, the "not reviewed" line, the block list and a fast takedown are the floor.
- **Small audience.** Ultimate has 680 stars. The marketplace must be worth it with 30 extensions, not 3,000. Phase 1 stays small for that reason.
