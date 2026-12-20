# Design system: Ultimate Extensions

This file describes the visual system as it is built today. Read [PRODUCT.md](PRODUCT.md) first. Values come from `site/src/styles/global.css` unless a line names another file. Screenshots are of the live site on 2026-12-20.

## Stack

- Astro 7, static output, on Cloudflare Pages. [site/package.json]
- One plain CSS file: `site/src/styles/global.css`. There is no Tailwind and no component library.
- Search: Pagefind, with own markup. [site/src/components/Search.astro]
- Font: Inter Variable (`@fontsource-variable/inter`) for text. JetBrains Mono, or the system mono, for labels, meta, counts and code.
- One layout for every page: `site/src/layouts/Base.astro` (top bar, footer, theme switch, Copy script).

## Tokens

The tokens are copied from Ultimate's own `web/src/index.css`, so the site looks like the app. Dark is the default (`:root`). Light is `:root[data-theme='light']`, set by the theme button and kept in `localStorage`.

| Role | Dark | Light |
|---|---|---|
| `--background` | `oklch(0.178 0.003 270)` | `oklch(0.985 0.002 270)` |
| `--card` (surface) | `oklch(0.2 0.004 270)` | `oklch(0.97 0.003 270)` |
| `--foreground` (text) | `oklch(0.87 0.004 270)` | `oklch(0.22 0.006 270)` |
| `--muted-foreground` | `oklch(0.64 0.01 270)` | `oklch(0.5 0.012 270)` |
| `--border` | `oklch(0.275 0.005 270)` | `oklch(0.9 0.005 270)` |
| `--brand` (violet accent) | `oklch(0.75 0.13 300)` | `oklch(0.52 0.18 300)` |
| `--success` | `oklch(0.76 0.14 155)` | `oklch(0.55 0.14 155)` |
| `--warning` | `oklch(0.82 0.13 80)` | `oklch(0.6 0.14 70)` |
| `--danger` | `oklch(0.72 0.17 25)` | `oklch(0.52 0.2 25)` |
| `--amber` (glow, publish steps) | `oklch(0.82 0.15 75)` | same |

- The night hero and the glass top bar over it use fixed night colours in both themes: `#030e2e` background, `oklch(0.95 0.01 280)` text.
- Type: body `15px/1.6` Inter. Page titles `clamp(1.6rem, 5vw, 2.2rem)` weight 600. Section titles `.big` `clamp(1.5rem, 3vw, 2rem)`. The hero title is mono, `clamp(1.5rem, min(4.5vw, 4.5svh), 2.6rem)`. Meta and labels are mono at 0.72 to 0.82rem. Panel headings are mono, upper case, 0.72rem, letter-spacing 0.08em.
- Spacing: rem steps, mostly 0.25 to 1.5rem. Page width `.wrap`: `min(1120px, 100% - 2.5rem)`.
- Radii: `--radius` 0.5rem for panels and list cards; 12px for Ultimate-style cards; 10px for category chips; 999px for pills, tags, the search field and the segmented control.
- Shadows: almost none. A card hover has a soft amber glow. The search pop-up has `0 16px 50px rgb(0 0 0 / 0.4)`.

## Components

| Component | Path | Use |
|---|---|---|
| Top bar | `layouts/Base.astro`, `.site-header` | Brand with the violet `U` logo, the "Community catalogue" pill, search, nav (Browse, Categories, Publish), GitHub, theme switch. Sticky and blurred. Over the hero it is glass (`.over-hero`) and turns solid after 8 px of scroll. |
| Night hero | `components/Night.astro`, `lib/night.ts`, `public/hero/` | The Flora night scene. See Patterns. |
| Ultimate-style card | `components/ExtCard.astro`, `.ucard` | Home lists. Drawn like an Ultimate Inbox card: tinted category icon, title, two-line text, status dot, mono meta, one "See install steps" button. The button opens the Install panel of the extension page. The whole card links to the extension page. |
| List card | `components/Card.astro`, `.card` | `/browse/` and `/c/<id>/`. Screenshot or initial letter, title, text, author and count, and a status footer. On a phone it becomes a compact row. |
| Category chips | `index.astro`, `.cat-chips` | Tinted pill chips, one hue per category (`.c-<id>` sets `--tint`), with an icon from `lib/icons.ts` and a count. 44 px high. |
| Category strip | `pages/c/index.astro`, `.cat-strip` | A plain grid of categories on `/c/`. |
| Command block | `components/Cmd.astro`, `.cmd-box` | A `pre` with a Copy button. The button shows only when the clipboard API exists. It says "Copied" for 1.5 s. Its hit area is 44 × 44 px. |
| Search | `components/Search.astro` | Field in the top bar, results in a glass pop-up under it. |
| Panel | `.panel` | Side boxes on the extension page, in this order: Install, Permissions, Details, Latest archive, Versions. |
| Callout | `.callout` | Box with a coloured left border: warning (default), `bad`, `muted`. `.callout.trust` is the amber "Not reviewed. Runs with your full rights." line with a shield icon, first in the Install panel. |
| Segmented control | `.seg` | Popular · New · Updated on the home page. |
| Publish steps | `.steps` | Three amber dots on one amber line. |
| Status | `lib/data.ts` `badgeOf` | Tones `ok` (green, "Works with 2026.12"), `warn` (amber, "Not checked for …"), `bad` (red, "Broken on latest"), `muted` (fork). |

## Patterns

- **Landing.** The night hero fills the screen height (`100svh`). A 16:9 painted plate (AVIF and WebP at 960, 1600 and 2560 px) is cropped like `object-fit: cover`, never letterboxed. One SVG on the same 2560 × 1440 grid holds the violet pixel `U`, a dotted orbit with six category modules (links to `/c/<id>/`), 27 flower glows and 12 fireflies. Stars are CSS dots. On tall screens the orbit scales down to fit the width. The title and counts sit on the grass at the bottom. A gradient fades the night into the page. Below: a lead line, the Extensions cards, the category chips, Publish yours.
- **Extension page** (`pages/e/[id].astro`). Desktop: a main column (head, screenshots, README) and a sticky 320 px side column of panels. Phone: one column, with the panels before the README. The header (`.ext-top`) has the crumbs on their own line, then the left-aligned title. The Install panel comes first and opens with the trust callout. Permissions comes before Details, so the reader sees what the extension can do before the facts. The "install by hand" command checks the SHA-256 with `sha256sum -c` before `tar` runs; its lines end in `&&`, so it runs as one paste.
- **Prose pages** (`/publish/`, `/policy/`, `/rules/`): `.prose`, max 46rem, with crumbs above the title.
- **Empty state:** `.empty`, a dashed box with one line and a link ("No extensions here yet. Publish one.").
- **404:** a prose page with links to Browse and Home.
- **Errors:** a README that did not load shows one muted line with a GitHub link. A broken extension shows a red callout.
- **Footer:** "Listings are not reviewed. Extensions run with your full rights." and links to Policy, Listing rules, Privacy, Publish and GitHub.
- **Tap targets:** at 640 px and less, nav links, tools, the brand, "more" links and footer links are at least 44 px high. Tags, crumbs, "Report this extension" and the links in Details are 44 px high. Chips and Copy are 44 px at all widths.
- **Motion:** only the hero moves (flower glow, fireflies, star twinkle, the U breathing). All of it is inside `@media (prefers-reduced-motion: no-preference)`, so it stops when the user asks for reduced motion. Hovers use short colour transitions (0.15 to 0.2 s).
- **Social cards:** `/og.jpg` and `/og/<id>.jpg` are made from the plate at build time. [site/src/lib/og.ts]

## Inconsistencies

1. Fixed 2026-12-20: the extension page header is now `.ext-top`, and `.ext-head` is only the home heading row.
2. Two card systems: `.ucard` (12px radius, button) on the home page and `.card` (0.5rem radius, status footer) on `/browse/` and `/c/<id>/`.
3. Two ways to show categories: tinted `.cat-chips` on the home page and the plain `.cat-strip` on `/c/`.
4. Two sort controls: the `.seg` tabs on the home page and the `.tags` links on `/browse/`.
5. The install button colour `oklch(0.47 0.2 285)` is hard-coded and is not `--brand`.
6. 17 inline `style=` attributes in pages and components set margins and colours outside the CSS file.
7. The status tone shows as a dot on `.ucard`, as a footer on `.card` and as a coloured tag on the extension page.

## Screens

All in `.ultimate/design/screens/`.

| Screen | Route | Screenshots |
|---|---|---|
| Home, hero | `/` | `home-1440-dark.png`, `home-1440-light.png`, `home-390-dark.png`, `home-390-light.png` |
| Home, lists | `/` | `home-1440-dark-lists.png`, `home-390-light-lists.png` |
| Extension | `/e/marketplace/` | `extension-1440-dark.png`, `extension-1440-light.png`, `extension-390-dark.png`, `extension-390-light.png` |
| Browse | `/browse/` | `browse-1440-dark.png`, `browse-390-dark.png` |
| Publish | `/publish/` | `publish-1440-dark.png`, `publish-390-dark.png` |

## Image style

engine: openai
model: gpt-image-2.6-flare
quality: medium
prompt prefix: A clean product UI screenshot of Ultimate Extensions, a community catalogue website, dark theme with violet accents and a painted night-scene hero, Inter text with monospace labels, calm and spacious, real content, no device frame.
references: .ultimate/design/style/home.png, .ultimate/design/style/cards.png, .ultimate/design/style/extension.png
picked: install-trust-1 (2026-12-20): trust callout first in the Install panel, Permissions before Details, card button "See install steps".
