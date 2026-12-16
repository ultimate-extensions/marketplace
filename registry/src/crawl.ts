// The catalogue builder. Usage: node registry/src/crawl.ts [outDir]
// Env: GITHUB_TOKEN, ULTIMATE_CLONE (path to the pinned Ultimate checkout), OUT_DIR.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { inspectArchive, maxBytes, unpack } from './archive.ts'
import type { Compat } from './compat.ts'
import { type Manifest, validateManifest } from './manifest.ts'
import { compareSemver, parseTag } from './tag.ts'

const exec = promisify(execFile)

export type CheckResult = { ok: boolean; output: string }
export type CheckFn = (folder: string) => Promise<CheckResult>
export type Blocked = { repos: string[]; owners: string[]; ids: string[] }

export type ReportEntry = {
  repo: string
  tag: string
  id: string
  version: string
  status: 'listed' | 'rejected'
  reasons: string[]
  sha256: string
  checkedAgainst: string
  checkedAt: string
  // Extra fields (not in the spec table): they let the next run reuse this result.
  checkReasons?: string[]
  size?: number
  manifest?: Manifest
}

export type Options = {
  fetch: typeof fetch
  check: CheckFn
  compat: Compat
  blocked: Blocked
  builtins: string[]
  previous?: { releases: ReportEntry[] }
  // Extensions the deprecation window removed: their version and every older one stay out of the catalogue.
  removed?: { removed: { id: string; repo: string; version: string }[] }
  now?: Date
  token?: string
}

type Repo = { full_name: string; fork: boolean; archived: boolean; owner: { login: string }; license?: { spdx_id?: string } | null }
type Asset = { name: string; size: number; download_count: number; browser_download_url: string; digest?: string | null }
type Release = { tag_name: string; draft: boolean; prerelease: boolean; published_at: string | null; assets: Asset[] }

const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z')

export function makeChecker(clone: string): CheckFn {
  return async (folder) => {
    try {
      const { stdout, stderr } = await exec('node', [join(clone, 'scripts/check-extension.ts'), folder], {
        cwd: tmpdir(),
        timeout: 5 * 60_000,
        maxBuffer: 16 * 1024 * 1024,
      })
      return { ok: true, output: `${stdout}${stderr}`.trim() }
    } catch (error) {
      const e = error as { stdout?: string; stderr?: string; message: string }
      return { ok: false, output: `${e.stdout ?? ''}${e.stderr ?? ''}`.trim() || e.message }
    }
  }
}

async function api<T>(opts: Options, path: string): Promise<T> {
  const response = await opts.fetch(`https://api.github.com${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
  })
  if (!response.ok) throw new Error(`GitHub API ${path}: ${response.status} ${await response.text()}`)
  return (await response.json()) as T
}

async function pages<T>(opts: Options, path: string, pick: (body: any) => T[]): Promise<T[]> {
  const all: T[] = []
  for (let page = 1; page <= 10; page++) {
    const items = pick(await api<any>(opts, `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`))
    all.push(...items)
    if (items.length < 100) break
  }
  return all
}

type Checked = { reasons: string[]; sha256: string; size: number; manifest?: Manifest }

// Downloads one asset, unpacks it safely and runs the per-release checks (not the cross-release rules).
export async function checkRelease(
  opts: Options,
  repo: string,
  tag: string,
  asset: Asset | undefined,
  digest: string,
): Promise<Checked> {
  const parsed = parseTag(tag)!
  const reasons: string[] = []
  if (!asset) return { reasons: ['No asset <id>-<version>.tar.gz on the release.'], sha256: '', size: 0 }
  if (asset.size > maxBytes) return { reasons: ['The asset is larger than 20 MB.'], sha256: '', size: asset.size }
  const work = mkdtempSync(join(tmpdir(), 'crawl-'))
  try {
    const response = await opts.fetch(asset.browser_download_url)
    if (!response.ok) return { reasons: [`The asset download failed: ${response.status}.`], sha256: '', size: 0 }
    const bytes = Buffer.from(await response.arrayBuffer())
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const size = bytes.length
    if (size > maxBytes) return { reasons: ['The asset is larger than 20 MB.'], sha256, size }
    if (digest && digest !== sha256) return { reasons: ['The asset sha256 differs from the GitHub digest.'], sha256, size }

    const file = join(work, 'asset.tar.gz')
    writeFileSync(file, bytes)
    const unsafe = await inspectArchive(file)
    if (unsafe.length) return { reasons: unsafe, sha256, size }
    const dir = join(work, 'unpacked')
    await unpack(file, dir)

    const idFromAsset = /^([a-z][a-z0-9-]{1,39})-\d+\.\d+\.\d+\.tar\.gz$/.exec(asset.name)![1]
    const folder = join(dir, idFromAsset)
    if (!existsSync(folder)) return { reasons: [`The archive has no top-level folder "${idFromAsset}/".`], sha256, size }
    const top = (await exec('ls', ['-A', dir])).stdout.split('\n').filter(Boolean)
    if (top.length !== 1) reasons.push(`The archive must hold only the folder "${idFromAsset}/" (found: ${top.join(', ')}).`)

    let manifest: Manifest | undefined
    try {
      const raw = JSON.parse(readFileSync(join(folder, 'ultimate.json'), 'utf8'))
      const errors = validateManifest(raw)
      if (errors.length) reasons.push(...errors.map((e) => `ultimate.json: ${e}`))
      else manifest = raw as Manifest
    } catch (error) {
      reasons.push(`ultimate.json cannot be read: ${(error as Error).message}`)
    }
    if (manifest) {
      if (manifest.id !== idFromAsset) reasons.push(`The manifest id "${manifest.id}" differs from the asset name "${asset.name}".`)
      if (parsed.path && manifest.id !== parsed.path) reasons.push(`The manifest id "${manifest.id}" differs from the tag path "${parsed.path}".`)
      if (manifest.version !== parsed.version) reasons.push(`The manifest version ${manifest.version} differs from the tag ${tag}.`)
    }
    if (!existsSync(join(folder, 'README.md'))) reasons.push('The folder has no README.md.')
    if (!existsSync(join(folder, 'server.ts')) && !existsSync(join(folder, 'web.solid.tsx')))
      reasons.push('The folder has neither server.ts nor web.solid.tsx.')

    if (!reasons.length) {
      const result = await opts.check(folder)
      const output = result.output.replaceAll(`${dir}/`, '')
      if (!result.ok) reasons.push(`check-extension failed: ${output.split('\n').slice(-20).join('\n')}`)
    }
    return { reasons, sha256, size, manifest: reasons.length ? undefined : manifest }
  } catch (error) {
    return { reasons: [`The release check crashed: ${(error as Error).message}`], sha256: '', size: 0 }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

export async function crawl(opts: Options) {
  const now = opts.now ?? new Date()
  const stamp = iso(now)
  const pinned = opts.compat.pinned
  const repos = (await pages<Repo>(opts, '/search/repositories?q=topic:ultimate-extension', (b) => b.items)).filter(
    (r) => !r.fork && !r.archived,
  )

  type Seen = { repo: Repo; release: Release; asset?: Asset; tag: string; parsed: { path: string; version: string } | null }
  const seen: Seen[] = []
  for (const repo of repos) {
    const releases = await pages<Release>(opts, `/repos/${repo.full_name}/releases`, (b) => b)
    for (const release of releases) {
      if (release.draft || release.prerelease) continue
      const parsed = parseTag(release.tag_name)
      const asset = parsed
        ? release.assets.find((a) => {
            const m = /^([a-z][a-z0-9-]{1,39})-(\d+\.\d+\.\d+)\.tar\.gz$/.exec(a.name)
            return m && m[2] === parsed.version && (!parsed.path || m[1] === parsed.path)
          })
        : undefined
      seen.push({ repo, release, asset, tag: release.tag_name, parsed })
    }
  }
  // Oldest first: the first repo to list an id owns it.
  seen.sort((a, b) => (a.release.published_at ?? '').localeCompare(b.release.published_at ?? ''))

  const earlier = new Map((opts.previous?.releases ?? []).map((r) => [`${r.repo}\0${r.tag}\0${r.sha256}`, r]))
  const owner = new Map<string, string>()
  const report: ReportEntry[] = []
  const listed: { entry: ReportEntry; seen: Seen }[] = []

  for (const s of seen) {
    const { repo, tag } = s
    const base = { repo: repo.full_name, tag, id: s.parsed?.path ?? '', version: s.parsed?.version ?? '', checkedAgainst: pinned, checkedAt: stamp }
    const fail = (reasons: string[], sha256 = ''): void => void report.push({ ...base, status: 'rejected', reasons, sha256 })
    if (!s.parsed) {
      fail(['The tag is not vX.Y.Z or <id>/vX.Y.Z.'])
      continue
    }
    if (opts.blocked.repos.includes(repo.full_name) || opts.blocked.owners.includes(repo.owner.login)) {
      fail(['The repo or its owner is in blocked.json.'])
      continue
    }
    const digest = s.asset?.digest?.replace(/^sha256:/, '') ?? ''
    // A release whose own checks passed stays listed when `pinned` changes (the nightly check follows it).
    // A rejected release is checked again when `pinned` changes.
    const found = digest ? earlier.get(`${repo.full_name}\0${tag}\0${digest}`) : undefined
    const cached = found?.checkReasons && (!found.checkReasons.length || found.checkedAgainst === pinned) ? found : undefined
    if (cached) base.checkedAgainst = cached.checkedAgainst
    const checked: Checked = cached?.checkReasons
      ? { reasons: cached.checkReasons, sha256: cached.sha256, size: cached.size ?? 0, manifest: cached.manifest }
      : await checkRelease(opts, repo.full_name, tag, s.asset, digest)

    const id = checked.manifest?.id ?? s.parsed.path ?? s.asset?.name.replace(/-\d+\.\d+\.\d+\.tar\.gz$/, '') ?? ''
    const reasons = [...checked.reasons]
    if (id && opts.builtins.includes(id)) reasons.push(`The id "${id}" is a built-in extension name.`)
    if (id && opts.blocked.ids.includes(id)) reasons.push(`The id "${id}" is in blocked.json.`)
    const claimed = owner.get(id)
    if (id && claimed && claimed !== repo.full_name) reasons.push(`The id "${id}" is already listed by ${claimed}.`)
    const gone = opts.removed?.removed.find((r) => r.id === id && r.repo === repo.full_name)
    if (gone && compareSemver(s.parsed.version, gone.version) <= 0)
      reasons.push(`The version ${s.parsed.version} was removed as unmaintained (${gone.version} and older).`)
    const entry: ReportEntry = {
      ...base,
      id,
      status: reasons.length ? 'rejected' : 'listed',
      reasons,
      sha256: checked.sha256,
      checkReasons: checked.reasons,
      size: checked.size,
      ...(checked.manifest ? { manifest: checked.manifest } : {}),
    }
    report.push(entry)
    if (!reasons.length) {
      owner.set(id, repo.full_name)
      listed.push({ entry, seen: s })
    }
  }

  const byId = new Map<string, typeof listed>()
  for (const item of listed) byId.set(item.entry.id, [...(byId.get(item.entry.id) ?? []), item])

  const extensions = []
  const stats: Record<string, { downloads: number; versions: Record<string, number> }> = {}
  for (const [id, items] of [...byId].sort(([a], [b]) => a.localeCompare(b))) {
    items.sort((a, b) => compareSemver(b.entry.version, a.entry.version))
    const latest = items[0]
    const m = latest.entry.manifest!
    const repo = latest.seen.repo
    const path = latest.seen.parsed!.path
    const raw = (tag: string, file: string) =>
      `https://raw.githubusercontent.com/${repo.full_name}/${tag}/${path ? `${path}/` : ''}${file}`
    const dates = items.map((i) => i.seen.release.published_at ?? stamp).sort()
    const spdx = repo.license?.spdx_id
    extensions.push({
      id,
      name: m.name,
      description: m.description,
      category: m.category,
      author: { login: repo.owner.login, url: `https://github.com/${repo.owner.login}` },
      repo: repo.full_name,
      path,
      license: m.license ?? (spdx && spdx !== 'NOASSERTION' ? spdx : null),
      requires: m.requires ?? [],
      permissions: m.permissions ?? [],
      screenshots: (m.screenshots ?? []).map((s) => raw(latest.seen.tag, s)),
      readme: raw(latest.seen.tag, 'README.md'),
      createdAt: dates[0],
      updatedAt: dates[dates.length - 1],
      latest: latest.entry.version,
      versions: items.map((i) => ({
        version: i.entry.version,
        tag: i.seen.tag,
        sdk: i.entry.manifest!.sdk,
        url: i.seen.asset!.browser_download_url,
        sha256: i.entry.sha256,
        size: i.entry.size!,
        publishedAt: i.seen.release.published_at ?? stamp,
        checkedAgainst: i.entry.checkedAgainst,
      })),
    })
    const versions = Object.fromEntries(items.map((i) => [i.entry.version, i.seen.asset!.download_count]))
    stats[id] = { downloads: Object.values(versions).reduce((a, b) => a + b, 0), versions }
  }

  return {
    catalogue: { schema: 1, generatedAt: stamp, compat: opts.compat, extensions },
    stats: { generatedAt: stamp, extensions: stats },
    report: { generatedAt: stamp, releases: report },
  }
}

if (import.meta.main) {
  const root = new URL('..', import.meta.url).pathname
  const readJson = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'))
  const clone = process.env.ULTIMATE_CLONE
  if (!clone) throw new Error('Set ULTIMATE_CLONE to the pinned Ultimate checkout.')
  const out = process.argv[2] ?? process.env.OUT_DIR ?? 'out'
  const reportFile = join(out, 'report.json')
  const result = await crawl({
    fetch,
    check: makeChecker(clone),
    compat: readJson('compat.json'),
    blocked: readJson('blocked.json'),
    builtins: readJson('builtins.json').names,
    previous: existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, 'utf8')) : undefined,
    removed: existsSync(join(out, 'removed.json')) ? JSON.parse(readFileSync(join(out, 'removed.json'), 'utf8')) : undefined,
    token: process.env.GITHUB_TOKEN,
  })
  const write = (file: string, data: unknown) => {
    mkdirSync(dirname(join(out, file)), { recursive: true })
    writeFileSync(join(out, file), `${JSON.stringify(data, null, 2)}\n`)
  }
  write('catalogue/v1.json', result.catalogue)
  write('stats.json', result.stats)
  write('report.json', result.report)
  console.log(
    `Listed ${result.catalogue.extensions.length} extensions; ${result.report.releases.length} releases seen. Output: ${out}`,
  )
}
