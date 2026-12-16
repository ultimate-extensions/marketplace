// Pure logic for the install counter. No Cloudflare imports, so node --test can run it.

export type Db = { exec(sql: string, ...params: unknown[]): Iterable<Record<string, unknown>> };

export const MAX_BODY = 1024;
export const MAX_PINGS_PER_HOUR = 30;
const HOUR = 3600_000;
const DAY = 86_400_000;

const ID = /^[a-z][a-z0-9-]{1,39}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KEYS = ['id', 'version', 'install', 'event'];

export type Ping = { id: string; version: string; install: string; event: 'install' | 'update' };

export function initSchema(db: Db): void {
  db.exec(`CREATE TABLE IF NOT EXISTS pings (
    id TEXT NOT NULL, version TEXT NOT NULL, install TEXT NOT NULL,
    event TEXT NOT NULL, day TEXT NOT NULL,
    PRIMARY KEY (id, install, event, version, day)
  )`);
}

export function validatePing(value: unknown): Ping | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== KEYS.length || !keys.every((k) => KEYS.includes(k))) return null;
  const { id, version, install, event } = o;
  if (typeof id !== 'string' || !ID.test(id)) return null;
  if (typeof version !== 'string' || !VERSION.test(version)) return null;
  if (typeof install !== 'string' || !UUID4.test(install)) return null;
  if (event !== 'install' && event !== 'update') return null;
  return { id, version, install, event };
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function recordPing(db: Db, ping: Ping, now: number): void {
  db.exec(
    'INSERT OR IGNORE INTO pings (id, version, install, event, day) VALUES (?, ?, ?, ?, ?)',
    ping.id, ping.version, ping.install, ping.event, utcDay(now),
  );
}

export function readStats(db: Db, now: number) {
  // The last 30 UTC days: today and the 29 days before.
  const since = utcDay(now - 29 * DAY);
  const rows = db.exec(
    `SELECT id, COUNT(DISTINCT install) AS installs,
            COUNT(DISTINCT CASE WHEN day >= ? THEN install END) AS installs30d
     FROM pings GROUP BY id ORDER BY id`,
    since,
  );
  const extensions: Record<string, { installs: number; installs30d: number }> = {};
  for (const r of rows) {
    extensions[String(r.id)] = { installs: Number(r.installs), installs30d: Number(r.installs30d) };
  }
  return { generatedAt: new Date(now).toISOString(), extensions };
}

// Rate limit in memory only. The salt is random per instance and never stored.
export class RateLimiter {
  private salt = crypto.getRandomValues(new Uint8Array(16));
  private hits = new Map<string, { hour: number; count: number }>();

  async allow(ip: string, now: number): Promise<boolean> {
    const hour = Math.floor(now / HOUR);
    for (const [k, v] of this.hits) if (v.hour < hour) this.hits.delete(k);
    const data = new Uint8Array([...this.salt, ...new TextEncoder().encode(ip)]);
    const key = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', data))));
    const entry = this.hits.get(key) ?? { hour, count: 0 };
    entry.count++;
    this.hits.set(key, entry);
    return entry.count <= MAX_PINGS_PER_HOUR;
  }
}

export function route(request: Request): 'ping' | 'stats' | null {
  const path = new URL(request.url).pathname;
  if (path === '/ping' && request.method === 'POST') return 'ping';
  if (path === '/stats' && request.method === 'GET') return 'stats';
  return null;
}

export async function handle(
  request: Request, db: Db, limiter: RateLimiter, ip: string, now: number,
): Promise<Response> {
  const r = route(request);
  if (r === 'stats') {
    return Response.json(readStats(db, now), { headers: { 'Access-Control-Allow-Origin': '*' } });
  }
  if (r !== 'ping') return new Response('Not found', { status: 404 });
  if (!(await limiter.allow(ip, now))) return new Response('Too many pings', { status: 429 });
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return new Response('Bad content type', { status: 400 });
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY) return new Response('Body too big', { status: 400 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return new Response('Bad JSON', { status: 400 }); }
  const ping = validatePing(body);
  if (!ping) return new Response('Bad ping', { status: 400 });
  recordPing(db, ping, now);
  return new Response(null, { status: 204 });
}
