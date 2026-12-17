// Fetches for the Site stats panel. No Ultimate imports, so node --test runs it.
import { lastDays, parseCompat, parseExtensions, parseHits, parseRefs, parseTotal, range, SITE, WORKER } from './logic.ts'
import type { Stats, Visits } from './logic.ts'

export class RateLimited extends Error {
  waitMs: number
  constructor(waitMs: number) {
    super('HTTP 429')
    this.waitMs = waitMs
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The wait GoatCounter asks for: `X-Rate-Limit-Reset` (seconds), else "try again in 413ms", else 1 s. */
export function retryAfter(reset: string | null, body: string): number {
  const seconds = Number(reset)
  if (reset && Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000)
  const ms = /try again in (\d+)ms/.exec(body)
  return ms ? Number(ms[1]) : 1000
}

export async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
  if (response.status === 429)
    throw new RateLimited(retryAfter(response.headers.get('x-rate-limit-reset'), await response.text().catch(() => '')))
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** One GET that waits and tries once more on a 429. */
export async function withRetry(get: typeof getJson, url: string, headers: Record<string, string>, wait = sleep) {
  try {
    return await get(url, headers)
  } catch (error) {
    if (!(error instanceof RateLimited)) throw error
    await wait(Math.min(error.waitMs, 5_000))
    return get(url, headers)
  }
}

/** The space between two GoatCounter calls: 3 a second at most, under its limit of 4. */
export const GAP_MS = 350

export async function readVisits(code: string, key: string | undefined, now: number, get = getJson, wait = sleep): Promise<Visits> {
  if (!key) return { status: 'setup', code }
  const api = `https://${code}.goatcounter.com/api/v0`
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  let first = true
  const at = async (path: string, days: number, extra = '') => {
    if (!first) await wait(GAP_MS)
    first = false
    const { start, end } = range(days, now)
    return withRetry(get, `${api}${path}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}${extra}`, headers, wait)
  }
  try {
    // GoatCounter allows 4 requests a second: three calls, one after another, with a gap between them.
    const month = parseTotal(await at('/stats/total', 30))
    const hits = await at('/stats/hits', 30, '&limit=10')
    const refs = await at('/stats/toprefs', 30, '&limit=5')
    return {
      status: 'ok',
      code,
      week: lastDays(month, 7),
      month,
      pages: parseHits(hits),
      referrers: parseRefs(refs),
    }
  } catch (error) {
    const message = (error as Error).message
    return {
      status: 'error',
      code,
      message: message === 'HTTP 401' || message === 'HTTP 403' ? `GoatCounter refused the key (${message}).` : `GoatCounter: ${message}.`,
    }
  }
}

export async function readStats(code: string, key: string | undefined, now: number, get = getJson): Promise<Stats> {
  const problems: string[] = []
  const soft = (name: string, url: string) =>
    get(url).catch((error: Error) => {
      problems.push(`${name}: ${error.message}`)
      return undefined
    })
  const [visits, downloads, installs, compat] = await Promise.all([
    readVisits(code, key, now, get),
    soft('stats.json', `${SITE}/stats.json`),
    soft('install counter', `${WORKER}/stats`),
    soft('compat.json', `${SITE}/compat.json`),
  ])
  return {
    at: new Date(now).toISOString(),
    visits,
    extensions: parseExtensions(downloads, installs),
    compat: parseCompat(compat),
    problems,
  }
}

const CACHE_MS = 10 * 60_000
const REFRESH_MS = 30_000

/**
 * The cached read behind the `read` action. A refresh waits for a read that still runs, and returns a good read
 * younger than 30 s, so fast Refresh clicks send no extra GoatCounter calls.
 */
export function statsCache(clock = Date.now) {
  let cache: { key: string; value: Promise<Stats>; doneAt?: number; ok?: boolean } | undefined
  return (key: string, refresh: boolean, load: (now: number) => Promise<Stats>): Promise<Stats> => {
    const now = clock()
    if (cache?.key === key) {
      if (cache.doneAt === undefined) return cache.value
      const age = now - cache.doneAt
      if (age < (refresh ? (cache.ok ? REFRESH_MS : 0) : CACHE_MS)) return cache.value
    }
    const entry: NonNullable<typeof cache> = { key, value: load(now) }
    cache = entry
    entry.value.then(
      (stats) => Object.assign(entry, { doneAt: clock(), ok: stats.visits.status !== 'error' }),
      () => Object.assign(entry, { doneAt: clock(), ok: false }),
    )
    return entry.value
  }
}
