import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { inspectArchive } from '../src/archive.ts'
import { type CheckFn, crawl } from '../src/crawl.ts'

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
  const repoB = { full_name: 'bob/copy', fork: false, archived: false, owner: { login: 'bob' }, license: null }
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
  const fakeFetch = (async (url: string) => {
    const u = String(url)
    const json = (body: unknown) => new Response(JSON.stringify(body))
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
  const opts = { fetch: fakeFetch, check, compat, blocked: { repos: [], owners: [], ids: [] }, builtins: ['agent'], now: new Date('2026-12-16T12:00:00.000Z') }
  const first = await crawl(opts)

  assert.deepEqual(first.catalogue, {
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
          { version: '1.0.0', tag: 'hello/v1.0.0', sdk: '>=1', url: 'https://dl/hello-1.0.0.tar.gz/' + sha(good).slice(0, 6), sha256: sha(good), size: good.length, publishedAt: '2026-12-10T00:00:00Z', checkedAgainst: 'v2026.12.1' },
          { version: '0.9.0', tag: 'hello/v0.9.0', sdk: '>=1', url: 'https://dl/hello-0.9.0.tar.gz/' + sha(old).slice(0, 6), sha256: sha(old), size: old.length, publishedAt: '2026-12-01T00:00:00Z', checkedAgainst: 'v2026.12.1' },
        ],
      },
    ],
  })
  assert.deepEqual(first.stats, { generatedAt: '2026-12-16T12:00:00Z', extensions: { hello: { downloads: 7, versions: { '1.0.0': 5, '0.9.0': 2 } } } })

  const status = (tag: string, repo = 'ann/exts') => first.report.releases.find((r) => r.tag === tag && r.repo === repo)!
  assert.equal(status('hello/v1.0.0').status, 'listed')
  assert.match(status('broken/v2.0.0').reasons.join(), /check-extension failed: type error/)
  assert.match(status('agent/v1.0.0').reasons.join(), /built-in/)
  assert.match(status('v1.0.0', 'bob/copy').reasons.join(), /already listed by ann\/exts/)
  assert.match(status('nightly').reasons.join(), /tag is not/)
  assert.equal(first.report.releases.some((r) => r.repo === 'eve/fork' || r.tag === 'hello/v1.1.0'), false)

  // Second run reuses the report: no downloads, no checks.
  const before = { downloads, checks: checked.length }
  const second = await crawl({ ...opts, previous: first.report })
  assert.deepEqual({ downloads, checks: checked.length }, before)
  assert.deepEqual(second.catalogue, first.catalogue)
})
