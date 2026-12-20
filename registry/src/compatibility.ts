// The compatibility check against the latest Ultimate release. Usage: node registry/src/compatibility.ts [outDir]
// Env: ULTIMATE_RELEASE_CLONE, RELEASE_TAG, GITHUB_TOKEN (read), ISSUES_TOKEN (write issues).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { inspectArchive, unpack } from './archive.ts'
import { type Compat, levelFor } from './compat.ts'
import { type CheckResult, makeChecker } from './crawl.ts'
import { satisfies } from './manifest.ts'
import { compareSemver } from './tag.ts'

export type CompatibilityCheck = (folder: string) => Promise<CheckResult>
// `broken-release` keeps its old name: installed Market versions read it.
export type State = 'works' | 'broken-release'
export type Side = { ok: boolean; output?: string }
export type IssueRef = { repo: string; number: number; url: string }
export type CompatEntry = {
  version: string
  tag: string
  sha256: string
  state: State
  release: Side
  checkedAt: string
  redSince: string | null
  hidden: boolean
  issue: IssueRef | null
}
export type CompatFile = {
  generatedAt: string
  release: { tag: string; level: number }
  extensions: Record<string, CompatEntry>
}
export type RemovedEntry = { id: string; repo: string; version: string; reason: 'unmaintained'; redSince: string; removedAt: string }
export type RemovedFile = { generatedAt: string; removed: RemovedEntry[] }
type CatalogueVersion = { version: string; tag: string; sdk: string; url: string; sha256: string; fork?: string }
type CatalogueExtension = { id: string; folder?: string; repo: string; versions: CatalogueVersion[] }

export type CompatibilityOptions = {
  fetch: typeof fetch
  check: CompatibilityCheck
  compat: Compat
  catalogue: { extensions: CatalogueExtension[] }
  previous?: CompatFile
  previousRemoved?: RemovedFile
  release: { tag: string }
  issues: boolean
  token?: string
  now?: Date
}

const day = 24 * 60 * 60 * 1000
const hideAfter = 30 * day
const removeAfter = 90 * day
const iso = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z')
const lastLines = (text: string, dir: string) => text.replaceAll(`${dir}/`, '').split('\n').slice(-20).join('\n')

// Reads a compat.json written before the check dropped main: `broken-main` worked on the release, so it reads as `works`.
export function readOld(file: CompatFile): CompatFile {
  const extensions: Record<string, CompatEntry> = {}
  for (const [id, e] of Object.entries(file.extensions)) {
    const { main: _main, ...entry } = e as CompatEntry & { main?: Side }
    extensions[id] = (entry.state as string) === 'broken-main' ? { ...entry, state: 'works', redSince: null, hidden: false } : entry
  }
  return { generatedAt: file.generatedAt, release: file.release, extensions }
}

export async function compatibility(opts: CompatibilityOptions): Promise<{ compat: CompatFile; removed: RemovedFile; log: string[] }> {
  const now = opts.now ?? new Date()
  const stamp = iso(now)
  const log: string[] = []
  const releaseLevel = levelFor(opts.compat, opts.release.tag)
  const previous = opts.previous && readOld(opts.previous)
  const sameRelease = previous?.release.tag === opts.release.tag
  const removed = new Map((opts.previousRemoved?.removed ?? []).map((r) => [r.id, r]))
  const extensions: Record<string, CompatEntry> = {}

  const github = async (method: string, path: string, body?: unknown): Promise<any> => {
    const response = await opts.fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`)
    return response.json()
  }

  // Downloads, verifies and checks one version. Returns null when the asset cannot be tested (the caller keeps the earlier result).
  // `name` is the folder in the archive: the catalogue's `folder`, else the id.
  async function test(id: string, v: CatalogueVersion, name = id): Promise<Side | null> {
    const work = mkdtempSync(join(tmpdir(), 'compatibility-'))
    try {
      const response = await opts.fetch(v.url)
      if (!response.ok) throw new Error(`the download failed: ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (createHash('sha256').update(bytes).digest('hex') !== v.sha256) throw new Error('the asset sha256 differs from the catalogue')
      const file = join(work, 'asset.tar.gz')
      writeFileSync(file, bytes)
      const unsafe = await inspectArchive(file)
      if (unsafe.length) throw new Error(unsafe[0])
      const dir = join(work, 'unpacked')
      await unpack(file, dir)
      const folder = join(dir, name)
      if (!existsSync(folder)) throw new Error(`the archive has no folder "${name}/"`)
      const result = await opts.check(folder)
      return result.ok ? { ok: true } : { ok: false, output: lastLines(result.output, dir) }
    } catch (error) {
      log.push(`${id} ${v.version}: not tested, ${(error as Error).message}.`)
      return null
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }

  async function findOpenIssue(repo: string, prefix: string): Promise<IssueRef | null> {
    const q = encodeURIComponent(`repo:${repo} is:issue is:open in:title "${prefix}"`)
    const body = await github('GET', `/search/issues?q=${q}`)
    const hit = (body.items ?? []).find((i: any) => !i.pull_request && String(i.title).startsWith(prefix))
    return hit ? { repo, number: hit.number, url: hit.html_url } : null
  }

  // Opens, adopts, comments on or closes the author's issue. An API failure is logged and never fails the run.
  async function handleIssue(id: string, repo: string, v: CatalogueVersion, state: State, entry: CompatEntry, prev?: CompatEntry) {
    entry.issue = prev?.issue ?? null
    const write = async (what: string, call: () => Promise<unknown>): Promise<boolean> => {
      if (!opts.issues) {
        log.push(`${id}: would ${what} (dry run).`)
        return false
      }
      try {
        await call()
        log.push(`${id}: ${what}.`)
        return true
      } catch (error) {
        log.push(`${id}: cannot ${what}: ${(error as Error).message}`)
        return false
      }
    }
    try {
      if (state === 'works') {
        const issue = entry.issue
        if (!issue) return
        const fixed = `Fixed: ${id} ${v.version} type-checks against Ultimate ${opts.release.tag}.`
        const done = await write(`comment on and close ${issue.repo}#${issue.number}`, async () => {
          await github('POST', `/repos/${issue.repo}/issues/${issue.number}/comments`, { body: fixed })
          await github('PATCH', `/repos/${issue.repo}/issues/${issue.number}`, { state: 'closed' })
        })
        if (done) entry.issue = null
        return
      }
      const ref = opts.release.tag
      const level = releaseLevel
      const output = entry.release.output ?? ''
      const text = [
        `State: ${state}`,
        `${id} ${v.version} does not type-check against Ultimate ${ref}.`,
        '',
        '````',
        output,
        '````',
        '',
        `Migration note for API level ${level}: https://github.com/ultimate-extensions/marketplace/blob/main/docs/changes/${level}.md`,
        `Extension page: https://ultimate-extensions.pages.dev/e/${id}/`,
      ].join('\n')
      const issue = entry.issue
      if (issue) return
      const prefix = `[ultimate-extensions] ${id} `
      const found = await findOpenIssue(repo, prefix)
      if (found) {
        entry.issue = found
        log.push(`${id}: adopted the open issue ${found.repo}#${found.number}.`)
        return
      }
      const title = `${prefix}${v.version} does not type-check against Ultimate ${ref}`
      let created: any
      const done = await write(`open an issue in ${repo}: ${title}`, async () => {
        created = await github('POST', `/repos/${repo}/issues`, { title, body: text })
      })
      if (done) entry.issue = { repo, number: created.number, url: created.html_url }
    } catch (error) {
      log.push(`${id}: issue step failed: ${(error as Error).message}`)
    }
  }

  for (const ext of opts.catalogue.extensions) {
    const id = ext.id
    const gone = removed.get(id)
    const newest = ext.versions[0]
    if (gone && compareSemver(newest.version, gone.version) <= 0) {
      log.push(`${id}: removed at ${gone.version}, no newer version.`)
      continue
    }
    const prev = previous?.extensions[id]
    const fit = ext.versions.find((v) => satisfies(v.sdk, releaseLevel))
    const v = fit ?? newest
    if (v.fork) {
      log.push(`${id}: built for ${v.fork}, not checked.`)
      continue
    }
    let release: Side
    if (!fit) {
      release = { ok: false, output: `No version declares the API level ${releaseLevel}` }
    } else if (sameRelease && prev && prev.sha256 === v.sha256) {
      release = prev.release
      log.push(`${id} ${v.version}: reused the earlier result.`)
    } else {
      const result = await test(id, v, ext.folder ?? id)
      if (!result) {
        if (prev) extensions[id] = prev
        continue
      }
      release = result
      log.push(`${id} ${v.version}: ${release.ok ? 'ok' : 'fails'} on ${opts.release.tag}.`)
    }

    const state: State = release.ok ? 'works' : 'broken-release'
    const redSince = state === 'broken-release' ? (prev?.redSince ?? stamp) : null
    const age = redSince ? now.getTime() - new Date(redSince).getTime() : 0
    const entry: CompatEntry = {
      version: v.version,
      tag: v.tag,
      sha256: v.sha256,
      state,
      release,
      checkedAt: stamp,
      redSince,
      hidden: redSince !== null && age >= hideAfter,
      issue: null,
    }
    if (state !== 'broken-release') removed.delete(id)
    await handleIssue(id, ext.repo, v, state, entry, prev)
    if (redSince && age >= removeAfter) {
      removed.set(id, { id, repo: ext.repo, version: v.version, reason: 'unmaintained', redSince, removedAt: stamp })
      log.push(`${id} ${v.version}: broken-release for 90 days, moved to removed.json.`)
      continue
    }
    extensions[id] = entry
  }

  return {
    compat: {
      generatedAt: stamp,
      release: { tag: opts.release.tag, level: releaseLevel },
      extensions,
    },
    removed: { generatedAt: stamp, removed: [...removed.values()] },
    log,
  }
}

if (import.meta.main) {
  const root = new URL('..', import.meta.url).pathname
  const env = (name: string) => process.env[name] || (() => { throw new Error(`Set ${name}.`) })()
  const out = process.argv[2] ?? process.env.OUT_DIR ?? 'out'
  const read = (file: string) => (existsSync(join(out, file)) ? JSON.parse(readFileSync(join(out, file), 'utf8')) : undefined)
  const catalogue = read('catalogue/v1.json')
  if (!catalogue) throw new Error(`No ${join(out, 'catalogue/v1.json')}. Run the crawler first.`)
  const issuesToken = process.env.ISSUES_TOKEN
  const result = await compatibility({
    fetch,
    check: makeChecker(env('ULTIMATE_RELEASE_CLONE')),
    compat: JSON.parse(readFileSync(join(root, 'compat.json'), 'utf8')),
    catalogue,
    previous: read('compat.json'),
    previousRemoved: read('removed.json'),
    release: { tag: env('RELEASE_TAG') },
    issues: Boolean(issuesToken),
    token: issuesToken || process.env.GITHUB_TOKEN,
  })
  for (const line of result.log) console.log(line)
  const write = (file: string, data: unknown) => {
    mkdirSync(dirname(join(out, file)), { recursive: true })
    writeFileSync(join(out, file), `${JSON.stringify(data, null, 2)}\n`)
  }
  write('compat.json', result.compat)
  write('removed.json', result.removed)
  const counts: Record<string, number> = {}
  for (const e of Object.values(result.compat.extensions)) counts[e.state] = (counts[e.state] ?? 0) + 1
  console.log(`States: ${JSON.stringify(counts)}; removed: ${result.removed.removed.length}. Output: ${out}`)
}
