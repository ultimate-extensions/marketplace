import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { lastDays, parseCompat, parseExtensions, parseHits, parseRefs, parseTotal, range, validCode } from '../logic.ts'
import { GAP_MS, RateLimited, readStats, readVisits, retryAfter, statsCache } from '../read.ts'
import type { Stats } from '../logic.ts'

const fixture = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8'))
const NOW = Date.parse('2026-12-17T10:42:00Z')
const noWait = async () => {}

test('parseTotal reads the visitors and one bar per day', () => {
  assert.deepEqual(parseTotal(fixture('total-7.json')), { visitors: 42, days: [3, 5, 0, 8, 6, 11, 9] })
  assert.deepEqual(parseTotal({}), { visitors: 0, days: [] })
})

test('parseHits keeps the top 5 paths and leaves events out', () => {
  assert.deepEqual(parseHits(fixture('hits.json')), [
    { name: '/', count: 64 },
    { name: '/e/marketplace/', count: 21 },
    { name: '/browse/', count: 14 },
    { name: '/publish/', count: 7 },
    { name: '/policy/', count: 3 },
  ])
})

test('parseRefs names a direct visit', () => {
  assert.deepEqual(parseRefs(fixture('toprefs.json')), [
    { name: '(direct)', count: 50 },
    { name: 'github.com', count: 31 },
    { name: 'Google', count: 12 },
  ])
})

test('range rounds to the hour', () => {
  assert.deepEqual(range(7, NOW), { start: '2026-12-10T10:00:00.000Z', end: '2026-12-17T10:00:00.000Z' })
})

test('validCode accepts a GoatCounter code only', () => {
  assert.equal(validCode('ultimate-extensions'), 'ultimate-extensions')
  assert.equal(validCode('evil.com/x'), null)
  assert.equal(validCode(''), null)
})

test('parseExtensions sums downloads and installs and ranks them', () => {
  const ext = parseExtensions(
    { extensions: { a: { downloads: 4 }, b: { downloads: 9 }, c: { downloads: 0 } } },
    { extensions: { a: { installs: 3, installs30d: 2 } } },
  )
  assert.deepEqual(ext, {
    downloads: 13,
    installs30d: 2,
    topDownloads: [
      { name: 'b', count: 9 },
      { name: 'a', count: 4 },
    ],
    topInstalls: [{ name: 'a', count: 2 }],
  })
  assert.equal(parseExtensions(undefined, undefined), null)
})

test('parseCompat counts works, broken and hidden', () => {
  const compat = parseCompat({
    generatedAt: '2026-12-16T18:06:11Z',
    release: { tag: 'v2026.12.1', level: 2 },
    extensions: {
      a: { state: 'works', hidden: false },
      b: { state: 'broken-main', hidden: false },
      c: { state: 'broken-release', hidden: true },
    },
  })
  assert.deepEqual(compat, {
    release: 'v2026.12.1',
    checkedAt: '2026-12-16T18:06:11Z',
    works: 1,
    broken: ['b', 'c'],
    hidden: ['c'],
  })
})

test('readVisits without a key asks for setup and sends nothing', async () => {
  const get = async () => assert.fail('no request without a key')
  assert.deepEqual(await readVisits('ultimate-extensions', undefined, NOW, get), {
    status: 'setup',
    code: 'ultimate-extensions',
  })
})

test('readVisits sends the key to the site code and parses the answers', async () => {
  const seen: string[] = []
  const get = async (url: string, headers?: Record<string, string>) => {
    seen.push(url)
    assert.equal(headers?.authorization, 'Bearer k')
    if (url.includes('/stats/hits')) return fixture('hits.json')
    if (url.includes('/stats/toprefs')) return fixture('toprefs.json')
    return fixture('total-7.json')
  }
  const waits: number[] = []
  const visits = await readVisits('ultimate-extensions', 'k', NOW, get, async (ms) => void waits.push(ms))
  assert.equal(visits.status, 'ok')
  assert.ok(seen.every((url) => url.startsWith('https://ultimate-extensions.goatcounter.com/api/v0/stats/')))
  assert.equal(seen.length, 3)
  assert.deepEqual(waits, [GAP_MS, GAP_MS])
  if (visits.status === 'ok') assert.equal(visits.referrers[1]?.name, 'github.com')
})

test('readVisits names a refused key', async () => {
  const get = async () => {
    throw new Error('HTTP 401')
  }
  assert.deepEqual(await readVisits('x1', 'bad', NOW, get, noWait), {
    status: 'error',
    code: 'x1',
    message: 'GoatCounter refused the key (HTTP 401).',
  })
})

test('readStats keeps the other blocks when one source fails', async () => {
  const get = async (url: string) => {
    if (url.endsWith('/stats.json')) throw new Error('HTTP 500')
    if (url.endsWith('/compat.json')) return { extensions: { a: { state: 'works' } } }
    return { extensions: { a: { installs30d: 1 } } }
  }
  const stats = await readStats('ultimate-extensions', undefined, NOW, get)
  assert.deepEqual(stats.problems, ['stats.json: HTTP 500'])
  assert.equal(stats.extensions?.installs30d, 1)
  assert.equal(stats.compat?.works, 1)
  assert.equal(stats.visits.status, 'setup')
})

test('lastDays sums the last days of the 30-day row', () => {
  assert.deepEqual(lastDays(parseTotal(fixture('total-7.json')), 3), { visitors: 26, days: [6, 11, 9] })
  assert.equal(lastDays(parseTotal(fixture('total-7.json')), 7).visitors, 42)
})

test('retryAfter reads the reset header, then the message, then 1 s', () => {
  assert.equal(retryAfter('2', ''), 2000)
  assert.equal(retryAfter(null, '{"error": "rate limited exceeded; try again in 413ms"}'), 413)
  assert.equal(retryAfter(null, ''), 1000)
})

test('readVisits waits and retries once on a 429', async () => {
  let failed = false
  const waits: number[] = []
  const get = async (url: string) => {
    if (url.includes('/stats/hits') && !failed) {
      failed = true
      throw new RateLimited(413)
    }
    return fixture(url.includes('/stats/hits') ? 'hits.json' : url.includes('/stats/toprefs') ? 'toprefs.json' : 'total-7.json')
  }
  const visits = await readVisits('x1', 'k', NOW, get, async (ms) => void waits.push(ms))
  assert.equal(visits.status, 'ok')
  assert.ok(waits.includes(413))
  if (visits.status === 'ok') assert.equal(visits.week.visitors, 42)
})

test('readVisits reports a second 429', async () => {
  const get = async () => {
    throw new RateLimited(10)
  }
  const visits = await readVisits('x1', 'k', NOW, get, noWait)
  assert.equal(visits.status, 'error')
})

test('statsCache joins a running read and keeps a good read for 30 s on refresh', async () => {
  let now = 0
  let loads = 0
  const cached = statsCache(() => now)
  const stats = { visits: { status: 'ok' } } as Stats
  const load = async () => {
    loads++
    return stats
  }
  const a = cached('k', true, load)
  const b = cached('k', true, load)
  assert.equal(a, b)
  await a
  now = 29_000
  await cached('k', true, load)
  assert.equal(loads, 1)
  now = 31_000
  await cached('k', true, load)
  assert.equal(loads, 2)
  now = 31_000 + 9 * 60_000
  await cached('k', false, load)
  assert.equal(loads, 2)
  await cached('other', false, load)
  assert.equal(loads, 3)
})

test('statsCache refreshes at once after a failed read', async () => {
  let loads = 0
  const cached = statsCache(() => 0)
  const load = async () => {
    loads++
    return { visits: { status: 'error' } } as Stats
  }
  await cached('k', false, load)
  await new Promise((resolve) => setImmediate(resolve))
  await cached('k', true, load)
  assert.equal(loads, 2)
})
