import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { crawl } from '../src/crawl.ts'
import { type NightlyCheck, type NightlyOptions, nightly } from '../src/nightly.ts'

const scratch = mkdtempSync(join(tmpdir(), 'nightly-test-'))
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
function tarball(id: string, version = '1.0.0'): Buffer {
  const dir = mkdtempSync(join(scratch, 'src-'))
  mkdirSync(join(dir, id))
  const m = { id, name: 'Hello', description: 'Says hello inside Ultimate for testing.', version, sdk: '>=1', category: 'workflow', screenshots: ['s.png'] }
  writeFileSync(join(dir, id, 'ultimate.json'), JSON.stringify(m))
  writeFileSync(join(dir, id, 'README.md'), '# hi')
  writeFileSync(join(dir, id, 'server.ts'), `export const v = '${version}'`)
  const file = join(scratch, `${id}-${version}-${Math.random().toString(36).slice(2)}.tar.gz`)
  execFileSync('tar', ['-czf', file, '-C', dir, id])
  return readFileSync(file)
}

const compat = { levels: [{ level: 1, from: 'v2026.12.0' }, { level: 2, from: 'v2026.12.1' }], pinned: 'v2026.12.1', main: { level: 2, at: 'abc' } }
const v1 = tarball('hello', '1.0.0')
const v2 = tarball('hello', '2.0.0')
const version = (n: string, b: Buffer, sdk = '>=1') => ({ version: n, tag: `hello/v${n}`, sdk, url: `https://dl/${n}`, sha256: sha(b), size: b.length })
const blobs: Record<string, Buffer> = { 'https://dl/1.0.0': v1, 'https://dl/2.0.0': v2 }
const catalogue = (...versions: ReturnType<typeof version>[]) => ({ extensions: [{ id: 'hello', repo: 'ann/exts', versions }] })

function world(results: { release: boolean; main: boolean } = { release: true, main: true }, searchHit = false) {
  const state = { downloads: 0, checks: 0, results, searchHit, calls: [] as string[] }
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    const method = init?.method ?? 'GET'
    if (u.startsWith('https://api.github.com')) {
      state.calls.push(`${method} ${u.replace('https://api.github.com', '')}`)
      if (u.includes('/search/issues'))
        return new Response(JSON.stringify({ items: state.searchHit ? [{ number: 7, html_url: 'https://x/7', title: '[ultimate-extensions] hello 1.0.0 old' }] : [] }))
      return new Response(JSON.stringify({ number: 12, html_url: 'https://github.com/ann/exts/issues/12' }))
    }
    state.downloads++
    return new Response(blobs[u])
  }) as unknown as typeof fetch
  const check: NightlyCheck = async (_f, ref) => {
    state.checks++
    return state.results[ref] ? { ok: true, output: '' } : { ok: false, output: `error against ${ref}` }
  }
  const writes = () => state.calls.filter((c) => !c.startsWith('GET'))
  return { state, fetchFn, check, writes }
}

const base = (w: ReturnType<typeof world>, over: Partial<NightlyOptions> = {}): NightlyOptions => ({
  fetch: w.fetchFn,
  check: w.check,
  compat,
  catalogue: catalogue(version('1.0.0', v1)),
  release: { tag: 'v2026.12.1' },
  main: { commit: 'abc' },
  issues: true,
  now: new Date('2026-12-17T03:30:00Z'),
  ...over,
})
const at = (days: number) => new Date(Date.parse('2026-12-17T03:30:00Z') + days * 86_400_000)

test('nightly: states come from the two checks', async () => {
  for (const [release, main, expected] of [
    [true, true, 'works'],
    [true, false, 'broken-main'],
    [false, true, 'broken-release'],
    [false, false, 'broken-release'],
  ] as const) {
    const w = world({ release, main })
    const { compat: out } = await nightly(base(w, { issues: false }))
    const e = out.extensions.hello
    assert.equal(e.state, expected)
    assert.equal(e.release.ok, release)
    assert.equal(e.release.output, release ? undefined : 'error against release')
  }
  assert.deepEqual((await nightly(base(world(), { issues: false }))).compat.release, { tag: 'v2026.12.1', level: 2 })
})

test('nightly: picks the version for the release level, or broken-release when none fits', async () => {
  const w = world()
  const two = catalogue(version('2.0.0', v2, '>=3'), version('1.0.0', v1, '>=1 <3'))
  assert.equal((await nightly(base(w, { catalogue: two, issues: false }))).compat.extensions.hello.version, '1.0.0')
  const none = catalogue(version('2.0.0', v2, '>=3'))
  const out = (await nightly(base(w, { catalogue: none, issues: false }))).compat.extensions.hello
  assert.equal(out.state, 'broken-release')
  assert.equal(out.release.output, 'No version declares the API level 2')
})

test('nightly: the same sha, tag and commit reuse the result', async () => {
  const w = world()
  const first = await nightly(base(w, { issues: false }))
  const before = { d: w.state.downloads, c: w.state.checks }
  const second = await nightly(base(w, { previous: first.compat, issues: false, now: at(1) }))
  assert.deepEqual({ d: w.state.downloads, c: w.state.checks }, before)
  assert.equal(second.compat.extensions.hello.state, 'works')
  await nightly(base(w, { previous: first.compat, issues: false, main: { commit: 'def' } }))
  assert.equal(w.state.downloads, before.d + 1)
})

test('nightly: the deprecation window', async () => {
  const w = world({ release: false, main: true })
  const day0 = await nightly(base(w, { issues: false }))
  assert.equal(day0.compat.extensions.hello.redSince, '2026-12-17T03:30:00Z')
  assert.equal(day0.compat.extensions.hello.hidden, false)
  const day31 = await nightly(base(w, { previous: day0.compat, issues: false, now: at(31) }))
  assert.equal(day31.compat.extensions.hello.hidden, true)
  assert.equal(day31.compat.extensions.hello.redSince, '2026-12-17T03:30:00Z')
  const day91 = await nightly(base(w, { previous: day31.compat, issues: false, now: at(91) }))
  assert.equal(day91.compat.extensions.hello, undefined)
  assert.deepEqual(day91.removed.removed.map((r) => [r.id, r.repo, r.version, r.reason, r.redSince]), [['hello', 'ann/exts', '1.0.0', 'unmaintained', '2026-12-17T03:30:00Z']])

  // The next run keeps the removed entry and does not check the removed version.
  const checks = w.state.checks
  const day92 = await nightly(base(w, { previous: day91.compat, previousRemoved: day91.removed, issues: false, now: at(92) }))
  assert.equal(w.state.checks, checks)
  assert.equal(day92.removed.removed.length, 1)

  // A newer version that works brings it back.
  w.state.results = { release: true, main: true }
  const back = await nightly(base(w, { catalogue: catalogue(version('2.0.0', v2), version('1.0.0', v1)), previous: day92.compat, previousRemoved: day92.removed, issues: false, now: at(93) }))
  assert.deepEqual(back.removed.removed, [])
  assert.equal(back.compat.extensions.hello.version, '2.0.0')
  assert.equal(back.compat.extensions.hello.redSince, null)
  assert.equal(back.compat.extensions.hello.hidden, false)
})

test('nightly: a broken-main night clears redSince', async () => {
  const w = world({ release: false, main: true })
  const red = await nightly(base(w, { issues: false }))
  w.state.results = { release: true, main: false }
  const out = await nightly(base(w, { previous: red.compat, issues: false, main: { commit: 'def' }, now: at(40) }))
  assert.equal(out.compat.extensions.hello.state, 'broken-main')
  assert.equal(out.compat.extensions.hello.redSince, null)
  assert.equal(out.compat.extensions.hello.hidden, false)
})

test('nightly: issues are opened once, adopted, commented on and closed', async () => {
  const w = world({ release: true, main: false })
  const first = await nightly(base(w))
  assert.equal(w.writes().filter((c) => c === 'POST /repos/ann/exts/issues').length, 1)
  assert.equal(first.compat.extensions.hello.issue?.number, 12)
  assert.equal(w.writes().length, 1)

  // Second red night, new commit so the check runs again: no new issue.
  await nightly(base(w, { previous: first.compat, main: { commit: 'def' }, now: at(1) }))
  assert.equal(w.writes().length, 1)

  // broken-main to broken-release adds one comment.
  w.state.results = { release: false, main: false }
  const worse = await nightly(base(w, { previous: first.compat, main: { commit: 'ghi' }, now: at(2) }))
  assert.deepEqual(w.writes().slice(1), ['POST /repos/ann/exts/issues/12/comments'])

  // The first green night comments and closes.
  w.state.results = { release: true, main: true }
  const green = await nightly(base(w, { previous: worse.compat, main: { commit: 'jkl' }, now: at(3) }))
  assert.deepEqual(w.writes().slice(2), ['POST /repos/ann/exts/issues/12/comments', 'PATCH /repos/ann/exts/issues/12'])
  assert.equal(green.compat.extensions.hello.issue, null)
})

test('nightly: an open issue with the prefix is adopted', async () => {
  const w = world({ release: false, main: true }, true)
  const out = await nightly(base(w))
  assert.equal(w.writes().length, 0)
  assert.equal(out.compat.extensions.hello.issue?.number, 7)
  assert.ok(w.state.calls.some((c) => c.includes('/search/issues?q=') && decodeURIComponent(c).includes('"[ultimate-extensions] hello "')))
})

test('nightly: issues false makes no write call; an API failure does not fail the run', async () => {
  const dry = world({ release: false, main: false })
  const out = await nightly(base(dry, { issues: false }))
  assert.equal(dry.writes().length, 0)
  assert.equal(out.compat.extensions.hello.issue, null)
  assert.ok(out.log.some((l) => l.includes('would open an issue')))

  const w = world({ release: false, main: false })
  const real = w.fetchFn
  const failing = (async (u: string, i?: RequestInit) => (String(u).includes('/issues') && i?.method === 'POST' ? new Response('no', { status: 410 }) : real(u, i))) as unknown as typeof fetch
  const failed = await nightly(base(w, { fetch: failing }))
  assert.equal(failed.compat.extensions.hello.state, 'broken-release')
  assert.ok(failed.log.some((l) => l.includes('410')))
})

test('crawl: a listed release stays listed after pinned changes; removed versions stay out', async () => {
  const good = tarball('hello', '1.0.0')
  const old = tarball('hello', '0.9.0')
  const newer = tarball('hello', '1.1.0')
  const blobsByUrl = new Map<string, Buffer>()
  const mk = (b: Buffer, v: string) => {
    const url = `https://dl/${v}`
    blobsByUrl.set(url, b)
    return { name: `hello-${v}.tar.gz`, size: b.length, download_count: 0, browser_download_url: url, digest: `sha256:${sha(b)}` }
  }
  const rel = (v: string, at: string, b: Buffer) => ({ tag_name: `hello/v${v}`, draft: false, prerelease: false, published_at: at, assets: [mk(b, v)] })
  const repo = { full_name: 'ann/exts', fork: false, archived: false, owner: { login: 'ann' }, license: null }
  const releases = [rel('1.1.0', '2026-12-12T00:00:00Z', newer), rel('1.0.0', '2026-12-10T00:00:00Z', good), rel('0.9.0', '2026-12-01T00:00:00Z', old)]
  let downloads = 0
  const fakeFetch = (async (url: string) => {
    const u = String(url)
    if (u.includes('/search/repositories')) return new Response(JSON.stringify({ items: [repo] }))
    if (u.includes('/releases')) return new Response(JSON.stringify(releases))
    if (u.includes('/attestations/')) return new Response('none', { status: 404 })
    downloads++
    return new Response(blobsByUrl.get(u)!)
  }) as unknown as typeof fetch
  let checks = 0
  const check = async () => (checks++, { ok: true, output: '' })
  const opts = { fetch: fakeFetch, check, compat: { levels: [{ level: 1, from: 'v2026.12.0' }], pinned: 'v2026.12.1' }, blocked: { blocked: [] }, builtins: [], now: new Date('2026-12-16T12:00:00Z') }
  const first = await crawl(opts)
  const checkedAgainst = (r: typeof first) => r.catalogue.extensions[0].versions.map((v) => `${v.version}@${v.checkedAgainst}`)
  assert.deepEqual(checkedAgainst(first), ['1.1.0@v2026.12.1', '1.0.0@v2026.12.1', '0.9.0@v2026.12.1'])

  const before = { downloads, checks }
  const second = await crawl({ ...opts, compat: { ...opts.compat, pinned: 'v2026.12.2' }, previous: first.report })
  assert.deepEqual({ downloads, checks }, before)
  assert.deepEqual(checkedAgainst(second), checkedAgainst(first))

  const third = await crawl({ ...opts, removed: { removed: [{ id: 'hello', repo: 'ann/exts', version: '1.0.0' }] } })
  assert.deepEqual(third.catalogue.extensions[0].versions.map((v) => v.version), ['1.1.0'])
})
