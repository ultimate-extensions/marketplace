# Extension marketplace, phase 0: name, domain, home

Conversation #212179, for @ultimate (#181196). Research only. Nothing was bought, built or created.
It follows the [marketplace plan](/.reports/2026-12-16-extension-marketplace-plan.md).

## Verdict

Name it **Ultimate Extensions**, at **ultimate-extensions.dev** ($10.18 per year), with the GitHub org **ultimate-extensions**.
The name describes the catalogue and does not claim to be the product. Until upstream agrees, the site says "Community catalogue".
If upstream agrees, the word "Community" goes away and no rename is necessary.

## Reference table

| Section | What it covers |
| --- | --- |
| [How upstream names itself](#how-upstream-names-itself) | README, website, npm, trademarks |
| [Candidate names](#candidate-names) | Five names, domains, prices, GitHub |
| [Trademark check](#trademark-check) | USPTO and EUIPO |
| [GitHub home](#github-home) | Org or personal account, with steps |
| [Project on this machine](#project-on-this-machine) | New project or this project |
| [Draft to upstream](#draft-message-to-upstream) | The message phase 1 sends |
| [Method and limits](#method-and-limits) | Which checks ran, and which did not |

## How upstream names itself

- The README title is "Ultimate". It says: "A personal project, shared as inspiration … not a library or a product with users to support". It also says: "I change things as I go … without migration paths or regard for anyone building on top."
- The website is a page on the maintainer's personal domain: `danielgriesser.com/ultimate/`. Upstream has no own domain.
- The npm package is `ultimate` (`cli/package.json`, author Daniel Griesser, MIT).
- The repository is `HazAT/ultimate`. There is no GitHub org.

What this means:

- A name that is only "Ultimate" plus a TLD (`ultimate.market`, `getultimate.dev`) reads like the product's own home. Upstream has no home, so the user's site would look like the official one. Avoid these names.
- A name that says what it is ("… Extensions") reads like a catalogue *for* Ultimate. This is the same pattern as "Open VSX" for VS Code, or "Pi packages" for Pi.
- The README "no regard for anyone building on top" line is the main risk for the upstream ask. It makes the `sdkLevel` request more important, not less.

## Candidate names

Availability: registry RDAP lookups on 2026-12-16 (404 means no registration). Prices: Cloudflare Registrar at-cost list (third-party mirror `cfdomainpricing.com`, updated 2025-10-08). Confirm the price at checkout.

| # | Name | Domain | Free? | 1st year / renewal | GitHub org | Why |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Ultimate Extensions** | `ultimate-extensions.dev` | Yes | $10.18 / $10.18 | `ultimate-extensions` free (org and user) | It says what it is. It matches the term the docs use ("extension"). It can become official with no rename. `.dev` fits a developer catalogue. |
| 2 | **Extend Ultimate** | `extendultimate.dev` | Yes | $10.18 / $10.18 | `extendultimate` and `extend-ultimate` free | A verb, so it reads as a community effort. One word in the URL, easy to say. It is weaker as an "official" name later. |
| 3 | **Ultimate Market** | `ultimate.market` | Yes | $32.20 / $32.20 | `ultimate-market` free | Short and brand-like. But it reads like the product's own store, and "market" implies paid items. |
| 4 | **UltimateKit** | `ultimatekit.dev` | Yes (`.com` is taken) | $10.18 / $10.18 | `ultimatekit` free | A short brand. It does not say "extensions", so new users must learn it. |
| 5 | **Ultimate Facets** | `ultimatefacets.dev` | Yes | $10.18 / $10.18 | `ultimatefacets` free | "Facet" is Ultimate's own word for an extension part. It is jargon to a new user. |

Defensive `.com` names (optional): `ultimate-extensions.com` and `extendultimate.com` are free, $10.44 per year each.

Taken or not usable: `ultimate.dev`, `ultimate.tools`, `ultimate.directory`, `ultimateextensions.com`, `ultimatemarket.com`, `ultimatekit.com`, `facets.dev`, `loadout.dev`. The GitHub user `ultimatehub` exists (since 2022), so the name "UltimateHub" was dropped.

## Recommendation

1. **ultimate-extensions.dev**, $10.18 the first year and $10.18 each renewal.
2. Backup: **extendultimate.dev**, $10.18 / $10.18.
3. Backup: **ultimate.market**, $32.20 / $32.20 (strong brand, but looks official).

The decision now does not need a purchase. Phase 1 starts on `ultimate-extensions.pages.dev`. The domain can be bought later, when he says yes.

## Trademark check

- **USPTO** (tmsearch.uspto.gov, wordmark search, 2026-12-16): "ultimate extensions", "extend ultimate", "ultimatekit", "ultimate hub", "ultimate market", "ultimate addons", "ultimate plugins" returned no results.
- The single word **ULTIMATE** has old class 9 marks. Most are cancelled. One is live (reg. 1725123, A.C.T. Lighting, for equipment stands). None is for developer tools or software extensions. A descriptive two-word name is not an obvious conflict.
- **EUIPO**: not checked. TMview blocks automated searches ("Request Rejected"), and the page did not load in the browser tool. He can check in one minute: [TMview](https://www.tmdn.org/tmview/), type "ultimate extensions", choose office EM.
- This is a quick check, not legal advice.

## GitHub home

**Recommended: a new free org, `ultimate-extensions`.**

- The org holds the shared parts: `registry` (the catalogue data, crawler and checks) and `site` (the website). The CLI goes there too, later.
- His own repo `marospekarik/ultimate-extensions` stays where it is. It is one author's set of extensions, and it gets listed like any other author.
- An org can be transferred to upstream, or upstream can become an owner. URLs redirect after a transfer. A personal account can't be handed over without moving each repo.
- More maintainers can join an org without access to his personal repos.

Alternative: repos under `marospekarik`. It is quicker, but "official later" then means moving every repo, and the URLs look personal.

Steps he does himself (about 2 minutes, free):

1. Open <https://github.com/account/organizations/new?plan=free>.
2. Organization name: `ultimate-extensions`.
3. Contact email: his own email.
4. "This organization belongs to": **My personal account**.
5. Accept the terms and click **Next**, then **Complete setup** (skip adding members).
6. In org **Settings → Authentication security**, turn on **Require two-factor authentication**.

After that, the phase 1 coordinator creates the repos with `gh repo create ultimate-extensions/<name>`.

## Project on this machine

**Recommended: a new Ultimate project, `~/Projects/ultimate-marketplace`.**

- The marketplace is its own product: its own repo, site, CI, releases and lifecycle. It is not a change to Ultimate.
- This repository is a fork of upstream. Commits here go into a PR stream to HazAT. Marketplace code must not mix into it.
- A project of its own gets its own @ultimate, its memories and a hub brain page, like the other projects.
- The in-app `marketplace` browser extension does **not** go into this project. It goes into his extensions repo (`~/.ultimate/extensions`, `marospekarik/ultimate-extensions`), as planned.

Who does each step:

| Step | Who |
| --- | --- |
| Create the GitHub org | The user (steps above) |
| `git init` in `~/Projects/ultimate-marketplace`, first commit with `README.md` and `AGENTS.md`, push to `ultimate-extensions/marketplace` | The phase 1 coordinator |
| Register it as an Ultimate project (unit and tailnet URL) | @ultimate |
| `project-overview` memory in the new project | The new project's @ultimate, on its first run |
| Hub brain page `projects/ultimate-marketplace.md` | The hub, after a message from @ultimate: `brain: new project ultimate-marketplace …, source ultimate#212179` |
| Copy the plan's key parts into the new repo `docs/` | The phase 1 coordinator |

## Draft message to upstream

Sent in phase 1, with the MVP working. Not sent now. It goes as a GitHub issue or discussion on `HazAT/ultimate`, with no @handles.

> **A community extension catalogue for Ultimate: two questions**
>
> Hi Daniel,
>
> I built a catalogue for Ultimate extensions: [ultimate-extensions.dev](https://ultimate-extensions.dev). Authors add the topic `ultimate-extension` to a repo and push a version tag. A crawler then checks the extension against the latest Ultimate release and lists it. Ultimate users can browse and install extensions from inside the app. About 25 extensions are listed now.
>
> It is labelled "community" today. I have two questions:
>
> 1. **May we call it the official extension catalogue for Ultimate?** You keep full control: we can add you as an owner of the GitHub org, or transfer it to you. If you prefer to keep it unofficial, that's fine too.
> 2. **Would you add an `sdkLevel` constant?** One integer, for example in `shared/extension-api.ts`, that goes up by one when a change breaks outside extensions. Extensions then declare `"sdk": ">=3"`, and the catalogue offers each user only the versions that work with their Ultimate. Without it, we keep our own table of releases, which lags behind. I can send the PR, with one line in AGENTS.md about when to raise it.
>
> I know Ultimate changes fast and makes no promises to people who build on top. This is meant to make that cheaper for authors, not to slow you down.
>
> Thanks,
> Maros

## Method and limits

- The Cloudflare MCP has registrar endpoints (`/registrar/domain-check`), but the connected token gets **HTTP 403**. Availability therefore comes from registry RDAP (Google Registry for `.dev`/`.app`, Verisign for `.com`, rdap.org for others), and prices from the Cloudflare at-cost list. A domain check is authoritative only at checkout.
- `ultimate.market` returned 404 on rdap.org. The `.market` registry has no direct RDAP answer, so confirm it at checkout.
- `.dev` domains need HTTPS (HSTS preload). Cloudflare Pages gives HTTPS, so this is no problem.
- GitHub: `gh api orgs/<name>` and `gh api users/<name>`, both 404 for every recommended name.
