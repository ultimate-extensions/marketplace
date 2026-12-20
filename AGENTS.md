# Agents

This file is for agents that publish an extension to this catalogue, or that work on this repo.

## Publish an extension

- Start at [`/llms.txt`](https://ultimate-extensions.pages.dev/llms.txt). It says what the site is, the steps and the rules in short form.
- Follow the [listing rules](docs/listing-rules.md) (also at https://ultimate-extensions.pages.dev/rules.md). Check every rule before you push. When a rule fails, quote it to the author.
- Use the [publish skill](skills/publish-extension/SKILL.md) (served at https://ultimate-extensions.pages.dev/skills/publish-extension/SKILL.md). Push, tag or add a topic only after the author's explicit yes.
- Read the result in https://ultimate-extensions.pages.dev/report.json.

## Work on this repo

- `docs/spec.md` is the data contract between the crawler, the site and the Market app. Read it first, and keep it true.
- `docs/listing-rules.md` is the one source for the rules. The site page `/rules/`, `/rules.md`, `/llms.txt` and the publish skill read it or point to it. Change the rules there only.
- Parts: `registry/` (the crawler and the checks), `site/` (Astro on Cloudflare Pages), `worker/` (the opt-in install counter), `skills/` (the publish skill).
- Tests: `pnpm test` in `registry/` or `worker/`. Build the site with `pnpm build` in `site/`.
- Never add an automatic check to the rules unless the crawler does it.
- Write in short, plain sentences. The site says "Community catalogue" and "not reviewed" on every page.
- In GitHub text, never write `@name` for an agent: it notifies the GitHub user of that name.

## Design and UX reviews

- Read [`PRODUCT.md`](PRODUCT.md) and [`DESIGN.md`](DESIGN.md) before design work or a UX review. Judge the site against them.
- A UX review walks the main task at 1440 px and 390 px: find an extension, see if it is safe, install it.
- Keep both files true. When the site or Maros's taste changes, update them in the same change.

## Before you call a public page or repo done

Maros found these gaps himself. Check each one before you report a public change as done.

1. The GitHub repo has a description, the homepage link and topics.
2. An unknown path returns 404, not the home page.
3. Each machine file (`/llms.txt`, `/rules.md`, JSON) has its own content type, not `text/html`.
4. Each page has a title, a description and a social card.
5. Each command that a user copies has a Copy button.
6. The nav or the footer links each new page.

A live check reads content, not only the status code. Wait for the `Crawl` run of the landed commit. Then check the status, the content type and one line of text of each changed path.
Use `scripts/live-check.sh <landed sha> /path:content-type:text …`: it waits until `/version.txt` shows the landed sha, then checks each path.
