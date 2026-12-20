import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { crawl } from '../src/crawl.ts'
import { type CompatibilityCheck, type CompatibilityOptions, type CompatFile, compatibility } from '../src/compatibility.ts'

const scratch = mkdtempSync(join(tmpdir(), 'compatibility-test-'))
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

const compat = { levels: [{ level: 1, from: 'v2026.12.0' }, { level: 2, from: 'v2026.12.1' }], pinned: 'v2026.12.1' }
const v1 = tarball('hello', '1.0.0')
const v2 = tarball('hello', '2.0.0')
const version = (n: string, b: Buffer, sdk = '>=1') => ({ version: n, tag: `hello/v${n}`, sdk, url: `https://dl/${n}`, sha256: sha(b), size: b.length })
const blobs: Record<string, Buffer> = { 'https://dl/1.0.0': v1, 'https://dl/2.0.0': v2 }
const catalogue = (...versions: ReturnType<typeof version>[]) => ({ extensions: [{ id: 'hello', repo: 'ann/exts', versions }] })

function world(ok = true, searchHit = false) {
  const state = { downloads: 0, checks: 0, ok, searchHit, calls: [] as string[] }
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
  const check: CompatibilityCheck = async () => {
    state.checks++
    return state.ok ? { ok: true, output: '' } : { ok: false, output: 'error against release' }
  }
  const writes = () => state.calls.filter((c) => !c.startsWith('GET'))
  return { state, fetchFn, check, writes }
}

const base = (w: ReturnType<typeof world>, over: Partial<CompatibilityOptions> = {}): CompatibilityOptions => ({
  fetch: w.fetchFn,
  check: w.check,
  compat,
  catalogue: catalogue(version('1.0.0', v1)),
  release: { tag: 'v2026.12.1' },
  issues: true,
  now: new Date('2026-12-17T03:30:00Z'),
  ...over,
})
const at = (days: number) => new Date(Date.parse('2026-12-17T03:30:00Z') + days * 86_400_000)

test('compatibility: the state comes from the release check', async () => {
  for (const ok of [true, false]) {
    const { compat: out } = await compatibility(base(world(ok), { issues: false }))
    const e = out.extensions.hello
    assert.equal(e.state, ok ? 'works' : 'broken-release')
    assert.equal(e.release.output, ok ? undefined : 'error against release')
    assert.equal('main' in e, false)
  }
  const out = (await compatibility(base(world(), { issues: false }))).compat
  assert.deepEqual(out.release, { tag: 'v2026.12.1', level: 2 })
  assert.equal('main' in out, false)
})

test('compatibility: picks the version for the release level, or broken-release when none fits', async () => {
  const w = world()
  const two = catalogue(version('2.0.0', v2, '>=3'), version('1.0.0', v1, '>=1 <3'))
  assert.equal((await compatibility(base(w, { catalogue: two, issues: false }))).compat.extensions.hello.version, '1.0.0')
  const none = catalogue(version('2.0.0', v2, '>=3'))
  const out = (await compatibility(base(w, { catalogue: none, issues: false }))).compat.extensions.hello
  assert.equal(out.state, 'broken-release')
  assert.equal(out.release.output, 'No version declares the API level 2')
})

const nextRelease = { compat: { ...compat, levels: [...compat.levels, { level: 2, from: 'v2026.12.2' }] }, release: { tag: 'v2026.12.2' } }

test('compatibility: the same sha and tag reuse the result; a new release checks again', async () => {
  const w = world()
  const first = await compatibility(base(w, { issues: false }))
  const before = { d: w.state.downloads, c: w.state.checks }
  const second = await compatibility(base(w, { previous: first.compat, issues: false, now: at(7) }))
  assert.deepEqual({ d: w.state.downloads, c: w.state.checks }, before)
  assert.equal(second.compat.extensions.hello.state, 'works')
  await compatibility(base(w, { ...nextRelease, previous: first.compat, issues: false }))
  assert.equal(w.state.downloads, before.d + 1)
})

test('compatibility: the deprecation window counts days from the first red result', async () => {
  const w = world(false)
  const day0 = await compatibility(base(w, { issues: false }))
  assert.equal(day0.compat.extensions.hello.redSince, '2026-12-17T03:30:00Z')
  assert.equal(day0.compat.extensions.hello.hidden, false)
  // Weekly runs: the run on day 28 is not hidden yet, the run on day 35 is.
  const day28 = await compatibility(base(w, { previous: day0.compat, issues: false, now: at(28) }))
  assert.equal(day28.compat.extensions.hello.hidden, false)
  const day35 = await compatibility(base(w, { previous: day28.compat, issues: false, now: at(35) }))
  assert.equal(day35.compat.extensions.hello.hidden, true)
  assert.equal(day35.compat.extensions.hello.redSince, '2026-12-17T03:30:00Z')
  const day91 = await compatibility(base(w, { previous: day35.compat, issues: false, now: at(91) }))
  assert.equal(day91.compat.extensions.hello, undefined)
  assert.deepEqual(day91.removed.removed.map((r) => [r.id, r.repo, r.version, r.reason, r.redSince]), [['hello', 'ann/exts', '1.0.0', 'unmaintained', '2026-12-17T03:30:00Z']])

  // The next run keeps the removed entry and does not check the removed version.
  const checks = w.state.checks
  const day98 = await compatibility(base(w, { previous: day91.compat, previousRemoved: day91.removed, issues: false, now: at(98) }))
  assert.equal(w.state.checks, checks)
  assert.equal(day98.removed.removed.length, 1)

  // A newer version that works brings it back.
  w.state.ok = true
  const back = await compatibility(base(w, { catalogue: catalogue(version('2.0.0', v2), version('1.0.0', v1)), previous: day98.compat, previousRemoved: day98.removed, issues: false, now: at(99) }))
  assert.deepEqual(back.removed.removed, [])
  assert.equal(back.compat.extensions.hello.version, '2.0.0')
  assert.equal(back.compat.extensions.hello.redSince, null)
  assert.equal(back.compat.extensions.hello.hidden, false)
})

test('compatibility: an old compat.json with broken-main and main fields reads as works', async () => {
  const w = world()
  const first = await compatibility(base(w, { issues: false }))
  const e = first.compat.extensions.hello
  const old = {
    ...first.compat,
    main: { commit: 'abc', level: 2 },
    extensions: { hello: { ...e, state: 'broken-main', main: { ok: false, output: 'x' }, issue: { repo: 'ann/exts', number: 12, url: 'u' } } },
  } as unknown as CompatFile
  const checks = w.state.checks
  const out = await compatibility(base(w, { previous: old, now: at(7) }))
  assert.equal(w.state.checks, checks)
  assert.equal(out.compat.extensions.hello.state, 'works')
  assert.equal('main' in out.compat.extensions.hello, false)
  // The issue the main check opened is closed.
  assert.deepEqual(w.writes(), ['POST /repos/ann/exts/issues/12/comments', 'PATCH /repos/ann/exts/issues/12'])
})

test('compatibility: issues are opened once, adopted and closed', async () => {
  const w = world(false)
  const first = await compatibility(base(w))
  assert.equal(w.writes().filter((c) => c === 'POST /repos/ann/exts/issues').length, 1)
  assert.equal(first.compat.extensions.hello.issue?.number, 12)
  assert.equal(w.writes().length, 1)

  // Second red run on a new release, so the check runs again: no new issue.
  const second = await compatibility(base(w, { ...nextRelease, previous: first.compat, now: at(7) }))
  assert.equal(w.writes().length, 1)

  // The first green run comments and closes.
  w.state.ok = true
  const green = await compatibility(base(w, { previous: second.compat, now: at(14) }))
  assert.deepEqual(w.writes().slice(1), ['POST /repos/ann/exts/issues/12/comments', 'PATCH /repos/ann/exts/issues/12'])
  assert.equal(green.compat.extensions.hello.issue, null)
})

test('compatibility: an open issue with the prefix is adopted', async () => {
  const w = world(false, true)
  const out = await compatibility(base(w))
  assert.equal(w.writes().length, 0)
  assert.equal(out.compat.extensions.hello.issue?.number, 7)
  assert.ok(w.state.calls.some((c) => c.includes('/search/issues?q=') && decodeURIComponent(c).includes('"[ultimate-extensions] hello "')))
})

test('compatibility: issues false makes no write call; an API failure does not fail the run', async () => {
  const dry = world(false)
  const out = await compatibility(base(dry, { issues: false }))
  assert.equal(dry.writes().length, 0)
  assert.equal(out.compat.extensions.hello.issue, null)
  assert.ok(out.log.some((l) => l.includes('would open an issue')))

  const w = world(false)
  const real = w.fetchFn
  const failing = (async (u: string, i?: RequestInit) => (String(u).includes('/issues') && i?.method === 'POST' ? new Response('no', { status: 410 }) : real(u, i))) as unknown as typeof fetch
  const failed = await compatibility(base(w, { fetch: failing }))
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
  const repo = { full_name: 'ann/exts', fork: false, archived: false, owner: { login: 'ann' }, license: { spdx_id: 'MIT' } }
  const releases = [rel('1.1.0', '2026-12-12T00:00:00Z', newer), rel('1.0.0', '2026-12-10T00:00:00Z', good), rel('0.9.0', '2026-12-01T00:00:00Z', old)]
  let downloads = 0
  const fakeFetch = (async (url: string) => {
    const u = String(url)
    if (u.includes('/search/repositories')) return new Response(JSON.stringify({ items: [repo] }))
    if (u.includes('/git/trees/')) return new Response(JSON.stringify({ truncated: false, tree: [{ path: 'hello/server.ts', type: 'blob' }] }))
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

test('compatibility: a fork listing is skipped', async () => {
  const w = world()
  const fork = { ...version('1.0.0', v1), fork: 'ann/ultimate' }
  const out = await compatibility(base(w, { catalogue: { extensions: [{ id: 'hello', repo: 'ann/exts', versions: [fork] }] } }))
  assert.equal(w.state.checks, 0)
  assert.equal(w.state.downloads, 0)
  assert.deepEqual(out.compat.extensions, {})
  assert.deepEqual(w.writes(), [])
  assert.ok(out.log.includes('hello: built for ann/ultimate, not checked.'))
})
