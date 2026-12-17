Shows the catalogue site's numbers in one right-panel tab: GoatCounter visitors, top pages and referrers, GitHub downloads, opt-in installs and the nightly compat state.

## What it shows

- **Site · GoatCounter:** visitors for 7 and 30 days, a daily bar row, the top 5 pages and the top 5 referrers (30 days).
- **Extensions:** the total GitHub downloads from `stats.json`, the opt-in installs (30 days) from the Worker's `/stats`, and the top 5 of each.
- **Compatibility · nightly:** the works, broken and hidden counts from `compat.json`, with the names of broken extensions.
- **Status-line chip:** "N broken", only while the nightly check reports a broken extension. It opens the panel.

## Sources

| Block | Source | Token |
|---|---|---|
| Site | `https://<code>.goatcounter.com/api/v0/stats/{total,hits,toprefs}` | `GOATCOUNTER_API_KEY` |
| Downloads | `https://ultimate-extensions.pages.dev/stats.json` | none |
| Installs | `https://ultimate-extensions-installs.maros-pekarik.workers.dev/stats` | none |
| Compat | `https://ultimate-extensions.pages.dev/compat.json` | none |

The server action `site-stats/read` fetches all four sources and caches the result for 10 minutes. `{ refresh: true }` (the Refresh button) reads again, but it joins a read that still runs and keeps a good read for 30 s.

GoatCounter allows 4 API requests a second. The panel makes 3 calls, one after another with 350 ms between them, and the 7-day number is the sum of the last 7 days of the 30-day row. On HTTP 429 it waits for `X-Rate-Limit-Reset` (or 1 s) and tries once more. A source that fails shows as "Could not read", and the other blocks still show.

## Setup

1. Create a GoatCounter account with the code `ultimate-extensions` on goatcounter.com.
2. Make an API key with only the right "Read statistics" (user menu → API).
3. Save it as `GOATCOUNTER_API_KEY` in ⌘K → Secrets.

Without the key, the Site block says "Not set up" with these steps. Another site code goes in `.ultimate/settings.json`: `{ "siteStats": { "goatcounter": "<code>" } }`.

## Test

```sh
node --test .ultimate/extensions/site-stats/test/
```
