# Product brief: Ultimate Extensions

Design agents read this file first, with [DESIGN.md](DESIGN.md). It says what the site is and for whom. Sources are in brackets.

## One line

Ultimate Extensions is a community catalogue of extensions for [Ultimate](https://github.com/HazAT/ultimate), at https://ultimate-extensions.pages.dev. It is not official, and listings are not reviewed. [README.md]

## Purpose

Since 2026-12-17, the purpose is inspiration for anyone who builds with Ultimate. Today people explore the extensions that others use. Later they can also explore whole project setups: agents, skills, settings, lander checks and memory habits. The catalogue is one part of that, not the whole point. [Maros, 2026-12-17]

Monitoring stays small and cheap. Compatibility checks run against the latest Ultimate release only, not against its main branch. [Maros, 2026-12-17]

## Users

1. **An Ultimate user who looks for ideas.** They know Ultimate and want an extension for a job, or want to see what others built. They come on a laptop or a phone, often from a link.
2. **An extension author.** They built an extension for their own Ultimate and want others to use it. They know Git and GitHub.
3. **An author's agent.** Their Ultimate publishes for them. It reads `/llms.txt`, `/rules.md` and the publish skill, not the pages. [AGENTS.md, docs/listing-rules.md]

## Core jobs

1. **Find an extension, see if it is safe, install it.** This is the main task. Flow: home (`/`) or search in the top bar or `/browse/` or `/c/<category>/`, then the extension page `/e/<id>/`. On that page the user reads the "Works with" badge, the permissions, the archive SHA-256 and the README. Then they install from the Market tab in Ultimate, or copy the command in the Install panel.
2. **Publish my extension.** Flow: `/publish/`, `/rules/`, the publish skill, and for agents `/llms.txt` and `/rules.md`. The author adds the topic `ultimate-extension` and pushes a release tag. A crawler checks and lists it. There is no review queue. [site/src/pages/publish.astro]
3. **Look around for ideas.** Flow: the home lists (Popular, New, Updated), the category chips and the orbit in the hero.
4. **Report a bad extension.** Flow: the "Report this extension" link on each extension page, and `/policy/`.

## The one action

Install an extension that the user can trust. Every screen makes the path to an extension page short. The extension page makes the facts for trust easy to read and the install command easy to copy.

## Voice and tone

Quiet and plain. All text is in Simplified Technical English: short sentences, active voice, common words, one meaning per word. [AGENTS.md]

Real strings from the site:

- "Listings are not reviewed. Extensions run with your full rights."
- "You do not submit anything. A crawler finds your repo on GitHub and lists each release that passes the checks."
- "Ultimate does not enforce these. The extension runs with your full rights."

Every page says "Community catalogue" in the top bar and "not reviewed" in the footer. [site/src/layouts/Base.astro]

Do not use: "official", "verified", "safe" as a promise, "approved", "curated", marketing words ("powerful", "seamless", "supercharge"), or `@name` for an agent in GitHub text.

## Feel

- It is: calm, honest, crafted.
- It is never: an app store that sells, an official or endorsed list, a noisy dashboard.

The landing hero is a painted night scene, polished and symmetric, like an Apple page. The quality bar is community.obsidian.md, also on a phone. [Maros, 2026-12-16 and 2026-12-17]

## Constraints

- Phones matter as much as desktops. Check each change at 1440 px and 390 px.
- Dark is the default theme. Light must also work.
- Tap targets are at least 44 px on a phone.
- Motion stops when the user asks for reduced motion.
- Every command that a user copies has a Copy button.
- Each page has a title, a description and a social card. An unknown path returns 404. Machine files have their own content type. [AGENTS.md]
- No cost without Maros's yes: no domain, no paid service.
- Nothing goes upstream (to HazAT/ultimate) without Maros's explicit yes.
- A new visual design starts as image concepts that Maros picks from. Write no UI code for variations first. [Maros, 2026-12-17]

## Open questions

1. When "project setups" arrive, are they a second kind of listing on the same site, or a separate section?
2. Is the main persona a user who already runs Ultimate, or also someone who does not have it yet?
3. Should the site show the "inspiration" purpose in its copy? Today the hero says "Extensions for Ultimate".
