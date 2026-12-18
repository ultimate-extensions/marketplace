import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { crawl } from '../src/crawl.ts'
import { detectPermissions, inferManifest, readmeText } from '../src/infer.ts'
import { findFolder, licenseOf } from '../src/source.ts'

const fixture = (name: string): string[] => JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')).paths

test('findFolder: the three places, dotfiles repos and two matches', () => {
  const dotfiles = fixture('tree-megalithic--dotfiles.json')
  assert.deepEqual(findFolder(dotfiles, 'tidewave'), { path: 'home/.ultimate/extensions/tidewave' })
  assert.deepEqual(findFolder(dotfiles, 'fleet'), { path: '.ultimate/extensions/fleet' })
  assert.deepEqual(findFolder(fixture('tree-angeloocana--angeloocana.json'), 'live-release'), { path: '.ultimate/extensions/live-release' })
  assert.deepEqual(findFolder(['hello/server.ts'], 'hello'), { path: 'hello' })
  assert.deepEqual(findFolder(['extensions/hello/web.solid.tsx'], 'hello'), { path: 'extensions/hello' })
  // Not one of the three places, or no server.ts / web.solid.tsx at the folder's top.
  assert.match((findFolder(['src/hello/server.ts', 'hello/lib/server.ts', 'hello/README.md'], 'hello') as { reason: string }).reason, /No folder "hello"/)
  const two = findFolder(['.ultimate/extensions/hello/server.ts', 'home/.ultimate/extensions/hello/web.solid.tsx', 'hello/README.md'], 'hello')
  assert.match((two as { reason: string }).reason, /More than one folder "hello" matches \(\.ultimate\/extensions\/hello, home\/\.ultimate\/extensions\/hello\)/)
})

test('licenseOf: the manifest wins, NOASSERTION and none give null', () => {
  assert.equal(licenseOf('MIT', null), 'MIT')
  assert.equal(licenseOf(undefined, { spdx_id: 'GPL-3.0' }), 'GPL-3.0')
  assert.equal(licenseOf(undefined, { spdx_id: 'NOASSERTION' }), null)
  assert.equal(licenseOf(undefined, null), null)
})

test('readmeText and detectPermissions', () => {
  assert.deepEqual(readmeText('# Live release\n\nShows a [release card](x) in `@ultimate`. More text.\n'), { name: 'Live release', description: 'Shows a release card in @ultimate.' })
  assert.deepEqual(readmeText('Shows a card for each landing and marks it live only after both pages serve that commit.\n'), {
    name: undefined,
    description: 'Shows a card for each landing and marks it live only after both pages serve that commit.',
  })
  assert.equal(readmeText('# X\n\n```sh\nrun\n```\n\n' + 'word '.repeat(60)).description!.length <= 140, true)
  assert.deepEqual(
    detectPermissions(`import { spawn } from 'node:child_process'\nimport { readFile } from 'node:fs/promises'\nawait fetch(u)\nreadSecret(home, 'GITHUB_TOKEN')\ncompleteSimple(m)`),
    ['network', 'shell', 'files', 'models', 'secrets:GITHUB_TOKEN'],
  )
  assert.deepEqual(detectPermissions('export const x = 1'), [])
})

test('inferManifest: from the folder, the tag and the README', () => {
  const dir = mkdtempSync(join(tmpdir(), 'infer-'))
  writeFileSync(join(dir, 'README.md'), 'Shows a release card in @ultimate for each master landing and marks it live only after both home pages serve that commit.\n')
  writeFileSync(join(dir, 'server.ts'), "export async function x() { await fetch('https://a') }")
  writeFileSync(join(dir, 'screenshot.png'), '')
  assert.deepEqual(inferManifest(dir, 'live-release', '1.2.3', 2), {
    id: 'live-release',
    name: 'Live release',
    description: 'Shows a release card in @ultimate for each master landing and marks it live only after both home pages serve that commit.',
    version: '1.2.3',
    sdk: '>=2',
    category: 'workflow',
    permissions: ['network'],
    screenshots: ['screenshot.png'],
  })
})

// One mocked GitHub: a dotfiles repo with no ultimate.json, a repo with no license, a repo with two matching folders.
test('crawl: dotfiles path, no ultimate.json, no license, two folders', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'sources-'))
  const tarball = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(scratch, 'src-'))
    for (const [p, text] of Object.entries(files)) {
      mkdirSync(join(dir, p, '..'), { recursive: true })
      writeFileSync(join(dir, p), text)
    }
    const file = join(scratch, `${Math.random().toString(36).slice(2)}.tar.gz`)
    execFileSync('tar', ['-czf', file, '-C', dir, '.'])
    return readFileSync(file)
  }
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
  const blobs = new Map<string, Buffer>()
  const asset = (name: string, b: Buffer) => {
    const a = { name, size: b.length, download_count: 1, browser_download_url: `https://dl/${name}/${sha(b).slice(0, 6)}`, digest: `sha256:${sha(b)}` }
    blobs.set(a.browser_download_url, b)
    return a
  }
  const tidewave = tarball({ 'tidewave/README.md': '# Tidewave\n\nConnects Ultimate to Tidewave for Phoenix apps.\n', 'tidewave/server.ts': "import { spawn } from 'node:child_process'" })
  const plain = tarball({ 'plain/README.md': 'A plain extension with no license.', 'plain/server.ts': '' })
  const twice = tarball({ 'twice/README.md': 'Twice.', 'twice/server.ts': '' })
  const rel = (tag: string, a: object) => ({ tag_name: tag, draft: false, prerelease: false, published_at: '2026-12-17T00:00:00Z', assets: [a] })
  const repos = [
    { full_name: 'dot/dotfiles', fork: false, archived: false, owner: { login: 'dot' }, license: { spdx_id: 'MIT' } },
    { full_name: 'nolic/exts', fork: false, archived: false, owner: { login: 'nolic' }, license: null },
    { full_name: 'two/exts', fork: false, archived: false, owner: { login: 'two' }, license: { spdx_id: 'MIT' } },
  ]
  const trees: Record<string, string[]> = {
    'dot/dotfiles': fixture('tree-megalithic--dotfiles.json'),
    'nolic/exts': ['plain/server.ts', 'plain/README.md'],
    'two/exts': ['twice/server.ts', 'extensions/twice/server.ts'],
  }
  const releases: Record<string, object[]> = {
    'dot/dotfiles': [rel('tidewave/v0.3.0', asset('tidewave-0.3.0.tar.gz', tidewave))],
    'nolic/exts': [rel('plain/v1.0.0', asset('plain-1.0.0.tar.gz', plain))],
    'two/exts': [rel('twice/v1.0.0', asset('twice-1.0.0.tar.gz', twice))],
  }
  let treeCalls = 0
  const fakeFetch = (async (url: string) => {
    const u = String(url)
    const json = (body: unknown) => new Response(JSON.stringify(body))
    if (u.includes('/search/repositories')) return json({ items: repos })
    if (u.includes('/attestations/')) return new Response('none', { status: 404 })
    const t = /\/repos\/([^/]+\/[^/]+)\/git\/trees\//.exec(u)
    if (t) {
      treeCalls++
      return json({ truncated: false, tree: trees[t[1]].map((path) => ({ path, type: 'blob' })) })
    }
    const r = /\/repos\/([^/]+\/[^/]+)\/releases/.exec(u)
    if (r) return json(releases[r[1]] ?? [])
    return new Response(blobs.get(u)!)
  }) as unknown as typeof fetch
  const compat = { levels: [{ level: 1, from: 'v2026.12.0' }, { level: 2, from: 'v2026.12.1' }], pinned: 'v2026.12.1' }
  const opts = { fetch: fakeFetch, check: async () => ({ ok: true, output: '' }), compat, blocked: { blocked: [] }, builtins: [], now: new Date('2026-12-18T00:00:00Z') }
  const out = await crawl(opts)
  const report = (repo: string) => out.report.releases.find((r) => r.repo === repo)!

  assert.deepEqual(out.catalogue.extensions.map((e) => e.id), ['tidewave'])
  const e = out.catalogue.extensions[0]
  assert.deepEqual(
    { name: e.name, description: e.description, category: e.category, path: e.path, permissions: e.permissions, inferred: e.inferred, license: e.license, sdk: e.versions[0].sdk },
    { name: 'Tidewave', description: 'Connects Ultimate to Tidewave for Phoenix apps.', category: 'workflow', path: 'home/.ultimate/extensions/tidewave', permissions: ['shell'], inferred: true, license: 'MIT', sdk: '>=2' },
  )
  assert.equal(e.readme, 'https://raw.githubusercontent.com/dot/dotfiles/tidewave/v0.3.0/home/.ultimate/extensions/tidewave/README.md')
  assert.match(report('nolic/exts').reasons.join(), /^No license: others may not copy/)
  assert.equal(report('two/exts').status, 'rejected')
  assert.match(report('two/exts').reasons.join(), /More than one folder "twice" matches \(extensions\/twice, twice\)/)

  // The next run reuses the report: no new tree calls.
  const before = treeCalls
  const again = await crawl({ ...opts, previous: out.report })
  assert.equal(treeCalls, before)
  assert.deepEqual(again.catalogue, out.catalogue)

  // A rejection written by older rules (no "rules" field) is checked again: this happened on the first live crawl.
  const old = { releases: out.report.releases.map((r) => (r.status === 'rejected' ? { ...r, rules: undefined } : r)) }
  const recheck = await crawl({ ...opts, previous: old })
  // Only the release whose own checks failed is read again; the license rule runs on every crawl anyway.
  assert.equal(treeCalls, before + 1)
  assert.equal(recheck.report.releases.find((r) => r.repo === 'two/exts')!.rules, 2)
})
