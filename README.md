# Ultimate Extensions

A community catalogue of extensions for [Ultimate](https://github.com/HazAT/ultimate). It is not official: the site says "Community catalogue" until upstream agrees. Listings are not reviewed.

Site: https://ultimate-extensions.pages.dev

- [Publish an extension](https://ultimate-extensions.pages.dev/publish/): the steps.
- [Listing rules](docs/listing-rules.md): what may be listed (also on the site at [/rules/](https://ultimate-extensions.pages.dev/rules/)).
- [CONTRIBUTING.md](CONTRIBUTING.md): how to list, and how to report an extension.
- [AGENTS.md](AGENTS.md) and [/llms.txt](https://ultimate-extensions.pages.dev/llms.txt): for agents.

Parts (phase 1, the MVP):

- `registry/`: the catalogue builder. Authors list an extension with the GitHub topic `ultimate-extension` and a release tag; a crawler checks each release against Ultimate and writes the catalogue.
- `site/`: the public site (Astro and Pagefind on Cloudflare Pages, `ultimate-extensions.pages.dev`).
- The in-app `marketplace` extension (browse, install, update, uninstall, pin) lives in [marospekarik/ultimate-extensions](https://github.com/marospekarik/ultimate-extensions/tree/main/marketplace), not here.

The data contract between these parts is `docs/spec.md`. The `Crawl` workflow runs every 30 minutes: it writes the catalogue to the `catalogue` branch, builds the site and deploys it to Cloudflare Pages when the repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exist.

GitHub home: [ultimate-extensions/marketplace](https://github.com/ultimate-extensions/marketplace). Plan and decisions: `docs/plan.md`.
