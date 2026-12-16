# Install counter

A Cloudflare Worker that counts installs of extensions. The in-app Market sends one ping on install and on update. It sends the ping only after the user opted in. The contract is in [docs/spec.md](/docs/spec.md#install-counter-opt-in).

## What it stores

- `id`, `version`, `install`, `event` and the UTC day, one row per ping.
- A repeated ping on the same day adds no row.
- It never stores the IP address.
- The rate limit keeps a salted SHA-256 hash of the address in memory for one hour. The salt is random per object instance. No hash goes to storage or logs.

## Endpoints

- `POST /ping` takes `{ id, version, install, event }` as JSON. It answers `204`, `400` or `429`.
- `GET /stats` answers `{ generatedAt, extensions: { <id>: { installs, installs30d } } }`.
- Every other request gets `404`.

Storage is one SQLite-backed Durable Object named `global`. It works on the free plan.

## Test

```sh
pnpm test
```

## Run locally

```sh
npx --yes wrangler@4.170.0 dev --local --port 8799
```

## Deploy

1. Make an API token with the right "Account → Workers Scripts: Edit". Durable Objects need no other right.
2. Export the token and the account id:

   ```sh
   export CLOUDFLARE_API_TOKEN=...
   export CLOUDFLARE_ACCOUNT_ID=...
   ```

3. Deploy from this folder:

   ```sh
   npx --yes wrangler@4.170.0 deploy
   ```

The first deploy runs the `v1` migration. It creates the `Counter` class with SQLite storage.

## Live

The Worker runs at `https://ultimate-extensions-installs.maros-pekarik.workers.dev` on Maros's account, on the free plan. It was deployed on 2026-12-16 from the bundle of `wrangler deploy --dry-run`. A deploy with the steps above replaces it. The data stays, because the class and the object name stay the same.
