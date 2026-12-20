// The catalogue builder. Usage: node registry/src/crawl.ts [outDir]
// Env: GITHUB_TOKEN, ULTIMATE_CLONE (path to the pinned Ultimate checkout), OUT_DIR.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { inspectArchive, maxBytes, unpack } from './archive.ts'
import { type Compat, levelFor } from './compat.ts'
import { inferManifest } from './infer.ts'
import { type Manifest, validateManifest } from './manifest.ts'
import { findFolder, licenseOf, noLicense } from './source.ts'
import { compareSemver, parseTag } from './tag.ts'

const exec = promisify(execFile)

export type CheckResult = { ok: boolean; output: string }
export type CheckFn = (folder: string) => Promise<CheckResult>
export const blockTypes = ['id', 'repo', 'owner'] as const
export const blockReasons = ['malware', 'license', 'policy', 'request'] as const
export type BlockedEntry = {
  type: (typeof blockTypes)[number]
  value: string
  reason: (typeof blockReasons)[number]
  note: string
  issue?: string
  blockedAt: string
}
export type Blocked = { blocked: BlockedEntry[] }

// Validates the source file registry/blocked.json. Throws on the first problem.
export function parseBlocked(raw: unknown): Blocked {
  const list = (raw as { blocked?: unknown } | null)?.blocked
  if (!Array.isArray(list)) throw new Error('blocked.json: "blocked" must be an array.')
  list.forEach((e, i) => {
    const at = `blocked.json entry ${i}`
    if (!e || typeof e !== 'object') throw new Error(`${at}: must be an object.`)
    if (!blockTypes.includes(e.type)) throw new Error(`${at}: unknown type ${JSON.stringify(e.type)} (use ${blockTypes.join(', ')}).`)
    if (!blockReasons.includes(e.reason)) throw new Error(`${at}: unknown reason ${JSON.stringify(e.reason)} (use ${blockReasons.join(', ')}).`)
    for (const key of ['value', 'note', 'blockedAt']) if (typeof e[key] !== 'string' || !e[key].trim()) throw new Error(`${at}: "${key}" is missing.`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.blockedAt)) throw new Error(`${at}: blockedAt must be YYYY-MM-DD.`)
    if (e.issue !== undefined && typeof e.issue !== 'string') throw new Error(`${at}: issue must be a string.`)
  })
  return { blocked: list as BlockedEntry[] }
}

function blockedBy(blocked: Blocked, kind: BlockedEntry['type'], value: string): BlockedEntry | undefined {
  const v = kind === 'id' ? value : value.toLowerCase()
  return blocked.blocked.find((e) => e.type === kind && (kind === 'id' ? e.value : e.value.toLowerCase()) === v)
}

export type ReportEntry = {
  repo: string
  tag: string
  id: string
  version: string
  status: 'listed' | 'rejected'
  reasons: string[]
  sha256: string
  // null: the release is built for a fork and was not type-checked.
  checkedAgainst: string | null
  checkedAt: string
  // Extra fields (not in the spec table): they let the next run reuse this result.
  checkReasons?: string[]
  size?: number
  manifest?: Manifest
  // The folder had no ultimate.json: the manifest was inferred (permissions are detected, not declared).
  inferred?: boolean
  // The extension folder in the repo at the tag ('' for a repo-root extension).
  path?: string
  // The version of the listing rules that wrote a rejection. An older one is checked again.
  rules?: number
  attested?: boolean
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
  // Base URL of the install counter. Empty or missing turns install counts off.
  installsUrl?: string
}

type Repo = { full_name: string; fork: boolean; archived: boolean; owner: { login: string }; license?: { spdx_id?: string } | null }
type Asset = { name: string; size: number; download_count: number; browser_download_url: string; digest?: string | null }
type Release = { tag_name: string; draft: boolean; prerelease: boolean; published_at: string | null; assets: Asset[] }

// Raise it when a rule change can turn an earlier rejection into a listing (2: any folder, optional ultimate.json).
export const rules = 2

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

// true: GitHub holds an attestation for the sha256. false: none (404). undefined: unknown (any other error).
async function attestation(opts: Options, repo: string, sha256: string): Promise<boolean | undefined> {
  try {
    const response = await opts.fetch(`https://api.github.com/repos/${repo}/attestations/sha256:${sha256}`, {
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
    })
    if (response.status === 404) return false
    if (!response.ok) return undefined
    const body = (await response.json()) as { attestations?: unknown[] }
    return Array.isArray(body.attestations) && body.attestations.length > 0
  } catch {
    return undefined
  }
}

// Install counts from the counter. Any error gives an empty map and one log line.
async function installCounts(opts: Options): Promise<Record<string, { installs: number; installs30d: number }>> {
  if (!opts.installsUrl) return {}
  try {
    const response = await opts.fetch(`${opts.installsUrl.replace(/\/$/, '')}/stats`, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`status ${response.status}`)
    const body = (await response.json()) as { extensions?: Record<string, { installs?: number; installs30d?: number }> }
    const out: Record<string, { installs: number; installs30d: number }> = {}
    for (const [id, c] of Object.entries(body.extensions ?? {}))
      if (typeof c?.installs === 'number' && c.installs >= 1) out[id] = { installs: c.installs, installs30d: typeof c.installs30d === 'number' ? c.installs30d : 0 }
    return out
  } catch (error) {
    console.log(`Install counts left out: ${(error as Error).message}`)
    return {}
  }
}

type ForkRepo = { private: boolean; fork: boolean; owner: { login: string }; source?: { full_name: string }; parent?: { full_name: string } }

// The reasons a fork is not allowed. Empty means allowed. One API call per fork in each crawl run.
function forkReasons(opts: Options, cache: Map<string, Promise<string[]>>, fork: string, repoOwner: string): Promise<string[]> {
  const key = `${fork.toLowerCase()}\0${repoOwner.toLowerCase()}`
  let found = cache.get(key)
  if (!found) {
    found = (async () => {
      let info: ForkRepo
      try {
        info = await api<ForkRepo>(opts, `/repos/${fork}`)
      } catch {
        return [`The fork ${fork} does not exist or is private.`]
      }
      const reasons: string[] = []
      if (info.private !== false) reasons.push(`The fork ${fork} does not exist or is private.`)
      const upstream = (info.source?.full_name ?? info.parent?.full_name ?? '').toLowerCase()
      if (info.fork !== true || upstream !== 'hazat/ultimate') reasons.push(`The repo ${fork} is not a fork of HazAT/ultimate.`)
      if (info.owner?.login?.toLowerCase() !== repoOwner.toLowerCase())
        reasons.push(`The fork ${fork} must belong to the GitHub account ${repoOwner}, the owner of the extension repo.`)
      return reasons
    })()
    cache.set(key, found)
  }
  return found
}

type Checked = { reasons: string[]; sha256: string; size: number; manifest?: Manifest; inferred?: boolean; forkReasons?: string[] }

// The folder of a `<id>/vX.Y.Z` tag: one tree call at the tag. A repo-root tag `vX.Y.Z` has the path ''.
async function folderAt(opts: Options, repo: string, tag: string, id: string): Promise<{ path: string } | { reason: string }> {
  if (!id) return { path: '' }
  try {
    const tree = await api<{ truncated: boolean; tree: { path: string; type: string }[] }>(opts, `/repos/${repo}/git/trees/${tag}?recursive=1`)
    if (tree.truncated) return { reason: 'The repo tree is too large for GitHub to list. Move the extension to <id>/ or extensions/<id>/.' }
    return findFolder(tree.tree.filter((t) => t.type === 'blob').map((t) => t.path), id)
  } catch (error) {
    return { reason: `The repo tree at ${tag} cannot be read: ${(error as Error).message.slice(0, 200)}` }
  }
}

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
    const inferred = !existsSync(join(folder, 'ultimate.json'))
    if (inferred) manifest = inferManifest(folder, idFromAsset, parsed.version, levelFor(opts.compat, opts.compat.pinned))
    else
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

    // A release built for a fork is not type-checked: the fork rule runs in crawl().
    if (!reasons.length && !manifest?.fork) {
      const result = await opts.check(folder)
      const output = result.output.replaceAll(`${dir}/`, '')
      if (!result.ok) reasons.push(`check-extension failed: ${output.split('\n').slice(-20).join('\n')}`)
    }
    return { reasons, sha256, size, manifest: reasons.length ? undefined : manifest, ...(inferred ? { inferred } : {}) }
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
  const forks = new Map<string, Promise<string[]>>()
  const report: ReportEntry[] = []
  const listed: { entry: ReportEntry; seen: Seen }[] = []

  for (const s of seen) {
    const { repo, tag } = s
    const base = { repo: repo.full_name, tag, id: s.parsed?.path ?? '', version: s.parsed?.version ?? '', checkedAgainst: pinned as string | null, checkedAt: stamp }
    const fail = (reasons: string[], sha256 = ''): void => void report.push({ ...base, status: 'rejected', reasons, sha256 })
    if (!s.parsed) {
      fail(['The tag is not vX.Y.Z or <id>/vX.Y.Z.'])
      continue
    }
    const hit = blockedBy(opts.blocked, 'repo', repo.full_name) ?? blockedBy(opts.blocked, 'owner', repo.owner.login)
    if (hit) {
      fail([`The ${hit.type} "${hit.value}" is blocked (${hit.reason}).`])
      continue
    }
    const digest = s.asset?.digest?.replace(/^sha256:/, '') ?? ''
    // A release whose own checks passed stays listed when `pinned` changes (the compatibility check follows it).
    // A rejected release is checked again when `pinned` changes.
    const found = digest ? earlier.get(`${repo.full_name}\0${tag}\0${digest}`) : undefined
    const cached =
      found?.checkReasons && (!found.checkReasons.length || (found.checkedAgainst === pinned && found.rules === rules)) ? found : undefined
    if (cached) base.checkedAgainst = cached.checkedAgainst
    let checked: Checked
    let path = cached?.path
    if (cached?.checkReasons) {
      checked = { reasons: cached.checkReasons, sha256: cached.sha256, size: cached.size ?? 0, manifest: cached.manifest, inferred: cached.inferred }
    } else {
      const folder = await folderAt(opts, repo.full_name, tag, s.parsed.path)
      path = 'path' in folder ? folder.path : undefined
      checked = 'path' in folder ? await checkRelease(opts, repo.full_name, tag, s.asset, digest) : { reasons: [folder.reason], sha256: digest, size: 0 }
    }
    // A cached release from before folder detection has no path yet: one tree call finds it.
    if (path === undefined && !checked.reasons.length) {
      const folder = await folderAt(opts, repo.full_name, tag, s.parsed.path)
      if ('path' in folder) path = folder.path
      else checked = { ...checked, reasons: [folder.reason], manifest: undefined }
    }

    // Ask GitHub for an attestation once per release: a cached answer stays.
    let attested = cached?.attested
    if (attested === undefined && !checked.reasons.length && checked.sha256) attested = await attestation(opts, repo.full_name, checked.sha256)

    // A fork release is not type-checked. The fork rule runs again each run, also for a cached release.
    const fork = checked.manifest?.fork
    if (fork) {
      base.checkedAgainst = null
      if (!checked.reasons.length) checked = { ...checked, forkReasons: await forkReasons(opts, forks, fork, repo.owner.login) }
    }

    const folderId = checked.manifest?.id ?? s.parsed.path ?? s.asset?.name.replace(/-\d+\.\d+\.\d+\.tar\.gz$/, '') ?? ''
    const reasons = [...checked.reasons, ...(checked.forkReasons ?? [])]
    if (!reasons.length && !licenseOf(checked.manifest?.license, repo.license)) reasons.push(noLicense)
    if (folderId && opts.builtins.includes(folderId)) reasons.push(`The id "${folderId}" is a built-in extension name.`)
    const idHit = folderId ? blockedBy(opts.blocked, 'id', folderId) : undefined
    if (idHit) reasons.push(`The id "${folderId}" is blocked (${idHit.reason}).`)
    // The first repo keeps the bare id. A later repo lists as <owner>/<id> and installs into <owner>-<id>.
    let id = folderId
    const claimed = owner.get(folderId)
    if (folderId && claimed && claimed !== repo.full_name) {
      id = `${repo.owner.login.toLowerCase()}-${folderId}`
      if (!/^[a-z][a-z0-9-]{1,39}$/.test(id)) reasons.push(`The id "${folderId}" is already listed by ${claimed}, and "${id}" is not a valid id. Rename the extension.`)
      else if (owner.get(id) && owner.get(id) !== repo.full_name) reasons.push(`The ids "${folderId}" and "${id}" are already listed.`)
    }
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
      ...(attested === undefined ? {} : { attested }),
      ...(checked.manifest ? { manifest: checked.manifest } : {}),
      ...(checked.inferred ? { inferred: true } : {}),
      ...(path === undefined ? {} : { path }),
      ...(checked.reasons.length ? { rules } : {}),
    }
    report.push(entry)
    if (!reasons.length) {
      owner.set(id, repo.full_name)
      owner.set(folderId, owner.get(folderId) ?? repo.full_name)
      listed.push({ entry, seen: s })
    }
  }

  const byId = new Map<string, typeof listed>()
  for (const item of listed) byId.set(item.entry.id, [...(byId.get(item.entry.id) ?? []), item])

  const counts = await installCounts(opts)
  const extensions = []
  const stats: Record<string, { downloads: number; versions: Record<string, number>; installs?: number; installs30d?: number }> = {}
  for (const [id, items] of [...byId].sort(([a], [b]) => a.localeCompare(b))) {
    items.sort((a, b) => compareSemver(b.entry.version, a.entry.version))
    const latest = items[0]
    const m = latest.entry.manifest!
    const repo = latest.seen.repo
    const path = latest.entry.path ?? latest.seen.parsed!.path
    const folder = latest.entry.manifest!.id
    const raw = (tag: string, file: string) =>
      `https://raw.githubusercontent.com/${repo.full_name}/${tag}/${path ? `${path}/` : ''}${file}`
    const dates = items.map((i) => i.seen.release.published_at ?? stamp).sort()
    extensions.push({
      id,
      ...(folder === id ? {} : { folder }),
      name: m.name,
      description: m.description,
      category: m.category,
      author: { login: repo.owner.login, url: `https://github.com/${repo.owner.login}` },
      repo: repo.full_name,
      path,
      license: licenseOf(m.license, repo.license),
      requires: m.requires ?? [],
      permissions: m.permissions ?? [],
      ...(latest.entry.inferred ? { inferred: true } : {}),
      ...(m.fork ? { fork: m.fork } : {}),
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
        ...(i.entry.manifest!.fork ? { fork: i.entry.manifest!.fork } : {}),
        ...(i.entry.attested === undefined ? {} : { attested: i.entry.attested }),
      })),
    })
    const versions = Object.fromEntries(items.map((i) => [i.entry.version, i.seen.asset!.download_count]))
    stats[id] = { downloads: Object.values(versions).reduce((a, b) => a + b, 0), versions, ...(counts[id] ?? {}) }
  }

  return {
    catalogue: { schema: 1, generatedAt: stamp, compat: opts.compat, extensions },
    stats: { generatedAt: stamp, extensions: stats },
    report: { generatedAt: stamp, releases: report },
    blocked: { generatedAt: stamp, blocked: opts.blocked.blocked },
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
    blocked: parseBlocked(readJson('blocked.json')),
    builtins: readJson('builtins.json').names,
    previous: existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, 'utf8')) : undefined,
    removed: existsSync(join(out, 'removed.json')) ? JSON.parse(readFileSync(join(out, 'removed.json'), 'utf8')) : undefined,
    token: process.env.GITHUB_TOKEN,
    installsUrl: process.env.INSTALLS_URL ?? 'https://ultimate-extensions-installs.maros-pekarik.workers.dev',
  })
  const write = (file: string, data: unknown) => {
    mkdirSync(dirname(join(out, file)), { recursive: true })
    writeFileSync(join(out, file), `${JSON.stringify(data, null, 2)}\n`)
  }
  write('catalogue/v1.json', result.catalogue)
  write('stats.json', result.stats)
  write('report.json', result.report)
  write('blocked.json', result.blocked)
  console.log(
    `Listed ${result.catalogue.extensions.length} extensions; ${result.report.releases.length} releases seen. Output: ${out}`,
  )
}
