import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { parseCompat, parseExtensions, parseHits, parseRefs, parseTotal, range, validCode } from '../logic.ts'
import { readStats, readVisits } from '../read.ts'

const fixture = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8'))
const NOW = Date.parse('2026-12-17T10:42:00Z')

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
  const visits = await readVisits('ultimate-extensions', 'k', NOW, get)
  assert.equal(visits.status, 'ok')
  assert.ok(seen.every((url) => url.startsWith('https://ultimate-extensions.goatcounter.com/api/v0/stats/')))
  assert.equal(seen.length, 4)
  if (visits.status === 'ok') assert.equal(visits.referrers[1]?.name, 'github.com')
})

test('readVisits names a refused key', async () => {
  const get = async () => {
    throw new Error('HTTP 401')
  }
  assert.deepEqual(await readVisits('x1', 'bad', NOW, get), {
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
