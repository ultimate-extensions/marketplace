import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handle, initSchema, RateLimiter, validatePing, type Db } from '../src/core.ts';

const U1 = 'abcdefab-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const NOW = Date.UTC(2026, 11, 16, 12);
const DAY = 86_400_000;

function mkdb() {
  const raw = new DatabaseSync(':memory:');
  const db: Db = { exec: (sql, ...p) => raw.prepare(sql).all(...(p as any[])) as any };
  initSchema(db);
  return { raw, db };
}
const good = { id: 'pull-requests', version: '1.4.0', install: U1, event: 'install' };
function post(body: unknown, type = 'application/json') {
  return new Request('https://x/ping', {
    method: 'POST', headers: { 'content-type': type },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
const get = (path: string) => new Request('https://x' + path);

test('validation accepts a good body and rejects bad fields', () => {
  assert.ok(validatePing(good));
  const bad: Record<string, unknown>[] = [
    { ...good, id: 'A' }, { ...good, id: 'a' }, { ...good, id: 'a'.repeat(41) },
    { ...good, version: '1.4' }, { ...good, version: '1.4.0-beta' },
    { ...good, install: U1.toUpperCase() }, { ...good, install: '11111111-1111-1111-8111-111111111111' },
    { ...good, event: 'delete' }, { ...good, extra: 1 },
  ];
  for (const b of bad) assert.equal(validatePing(b), null, JSON.stringify(b));
  const { id: _omit, ...missing } = good;
  assert.equal(validatePing(missing), null);
  assert.equal(validatePing([good]), null);
});

test('handle: 204, 400 for bad type, big body, bad JSON, extra field', async () => {
  const { db } = mkdb();
  const l = new RateLimiter();
  assert.equal((await handle(post(good), db, l, '1.1.1.1', NOW)).status, 204);
  assert.equal((await handle(post(good, 'text/plain'), db, l, '1.1.1.1', NOW)).status, 400);
  assert.equal((await handle(post({ ...good, pad: 'x'.repeat(2000) }), db, l, '1.1.1.1', NOW)).status, 400);
  assert.equal((await handle(post('{nope'), db, l, '1.1.1.1', NOW)).status, 400);
  assert.equal((await handle(post({ ...good, extra: 1 }), db, l, '1.1.1.1', NOW)).status, 400);
});

test('dedup: one row per (id, install, event, version, day)', async () => {
  const { db, raw } = mkdb();
  const l = new RateLimiter();
  await handle(post(good), db, l, 'a', NOW);
  await handle(post(good), db, l, 'a', NOW + 1000);
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM pings').get()!.n, 1);
  await handle(post({ ...good, event: 'update' }), db, l, 'a', NOW);
  await handle(post(good), db, l, 'a', NOW + DAY);
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM pings').get()!.n, 3);
});

test('stats: all time vs 30 days, with CORS', async () => {
  const { db } = mkdb();
  const l = new RateLimiter();
  await handle(post(good), db, l, 'a', NOW - 40 * DAY); // old install
  await handle(post({ ...good, install: U2 }), db, l, 'b', NOW - 29 * DAY); // edge of window
  await handle(post({ ...good, event: 'update' }), db, l, 'c', NOW); // same install again
  const res = await handle(get('/stats'), db, l, 'z', NOW);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const body = (await res.json()) as any;
  assert.deepEqual(Object.keys(body).sort(), ['extensions', 'generatedAt']);
  assert.equal(body.generatedAt, new Date(NOW).toISOString());
  assert.deepEqual(body.extensions, { 'pull-requests': { installs: 2, installs30d: 2 } });
  const far = (await (await handle(get('/stats'), db, l, 'z', NOW + 31 * DAY)).json()) as any;
  assert.deepEqual(far.extensions['pull-requests'], { installs: 2, installs30d: 0 });
});

test('rate limit: 31st ping in one hour is 429, next hour is fine', async () => {
  const { db } = mkdb();
  const l = new RateLimiter();
  const hour = Math.floor(NOW / 3600_000) * 3600_000;
  for (let i = 0; i < 30; i++) assert.equal((await handle(post(good), db, l, '9.9.9.9', hour + i)).status, 204);
  assert.equal((await handle(post(good), db, l, '9.9.9.9', hour + 100)).status, 429);
  assert.equal((await handle(post(good), db, l, '8.8.8.8', hour + 100)).status, 204);
  assert.equal((await handle(post(good), db, l, '9.9.9.9', hour + 3600_000)).status, 204);
});

test('404 for other paths and methods; no CORS on them', async () => {
  const { db } = mkdb();
  const l = new RateLimiter();
  for (const [m, p] of [['GET', '/'], ['GET', '/ping'], ['POST', '/stats'], ['DELETE', '/ping'], ['GET', '/other']]) {
    const res = await handle(new Request('https://x' + p, { method: m }), db, l, 'a', NOW);
    assert.equal(res.status, 404, `${m} ${p}`);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  }
});

test('no IP address or hash reaches storage', async () => {
  const { db, raw } = mkdb();
  const l = new RateLimiter();
  await handle(post(good), db, l, '203.0.113.7', NOW);
  const cols = raw.prepare('PRAGMA table_info(pings)').all().map((c: any) => c.name);
  assert.deepEqual(cols, ['id', 'version', 'install', 'event', 'day']);
  assert.equal(JSON.stringify(raw.prepare('SELECT * FROM pings').all()).includes('203.0.113.7'), false);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get()!.n, 1);
});
