// Fetches for the Site stats panel. No Ultimate imports, so node --test runs it.
import { parseCompat, parseExtensions, parseHits, parseRefs, parseTotal, range, SITE, WORKER } from './logic.ts'
import type { Stats, Visits } from './logic.ts'

export async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export async function readVisits(code: string, key: string | undefined, now: number, get = getJson): Promise<Visits> {
  if (!key) return { status: 'setup', code }
  const api = `https://${code}.goatcounter.com/api/v0`
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const at = (path: string, days: number, extra = '') => {
    const { start, end } = range(days, now)
    return get(`${api}${path}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}${extra}`, headers)
  }
  try {
    // GoatCounter allows 4 requests a second: these four run at once, once per cache window.
    const [week, month, hits, refs] = await Promise.all([
      at('/stats/total', 7),
      at('/stats/total', 30),
      at('/stats/hits', 30, '&limit=10'),
      at('/stats/toprefs', 30, '&limit=5'),
    ])
    return {
      status: 'ok',
      code,
      week: parseTotal(week),
      month: parseTotal(month),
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
