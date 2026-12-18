// Builds a manifest for a folder with no ultimate.json: from the folder name, the tag, the README and a scan of the code.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Manifest } from './manifest.ts'

const titleCase = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ')

// Markdown to plain text, enough for one heading or one sentence.
const plain = (s: string) =>
  s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

// The first `# heading` and the first sentence of the first paragraph.
export function readmeText(readme: string): { name?: string; description?: string } {
  const lines = readme.replace(/\r/g, '').split('\n')
  let name: string | undefined
  let description: string | undefined
  let fence = false
  const para: string[] = []
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence
      if (para.length) break
      continue
    }
    if (fence) continue
    const heading = /^#\s+(.+)$/.exec(line)
    if (heading && !name && !para.length) {
      name = plain(heading[1])
      continue
    }
    if (/^\s*$/.test(line) || /^\s*(#|>|\||[-*+] |\d+\. |<|!\[)/.test(line) || /^\s*---/.test(line)) {
      if (para.length) break
      continue
    }
    para.push(line)
  }
  const text = plain(para.join(' '))
  if (text) {
    const sentence = /^(.+?[.!?])(\s|$)/.exec(text)?.[1] ?? text
    description = sentence.length > 140 ? `${sentence.slice(0, 139).replace(/\s+\S*$/, '')}…` : sentence
  }
  return { name, description }
}

function sources(folder: string): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) {
        if (name !== 'test' && name !== 'tests') walk(path)
      } else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.\w+$/.test(name)) out.push(path)
    }
  }
  walk(folder)
  return out
}

// A text scan of the code. It can miss things, so the site calls the result "Detected", not "Declared".
export function detectPermissions(code: string): string[] {
  const found = new Set<string>()
  if (/\bfetch\s*\(|new WebSocket\s*\(|['"]node:(https?|net|tls)['"]/.test(code)) found.add('network')
  if (/['"](node:)?child_process['"]|\b(spawn|execFile|execSync|spawnSync)\s*\(/.test(code)) found.add('shell')
  if (/['"](node:)?fs(\/promises)?['"]/.test(code)) found.add('files')
  if (/\b(completeSimple|streamSimple|generateImages)\s*\(|models\.classify\s*\(|['"]@earendil-works\/pi-ai['"]/.test(code)) found.add('models')
  for (const m of code.matchAll(/readSecret\s*\([^,()]*,\s*['"]([A-Z][A-Z0-9_]*)['"]/g)) found.add(`secrets:${m[1]}`)
  const order = ['network', 'shell', 'files', 'models']
  return [...found].sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9) || a.localeCompare(b)).slice(0, 20)
}

// `level` is the extension API level of the pinned Ultimate: the folder worked from there.
export function inferManifest(folder: string, id: string, version: string, level: number): Manifest {
  let readme = ''
  try {
    readme = readFileSync(join(folder, 'README.md'), 'utf8')
  } catch {}
  const text = readmeText(readme)
  const name = (text.name && text.name.length <= 40 ? text.name : titleCase(id)).slice(0, 40)
  const description = text.description && text.description.length >= 10 ? text.description : `${titleCase(id)}: an extension for Ultimate.`
  const code = sources(folder).map((f) => readFileSync(f, 'utf8')).join('\n')
  const screenshots = readdirSync(folder)
    .filter((f) => /^screenshot[^/]*\.(webp|png|jpe?g|gif)$/i.test(f))
    .sort()
    .slice(0, 6)
  return {
    id,
    name,
    description: description.slice(0, 140),
    version,
    sdk: `>=${level}`,
    category: 'workflow',
    permissions: detectPermissions(code),
    ...(screenshots.length ? { screenshots: screenshots.map((s) => relative(folder, join(folder, s))) } : {}),
  }
}
