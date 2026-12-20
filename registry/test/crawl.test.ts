import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { inspectArchive } from '../src/archive.ts'
import { type CheckFn, crawl, parseBlocked } from '../src/crawl.ts'

const scratch = mkdtempSync(join(tmpdir(), 'registry-test-'))

function tarball(name: string, files: Record<string, string>): Buffer {
  const dir = mkdtempSync(join(scratch, 'src-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  const file = join(scratch, `${name}-${Math.random().toString(36).slice(2)}.tar.gz`)
  execFileSync('tar', ['-czf', file, '-C', dir, '.'])
  return readFileSync(file)
}

test('unsafe archives are rejected', async () => {
  const link = join(scratch, 'link.tar.gz')
  const dir = mkdtempSync(join(scratch, 'l-'))
  mkdirSync(join(dir, 'x'))
  symlinkSync('/etc', join(dir, 'x', 'out'))
  execFileSync('tar', ['-czf', link, '-C', dir, 'x'])
  assert.match((await inspectArchive(link))[0], /Link or special file/)

  const abs = join(scratch, 'abs.tar.gz')
  writeFileSync(join(scratch, 'f.txt'), 'x')
  execFileSync('tar', ['-czPf', abs, join(scratch, 'f.txt')])
  assert.ok((await inspectArchive(abs)).some((r) => /Absolute path/.test(r)))

  const dots = join(scratch, 'dots.tar.gz')
  mkdirSync(join(scratch, 'a', 'b'), { recursive: true })
  execFileSync('tar', ['-czPf', dots, '-C', join(scratch, 'a', 'b'), '../../f.txt'])
  assert.ok((await inspectArchive(dots)).some((r) => /\.\./.test(r)))

  assert.match((await inspectArchive(join(scratch, 'f.txt')))[0], /cannot be read/)

  const ok = join(scratch, 'ok.tar.gz')
  execFileSync('tar', ['-czf', ok, '-C', dir, '--exclude=x/out', 'x'])
  assert.deepEqual(await inspectArchive(ok), [])
})

const manifest = (over: object = {}) =>
  JSON.stringify({
    id: 'hello',
    name: 'Hello',
    description: 'Says hello inside Ultimate for testing.',
    version: '1.0.0',
    sdk: '>=1',
    category: 'workflow',
    screenshots: ['shot.png'],
    ...over,
  })
const folder = (id: string, m: string) => ({ [`${id}/ultimate.json`]: m, [`${id}/README.md`]: '# hi', [`${id}/server.ts`]: 'export {}' })

test('crawl: mocked GitHub gives the exact v1.json shape', async () => {
  const good = tarball('good', folder('hello', manifest()))
  const old = tarball('old', folder('hello', manifest({ version: '0.9.0' })))
  const dup = tarball('dup', folder('hello', manifest()))
  const bad = tarball('bad', folder('broken', manifest({ id: 'broken', version: '2.0.0' })))
  const builtin = tarball('b', folder('agent', manifest({ id: 'agent', version: '1.0.0' })))
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
  const blobs = new Map<string, Buffer>()
  const mk = (name: string, b: Buffer, n: number) => {
    const a = {
      name,
      size: b.length,
      download_count: n,
      browser_download_url: `https://dl/${name}/${sha(b).slice(0, 6)}`,
      digest: `sha256:${sha(b)}`,
    }
    blobs.set(a.browser_download_url, b)
    return a
  }
  const rel = (tag: string, at: string, assets: object[], extra = {}) => ({ tag_name: tag, draft: false, prerelease: false, published_at: at, assets, ...extra })
  const repoA = { full_name: 'ann/exts', fork: false, archived: false, owner: { login: 'ann' }, license: { spdx_id: 'MIT' } }
  const repoB = { full_name: 'bob/copy', fork: false, archived: false, owner: { login: 'Bob' }, license: { spdx_id: 'Apache-2.0' } }
  const fork = { ...repoA, full_name: 'eve/fork', fork: true }
  const releases: Record<string, object[]> = {
    'ann/exts': [
      rel('hello/v1.0.0', '2026-12-10T00:00:00Z', [mk('hello-1.0.0.tar.gz', good, 5)]),
      rel('hello/v0.9.0', '2026-12-01T00:00:00Z', [mk('hello-0.9.0.tar.gz', old, 2)]),
      rel('hello/v1.1.0', '2026-12-11T00:00:00Z', [], { draft: true }),
      rel('hello/v1.2.0', '2026-12-12T00:00:00Z', [], { prerelease: true }),
      rel('broken/v2.0.0', '2026-12-05T00:00:00Z', [mk('broken-2.0.0.tar.gz', bad, 0)]),
      rel('agent/v1.0.0', '2026-12-06T00:00:00Z', [mk('agent-1.0.0.tar.gz', builtin, 0)]),
      rel('nightly', '2026-12-06T00:00:00Z', []),
    ],
    'bob/copy': [rel('v1.0.0', '2026-12-12T00:00:00Z', [mk('hello-1.0.0.tar.gz', dup, 1)])],
  }
  let downloads = 0
  let statsStatus = 200
  const attestationCalls: string[] = []
  const fakeFetch = (async (url: string) => {
    const u = String(url)
    const json = (body: unknown) => new Response(JSON.stringify(body))
    if (u.endsWith('/stats')) {
      return statsStatus === 200
        ? json({ extensions: { hello: { installs: 7, installs30d: 3 }, unused: { installs: 0, installs30d: 0 } } })
        : new Response('boom', { status: statsStatus })
    }
    const att = /\/repos\/(.+)\/attestations\/sha256:(.+)$/.exec(u)
    if (att) {
      if (att[1] === 'ann/exts') attestationCalls.push(att[2])
      if (att[2] === sha(good)) return json({ attestations: [{ bundle: {} }] })
      if (att[2] === sha(old)) return new Response('none', { status: 404 })
      return new Response('error', { status: 500 })
    }
    if (/\/repos\/ann\/exts\/git\/trees\//.test(u))
      return json({ truncated: false, tree: ['hello', 'broken', 'agent'].flatMap((d) => [{ path: `${d}/server.ts`, type: 'blob' }, { path: `${d}/README.md`, type: 'blob' }]) })
    if (u.includes('/search/repositories')) return json({ items: [repoB, fork, repoA, { ...repoA, full_name: 'z/old', archived: true }] })
    const m = /\/repos\/(.+)\/releases/.exec(u)
    if (m) return json(releases[m[1]] ?? [])
    downloads++
    return new Response(blobs.get(u)!)
  }) as unknown as typeof fetch
  const checked: string[] = []
  const check: CheckFn = async (f) => {
    checked.push(f)
    return f.endsWith('/broken') ? { ok: false, output: 'type error' } : { ok: true, output: '' }
  }
  const compat = { levels: [{ level: 1, from: 'v2026.12.0' }], pinned: 'v2026.12.1' }
  const opts = { fetch: fakeFetch, check, compat, blocked: { blocked: [] }, installsUrl: 'https://installs.test', builtins: ['agent'], now: new Date('2026-12-16T12:00:00.000Z') }
  const first = await crawl(opts)

  // bob/copy lists the same id later: it lists as "bob-hello" and keeps the folder "hello" in its archive.
  const clash = first.catalogue.extensions.find((e) => e.id === 'bob-hello')!
  assert.deepEqual([clash.folder, clash.repo, clash.path, clash.license, clash.versions[0].tag], ['hello', 'bob/copy', '', 'Apache-2.0', 'v1.0.0'])
  assert.equal(first.catalogue.extensions.find((e) => e.id === 'hello')!.repo, 'ann/exts')
  assert.equal('folder' in first.catalogue.extensions.find((e) => e.id === 'hello')!, false)
  assert.deepEqual(Object.keys(first.stats.extensions).sort(), ['bob-hello', 'hello'])
  assert.deepEqual({ ...first.catalogue, extensions: first.catalogue.extensions.filter((e) => e.id === 'hello') }, {
    schema: 1,
    generatedAt: '2026-12-16T12:00:00Z',
    compat,
    extensions: [
      {
        id: 'hello',
        name: 'Hello',
        description: 'Says hello inside Ultimate for testing.',
        category: 'workflow',
        author: { login: 'ann', url: 'https://github.com/ann' },
        repo: 'ann/exts',
        path: 'hello',
        license: 'MIT',
        requires: [],
        permissions: [],
        screenshots: ['https://raw.githubusercontent.com/ann/exts/hello/v1.0.0/hello/shot.png'],
        readme: 'https://raw.githubusercontent.com/ann/exts/hello/v1.0.0/hello/README.md',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-10T00:00:00Z',
        latest: '1.0.0',
        versions: [
          { version: '1.0.0', tag: 'hello/v1.0.0', sdk: '>=1', url: 'https://dl/hello-1.0.0.tar.gz/' + sha(good).slice(0, 6), sha256: sha(good), size: good.length, publishedAt: '2026-12-10T00:00:00Z', checkedAgainst: 'v2026.12.1', attested: true },
          { version: '0.9.0', tag: 'hello/v0.9.0', sdk: '>=1', url: 'https://dl/hello-0.9.0.tar.gz/' + sha(old).slice(0, 6), sha256: sha(old), size: old.length, publishedAt: '2026-12-01T00:00:00Z', checkedAgainst: 'v2026.12.1', attested: false },
        ],
      },
    ],
  })
  assert.deepEqual(first.stats.extensions.hello, { downloads: 7, versions: { '1.0.0': 5, '0.9.0': 2 }, installs: 7, installs30d: 3 })

  const status = (tag: string, repo = 'ann/exts') => first.report.releases.find((r) => r.tag === tag && r.repo === repo)!
  assert.equal(status('hello/v1.0.0').status, 'listed')
  assert.match(status('broken/v2.0.0').reasons.join(), /check-extension failed: type error/)
  assert.match(status('agent/v1.0.0').reasons.join(), /built-in/)
  assert.equal(status('v1.0.0', 'bob/copy').status, 'listed')
  assert.equal(status('v1.0.0', 'bob/copy').id, 'bob-hello')
  assert.match(status('nightly').reasons.join(), /tag is not/)
  assert.equal(first.report.releases.some((r) => r.repo === 'eve/fork' || r.tag === 'hello/v1.1.0'), false)

  assert.deepEqual(first.blocked, { generatedAt: '2026-12-16T12:00:00Z', blocked: [] })
  // An attestation error leaves the field out of the report entry.
  assert.equal('attested' in status('agent/v1.0.0'), false)

  // Second run reuses the report: no downloads, no checks, no new attestation lookups.
  // A failing counter leaves the install fields out and does not fail the crawl.
  const before = { downloads, checks: checked.length }
  const asked = attestationCalls.filter((h) => h === sha(good) || h === sha(old)).length
  assert.equal(asked, 2)
  statsStatus = 500
  const second = await crawl({ ...opts, previous: first.report })
  assert.deepEqual({ downloads, checks: checked.length }, before)
  assert.equal(attestationCalls.filter((h) => h === sha(good) || h === sha(old)).length, asked)
  assert.deepEqual(second.catalogue, first.catalogue)
  assert.deepEqual(second.stats.extensions.hello, { downloads: 7, versions: { '1.0.0': 5, '0.9.0': 2 } })

  // Block list: id, repo with other case, owner. Each names its reason.
  const entry = (type: 'id' | 'repo' | 'owner', value: string, reason: 'malware' | 'license' | 'request') => ({ type, value, reason, note: 'n', blockedAt: '2026-12-16' })
  const run = (...blocked: ReturnType<typeof entry>[]) => crawl({ ...opts, blocked: { blocked } })
  const byId = await run(entry('id', 'hello', 'malware'))
  assert.equal(byId.catalogue.extensions.length, 0)
  assert.match(byId.report.releases.find((r) => r.repo === 'bob/copy')!.reasons.join(), /id "hello" is blocked/)
  assert.match(byId.report.releases.find((r) => r.tag === 'hello/v1.0.0')!.reasons.join(), /id "hello" is blocked \(malware\)/)
  const byRepo = await run(entry('repo', 'ANN/Exts', 'license'))
  // With ann blocked, bob/copy is the first to list "hello": it keeps the bare id.
  assert.deepEqual(byRepo.catalogue.extensions.map((e) => [e.id, e.repo]), [['hello', 'bob/copy']])
  assert.match(byRepo.report.releases.find((r) => r.tag === 'hello/v1.0.0')!.reasons.join(), /blocked \(license\)/)
  const byOwner = await run(entry('owner', 'ANN', 'request'))
  assert.match(byOwner.report.releases.find((r) => r.tag === 'hello/v1.0.0')!.reasons.join(), /owner "ANN" is blocked \(request\)/)
  assert.equal(byOwner.blocked.blocked.length, 1)
  assert.equal(byOwner.blocked.generatedAt, '2026-12-16T12:00:00Z')
})

test('blocked.json source is validated', () => {
  const ok = { type: 'id', value: 'x', reason: 'malware', note: 'n', blockedAt: '2026-12-16' }
  assert.equal(parseBlocked({ blocked: [ok] }).blocked.length, 1)
  assert.throws(() => parseBlocked({ blocked: [{ ...ok, reason: 'spam' }] }), /unknown reason "spam"/)
  assert.throws(() => parseBlocked({ blocked: [{ ...ok, type: 'url' }] }), /unknown type/)
  assert.throws(() => parseBlocked({ blocked: [{ ...ok, note: undefined }] }), /"note" is missing/)
  assert.throws(() => parseBlocked({ blocked: [{ ...ok, blockedAt: undefined }] }), /"blockedAt" is missing/)
})

test('crawl: a release with "fork" is not type-checked and follows the fork rule', async () => {
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
  const forkOf = (over: object = {}) => ({ private: false, fork: true, owner: { login: 'Ann' }, source: { full_name: 'hazat/ULTIMATE' }, ...over })
  const forks: Record<string, object | undefined> = {
    'ann/ultimate': forkOf(),
    'bob/ultimate': forkOf({ owner: { login: 'bob' } }),
    'ann/plain': forkOf({ fork: false, source: undefined }),
    'ann/other': forkOf({ source: undefined, parent: { full_name: 'other/x' } }),
    'ann/secret': forkOf({ private: true }),
  }
  const run = async (fork: string | undefined, previous?: { releases: any[] }, state = { apiCalls: 0 }) => {
    const bytes = tarball('f', folder('hello', manifest(fork ? { fork } : {})))
    const asset = { name: 'hello-1.0.0.tar.gz', size: bytes.length, download_count: 1, browser_download_url: 'https://dl/f', digest: `sha256:${sha(bytes)}` }
    const repo = { full_name: 'ann/exts', fork: false, archived: false, owner: { login: 'ann' }, license: { spdx_id: 'MIT' } }
    const fakeFetch = (async (url: string) => {
      const u = String(url)
      const json = (body: unknown) => new Response(JSON.stringify(body))
      const forkRepo = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)$/.exec(u)
      if (forkRepo) {
        state.apiCalls++
        const body = forks[forkRepo[1]]
        return body ? json(body) : new Response('missing', { status: 404 })
      }
      if (/\/git\/trees\//.test(u)) return json({ truncated: false, tree: ['server.ts', 'README.md'].map((f) => ({ path: `hello/${f}`, type: 'blob' })) })
      if (u.includes('/search/repositories')) return json({ items: [repo] })
      if (u.includes('/attestations/')) return new Response('none', { status: 404 })
      if (/\/releases/.test(u)) return json([{ tag_name: 'hello/v1.0.0', draft: false, prerelease: false, published_at: '2026-12-10T00:00:00Z', assets: [asset] }])
      return new Response(bytes)
    }) as unknown as typeof fetch
    let checks = 0
    const check: CheckFn = async () => (checks++, { ok: true, output: '' })
    const compat = { levels: [{ level: 1, from: 'v2026.12.0' }], pinned: 'v2026.12.1' }
    const result = await crawl({ fetch: fakeFetch, check, compat, blocked: { blocked: [] }, builtins: [], previous, now: new Date('2026-12-16T12:00:00.000Z') })
    return { result, checks, release: result.report.releases[0] }
  }

  const ok = await run('ann/ultimate')
  assert.equal(ok.release.status, 'listed')
  assert.equal(ok.checks, 0)
  assert.equal(ok.release.checkedAgainst, null)
  const ext = ok.result.catalogue.extensions[0]
  assert.equal(ext.fork, 'ann/ultimate')
  assert.equal(ext.versions[0].fork, 'ann/ultimate')
  assert.equal(ext.versions[0].checkedAgainst, null)

  const wrong: [string, RegExp][] = [
    ['bob/ultimate', /must belong to the GitHub account ann/],
    ['ann/plain', /not a fork of HazAT\/ultimate/],
    ['ann/other', /not a fork of HazAT\/ultimate/],
    ['ann/secret', /does not exist or is private/],
    ['ann/missing', /does not exist or is private/],
  ]
  for (const [fork, reason] of wrong) {
    const r = await run(fork)
    assert.equal(r.release.status, 'rejected', fork)
    assert.match(r.release.reasons.join(), reason, fork)
    assert.equal(r.checks, 0, fork)
    assert.equal(r.result.catalogue.extensions.length, 0, fork)
  }

  // A cached listed fork release stays listed without a check. The fork rule runs again: a private fork is caught.
  const state = { apiCalls: 0 }
  const again = await run('ann/ultimate', ok.result.report, state)
  assert.equal(again.release.status, 'listed')
  assert.equal(again.checks, 0)
  assert.equal(state.apiCalls, 1)
  forks['ann/ultimate'] = forkOf({ private: true })
  assert.equal((await run('ann/ultimate', ok.result.report)).release.status, 'rejected')
  forks['ann/ultimate'] = forkOf()

  // No field: the check runs as before.
  const plain = await run(undefined)
  assert.equal(plain.checks, 1)
  assert.equal(plain.release.checkedAgainst, 'v2026.12.1')
  assert.equal('fork' in plain.result.catalogue.extensions[0], false)
})
