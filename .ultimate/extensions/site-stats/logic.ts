// Pure parsing for the Site stats panel. No Ultimate imports, so node --test runs it.

export const SITE = 'https://ultimate-extensions.pages.dev'
export const WORKER = 'https://ultimate-extensions-installs.maros-pekarik.workers.dev'
export const DEFAULT_CODE = 'ultimate-extensions'
const DAY = 86_400_000
const TOP = 5

export type Count = { name: string; count: number }
export type Window = { visitors: number; days: number[] }
export type Visits =
  | { status: 'ok'; code: string; week: Window; month: Window; pages: Count[]; referrers: Count[] }
  | { status: 'setup'; code: string }
  | { status: 'error'; code: string; message: string }
export type Extensions = { downloads: number; installs30d: number; topDownloads: Count[]; topInstalls: Count[] } | null
export type Compat = {
  release: string | null
  checkedAt: string | null
  works: number
  broken: string[]
  hidden: string[]
} | null
export type Stats = { at: string; visits: Visits; extensions: Extensions; compat: Compat; problems: string[] }

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const obj = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** A GoatCounter site code: lowercase letters, digits and dashes. */
export function validCode(value: unknown): string | null {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{1,49}$/.test(value) ? value : null
}

/** The start and end of the last `days` days, rounded down to the hour as GoatCounter asks. */
export function range(days: number, now: number): { start: string; end: string } {
  const end = Math.floor(now / 3_600_000) * 3_600_000
  return { start: new Date(end - days * DAY).toISOString(), end: new Date(end).toISOString() }
}

/** `GET /api/v0/stats/total`: total visitors and the daily row. */
export function parseTotal(body: unknown): Window {
  const o = obj(body)
  return { visitors: num(o.total), days: list(o.stats).map((day) => num(obj(day).daily)) }
}

/** The last `count` days of a longer window, with their visitors summed. */
export function lastDays(window: Window, count: number): Window {
  const days = window.days.slice(-count)
  return { visitors: days.reduce((a, b) => a + b, 0), days }
}

/** `GET /api/v0/stats/hits`: the top paths, events left out. */
export function parseHits(body: unknown): Count[] {
  return list(obj(body).hits)
    .map(obj)
    .filter((hit) => !hit.event && typeof hit.path === 'string')
    .map((hit) => ({ name: hit.path as string, count: num(hit.count) }))
    .slice(0, TOP)
}

/** `GET /api/v0/stats/toprefs`: the top referrers. An empty name is a direct visit. */
export function parseRefs(body: unknown): Count[] {
  return list(obj(body).stats)
    .map(obj)
    .map((ref) => ({ name: typeof ref.name === 'string' && ref.name ? ref.name : '(direct)', count: num(ref.count) }))
    .slice(0, TOP)
}

const top = (counts: Record<string, number>) =>
  Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP)
    .map(([name, count]) => ({ name, count }))

/** `stats.json` (GitHub downloads) and the Worker's `/stats` (opt-in installs). Either may be missing. */
export function parseExtensions(downloadsBody: unknown, installsBody: unknown): Extensions {
  if (downloadsBody === undefined && installsBody === undefined) return null
  const downloads: Record<string, number> = {}
  for (const [id, entry] of Object.entries(obj(obj(downloadsBody).extensions))) downloads[id] = num(obj(entry).downloads)
  const installs: Record<string, number> = {}
  for (const [id, entry] of Object.entries(obj(obj(installsBody).extensions))) installs[id] = num(obj(entry).installs30d)
  const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0)
  return { downloads: sum(downloads), installs30d: sum(installs), topDownloads: top(downloads), topInstalls: top(installs) }
}

/** `compat.json` from the nightly check. */
export function parseCompat(body: unknown): Compat {
  if (body === undefined) return null
  const o = obj(body)
  const entries = Object.entries(obj(o.extensions)).map(([id, entry]) => [id, obj(entry)] as const)
  const tag = obj(o.release).tag
  return {
    release: typeof tag === 'string' ? tag : null,
    checkedAt: typeof o.generatedAt === 'string' ? o.generatedAt : null,
    works: entries.filter(([, e]) => e.state === 'works').length,
    broken: entries.filter(([, e]) => typeof e.state === 'string' && e.state.startsWith('broken')).map(([id]) => id).sort(),
    hidden: entries.filter(([, e]) => e.hidden === true).map(([id]) => id).sort(),
  }
}
