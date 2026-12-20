---
name: publish-extension
description: Publish one of your Ultimate extensions to the community catalogue (ultimate-extensions.pages.dev). Finds the extension, writes ultimate.json, checks it against the latest Ultimate release, adds the GitHub topic and pushes a release tag, only after you say yes. Use when the user says "publish my <name> extension", "list this extension" or "share this extension".
---

# Publish an extension

The catalogue lists an extension from a public GitHub repo with the topic `ultimate-extension` and a release tag. The full contract is at https://ultimate-extensions.pages.dev/publish/. This skill does the steps for the author.

Every listing must follow the listing rules: https://ultimate-extensions.pages.dev/rules.md. Fetch them at the start, read them, and follow them. Step 8b checks them before you ask the author to push.

## Rules

- Never push, tag, add a topic, make a release or change a license without the author's explicit yes in this conversation. Ask once for the whole plan (step 9). A yes to an earlier question is not a yes to push.
- Never commit secrets, `.env` files or files outside the extension folder. The only other files you may add are `.github/workflows/release.yml` and a `LICENSE` file.
- Never force-push. Never move or delete an existing tag.
- Never make a private repo public. Stop and tell the author instead.
- Never open issues, pull requests or comments in other people's repos.
- Use `gh` for GitHub. When `gh auth status` fails, stop and ask the author to run `gh auth login`.

## Steps

### 1. Find the extension

- Candidates: the folders under `~/.ultimate/extensions/`, `<project>/.ultimate/extensions/` and a repo's `extensions/`. A folder counts when it has `server.ts` or `web.solid.tsx` at its top.
- When the author named one, use it. Otherwise list the candidates and ask which one.
- The folder name is the id. It must match `^[a-z][a-z0-9-]{1,39}$`. When it does not, stop and say why.

### 2. Find the repo

- Run `git -C <folder> rev-parse --show-toplevel` and `git -C <folder> remote get-url origin`.
- No git repo: stop. Tell the author to put the folder in a public GitHub repo first (a new repo, or their dotfiles repo).
- Run `gh repo view <owner/name> --json visibility,licenseInfo,repositoryTopics,defaultBranchRef`. A private repo: stop. Do not make it public.
- The crawler finds the folder from the tag when it is at `<id>/`, `extensions/<id>/` or any `.ultimate/extensions/<id>/` (for example `home/.ultimate/extensions/<id>/` in a dotfiles repo). Exactly one folder with that name may match. When the folder is somewhere else, or two match, stop and explain.

### 3. Check the license

- A repo or extension with no license is not listed: others may not copy the code.
- When `licenseInfo` is empty and the folder has no `license` in `ultimate.json`, ask the author which license to add (MIT and Apache-2.0 are common). Never pick one yourself.
- A repo license covers the whole repo, also a dotfiles repo. Say so. An author who wants a license only for the extension can set `"license"` in `ultimate.json` instead.

### Extension for a fork

- When the extension needs your own public fork of `HazAT/ultimate`, set `"fork": "<owner>/<repo>"` in `ultimate.json`.
- The fork must belong to the same GitHub account as the extension repo, and it must be public.
- The release is then listed "not checked": the crawler does not type-check the code against Ultimate.

### 4. Write or update `ultimate.json`

Put it in the extension folder. Fill it like this, then show it and ask the author to confirm or change it:

- `id`: the folder name.
- `name`: the README's `# heading`, else the id in title case. 1–40 characters.
- `description`: the README's first sentence. 10–140 characters.
- `version`: the next version. Read the existing tags with `git tag -l '<id>/v*'`. A first release is `0.1.0` unless the author asks for another.
- `sdk`: `>=N`, where N is the extension API level of the latest Ultimate release: the highest `level` in `compat.levels` of https://ultimate-extensions.pages.dev/catalogue/v1.json whose `from` is at or before that release. Use `*` only when the author asks.
- `category`: ask the author. Show the choices: `agents`, `code-and-reviews`, `docs-and-notes`, `integrations`, `phone`, `usage-and-costs`, `appearance`, `workflow`.
- `permissions`: scan the code and propose a list. `fetch(` or WebSocket → `network`; `child_process`, `spawn`, `execFile` → `shell`; `node:fs` → `files`; model calls → `models`; `readSecret(…, 'NAME')` → `secrets:NAME`. Ask the author to confirm.
- `requires`: programs the code runs (`gh`, `docker`, `tar`). Ask when unsure.
- `screenshots`: image files in the folder, at most 6. Offer to take one with the screenshot tool when there is none.

The folder also needs `README.md` whose first line says what the extension does. Offer to write one when it is missing.

### 5. Check it against the latest Ultimate release

- Find the Ultimate clone: the folder that holds `scripts/check-extension.ts` (often `~/Projects/ultimate` or the folder Ultimate runs from).
- Find the latest release: `git ls-remote --tags --refs https://github.com/HazAT/ultimate 'v*' | sed 's|.*refs/tags/||' | sort -V | tail -1`.
- Compare it with the clone's `package.json` version. When the clone is newer (for example it runs `main`), warn that the catalogue checks against the release, and that an API that exists only on `main` fails there.
- Run `node <clone>/scripts/check-extension.ts <folder>` from any folder. Exit 0 is a pass. When it fails, show the last lines, fix only what the author agrees to, and run it again.

### 6. Scan for secrets

- Search the folder: `rg -n --hidden -e 'ghp_[A-Za-z0-9]{20,}' -e 'github_pat_' -e 'sk-[A-Za-z0-9-]{20,}' -e 'AKIA[0-9A-Z]{16}' -e '-----BEGIN [A-Z ]*PRIVATE KEY' -e 'xox[baprs]-' <folder>` and list any `.env*` files.
- On a hit, stop. Show the file and line, and ask the author to remove the secret and rotate it.

### 7. Choose how the release is built

- **The workflow** (recommended): copy https://raw.githubusercontent.com/ultimate-extensions/marketplace/main/registry/templates/release.yml to `.github/workflows/release.yml` in the repo. A tag push builds the archive, attests it and makes the release. The page then shows "attested".
- **Local**, for an author who does not want a workflow in the repo (for example a dotfiles repo): build `<id>-<version>.tar.gz` with one top-level folder `<id>/`, then `gh release create <tag> <file>`. The page shows it as not attested.

### 8. Make the commit (do not push yet)

- Stage only the extension folder (with its `ultimate.json`), and the workflow or `LICENSE` when you added them: `git add <folder> [.github/workflows/release.yml] [LICENSE]`.
- For `LICENSE`, use the standard text of the license the author picked, with their name and the year.
- Show `git diff --cached --stat` and commit with a short message, for example `<id>: publish 0.1.0`.

### 8b. Check the listing rules

- Go through each numbered rule in https://ultimate-extensions.pages.dev/rules.md for this extension and this release.
- For rules 1–11, use what the steps above found. For rules 12–18, read the code: look for network calls that `permissions` does not list (also telemetry and update checks), hidden data sent to other hosts, secrets, a name or description that does not match the code, impersonation of another author or of a built-in, and copied code without its license notice.
- When a rule fails, stop. Quote the rule word for word, show the file and line, and say what to change. Fix it only with the author's yes, then check again.
- When a rule needs the author's judgement (for example, "Share only code that you may share"), quote it and ask.
- Go on to step 9 only when every rule passes.

### 9. Show the plan and ask for a yes

Show one list and ask one yes or no question:

- that the listing rules pass (name any rule the author must still judge),

- the repo and the commit you push,
- the license you add, when you add one,
- the topic `ultimate-extension` you add, when it is missing,
- the tag `<id>/v<version>` (or `v<version>` for an extension at the repo root that has `ultimate.json`),
- how the release is built (workflow or local).

Do nothing more without a clear yes.

### 10. Publish

After the yes:

1. `git push origin HEAD` (no force).
2. `gh repo edit <owner/name> --add-topic ultimate-extension` when the topic is missing.
3. `git tag <id>/v<version> && git push origin <id>/v<version>`.
4. With the local build: `gh release create <tag> <id>-<version>.tar.gz --title <tag> --notes "<name> <version>"`. With the workflow: find the run with `gh run list --workflow release.yml --limit 1`, wait with `gh run watch <run id> --exit-status`, and check that the release has the asset (`gh release view <tag>`).

### 11. Check the listing

- The crawler runs every 30 minutes. Then read https://ultimate-extensions.pages.dev/report.json and find the tag.
- `listed`: give the page link `https://ultimate-extensions.pages.dev/e/<id>/`. When another repo listed the id first, the extension lists as `<owner>-<id>`.
- `rejected`: show the reasons, fix them with the author, and publish the next version (a new tag; never move the old one).
