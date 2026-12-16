# Ultimate Extensions

A community catalogue of extensions for [Ultimate](https://github.com/HazAT/ultimate). It is not official: the site says "Community catalogue" until upstream agrees.

Parts (phase 1, the MVP):

- `registry/`: the catalogue builder. Authors list an extension with the GitHub topic `ultimate-extension` and a release tag; a crawler checks each release against Ultimate and writes the catalogue.
- `site/`: the public site (Astro and Pagefind on Cloudflare Pages, `ultimate-extensions.pages.dev`).
- `marketplace/`: the in-app Ultimate extension that browses, installs, updates, uninstalls and pins extensions.

GitHub home: the `ultimate-extensions` org. Plan and decisions: `docs/plan.md`.
