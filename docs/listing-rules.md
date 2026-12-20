# Listing rules

These rules say what may be listed in Ultimate Extensions, the community catalogue. They apply to people and to agents that publish for them.

**Listings are not reviewed.** No person reads the code before it is listed. A crawler checks each release, and the community reports problems after.

Each rule says who checks it:

- **Crawler:** the crawler checks it on each run. A release that fails is rejected. `report.json` gives the reason.
- **Author:** the crawler cannot check it. The author is responsible. A report can get the id, the repo or the owner blocked.

How to list: [Publish an extension](https://ultimate-extensions.pages.dev/publish/). The data contract: [docs/spec.md](https://github.com/ultimate-extensions/marketplace/blob/main/docs/spec.md).

## Checked by the crawler

1. **The repo is public and has the topic `ultimate-extension`.** Why: the crawler finds extensions only by the topic. Forks and archived repos are skipped. Broken: the crawler does not see the repo, so nothing is listed.
2. **The repo or `ultimate.json` has a license.** Why: without a license, others may not legally copy or install the code. Broken: rejected.
3. **Each version is a GitHub release for a tag `<id>/vX.Y.Z` (or `vX.Y.Z` at the repo root).** Why: a tag fixes the code that users install. Broken: drafts, prereleases and tags with no release are not listed. Never move or delete a published tag; publish a new version instead.
4. **The release has one asset `<id>-<version>.tar.gz` with one top-level folder `<id>/`.** It is under 20 MB, with no absolute paths, no `..` and no links out of the folder. Why: the app unpacks it on the user's computer. Broken: rejected.
5. **Exactly one folder `<id>` matches the tag, at `<id>/`, `extensions/<id>/` or `.ultimate/extensions/<id>/` at any depth.** It holds `README.md` and `server.ts` or `web.solid.tsx`. Why: the crawler must know which code the tag means. Broken: rejected.
6. **When `ultimate.json` exists, it is valid, and its `id` and `version` match the tag and the asset name.** Why: users and the app trust these fields. Broken: rejected.
7. **The `id` is not the name of a built-in Ultimate extension.** Why: the installed folder would collide with the built-in. Broken: rejected.
8. **The first repo that lists an `id` keeps it; a later repo lists as `<owner>-<id>`.** Then a user can install only one of the two. Why: the folder name must be unique on the user's computer. When `<owner>-<id>` is invalid or taken too, the release is rejected. Pick a name that nobody uses yet.
9. **The code type-checks against the latest Ultimate release.** Why: users must get extensions that load. Broken: rejected. The crawler never runs your code.
10. **An extension for a fork sets `"fork": "owner/repo"` in `ultimate.json`.** The fork must be a public GitHub fork of `HazAT/ultimate`, owned by the same GitHub account as the extension repo. Why: this stops anyone from using the field to skip the checks. Such a release skips rule 9 and is listed with the tag `Built for <fork> · not checked`. Broken: rejected.
11. **The repo, the owner and the id are not on the block list.** Why: blocks from reports must hold on each run. Broken: left out of the catalogue on the next run. See [`blocked.json`](https://ultimate-extensions.pages.dev/blocked.json).

## Kept by the author

12. **No malware.** Do not steal, destroy or hide data, mine coins, or open a back door. Why: an extension runs with the user's full rights. Broken: blocked at once, and we investigate after.
13. **Declare what the extension does in `permissions`.** List `network` for every network call, also telemetry and update checks. List `shell`, `files`, `models` and each `secrets:NAME` that the code uses. Without `ultimate.json`, the page shows permissions "Detected" from a scan, which can miss things. Why: users read the permissions before they install. Broken: a hidden network call or hidden telemetry is blocked as a policy breach.
14. **No secrets in the code.** Do not commit API keys, tokens, passwords, private keys or `.env` files. Why: a published secret is public, and others can use it. Broken: rotate the secret at once. A release that leaks secrets of other people is blocked.
15. **Use an honest name, description and screenshots.** The description says what the extension does. The screenshots show the real extension. Why: users choose from these. Broken: blocked as a policy breach.
16. **Do not impersonate.** Do not pose as another author, as Ultimate, as a built-in extension or as an official listing. Why: users trust names. Broken: blocked as a policy breach.
17. **Share only code that you may share.** Keep the license notices of code that you copy, and use a license that allows your use of it. Why: the catalogue must not spread code against its license. Broken: blocked for a license problem.
18. **Keep the extension maintained.** When a new Ultimate release breaks it, the compatibility check opens one issue in your repo. Why: broken extensions waste users' time. Broken: hidden after 30 days, removed after 90 days (see [`removed.json`](https://ultimate-extensions.pages.dev/removed.json)). A new working release brings it back.

## Reports and blocks

- Report malware, a license problem or a policy breach with the [takedown form](https://github.com/ultimate-extensions/marketplace/issues/new?template=takedown.yml). Report other problems with the [report form](https://github.com/ultimate-extensions/marketplace/issues/new?template=report.yml).
- An author can ask us to remove their own extension with the takedown form.
- A block can cover an id, a repo or an owner. Each block has a public reason: `malware`, `license`, `policy` or `request`.
- The Market in Ultimate warns users who installed a blocked extension. It does not delete it.
- The full policy: [Policy](https://ultimate-extensions.pages.dev/policy/).
