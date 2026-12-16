// Finds the exports an Ultimate change removed from the surface outside extensions use.
// Usage: node registry/src/surface.ts <old clone> <new clone>
// It writes a probe extension that imports every export of the old surface by type, and type-checks it against the
// new clone with its own scripts/check-extension.ts. Each error is one removed or moved export: a break.
// It finds removed names only. A changed type shape (a field renamed inside a type) needs a read of `git diff`.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The public surface: the SDK, the UI kit, shared/, lib/, and each built-in's contract files.
export function surfaceFiles(clone: string): string[] {
  const files: string[] = []
  const walk = (dir: string) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (/\.(ts|tsx)$/.test(entry.name) && !/(test|\.d\.ts$)/.test(entry.name)) files.push(path)
    }
  }
  for (const dir of ['web/src/sdk', 'web/src/components', 'shared', 'lib']) walk(join(clone, dir))
  for (const ext of readdirSync(join(clone, 'extensions')).sort())
    for (const file of ['api.ts', 'refs.ts', 'ui.solid.tsx', 'types.ts'])
      if (existsSync(join(clone, 'extensions', ext, file))) files.push(join(clone, 'extensions', ext, file))
  return files
}

// The exported names of one file, read from its source text (export declarations and export lists).
export function exportedNames(source: string): string[] {
  const names = new Set<string>()
  const declaration =
    /^export\s+(?:declare\s+)?(?:async\s+)?(?:const|let|function\*?|class|abstract class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm
  for (const match of source.matchAll(declaration)) names.add(match[1])
  for (const match of source.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm))
    for (const part of match[1].split(',')) {
      const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()!.trim()
      if (name && name !== 'default') names.add(name)
    }
  return [...names]
}

// The import specifier an outside extension uses for a clone file.
export const specifier = (relative: string) =>
  relative.startsWith('web/src/') ? `@/${relative.slice('web/src/'.length)}` : `@/../../${relative}`

export function probeSource(clone: string): { source: string; names: { spec: string; name: string }[] } {
  const names: { spec: string; name: string }[] = []
  for (const file of surfaceFiles(clone)) {
    const spec = specifier(file.slice(clone.length + 1))
    for (const name of exportedNames(readFileSync(file, 'utf8'))) names.push({ spec, name })
  }
  const lines = names.map(({ spec, name }, i) => `import type { ${name} as a${i} } from '${spec}'`)
  return { source: `${lines.join('\n')}\nexport type { ${names.map((_, i) => `a${i}`).join(', ')} }\n`, names }
}

if (import.meta.main) {
  const [before, after] = process.argv.slice(2)
  if (!before || !after) throw new Error('Usage: node registry/src/surface.ts <old clone> <new clone>')
  const work = mkdtempSync(join(tmpdir(), 'surface-'))
  const folder = join(work, 'surface-probe')
  try {
    mkdirSync(folder)
    const { source, names } = probeSource(before)
    writeFileSync(join(folder, 'web.solid.tsx'), source)
    writeFileSync(join(folder, 'README.md'), '# Surface probe\n')
    const run = (clone: string) =>
      spawnSync('node', [join(clone, 'scripts/check-extension.ts'), folder], { encoding: 'utf8', cwd: work })
    const self = run(before)
    if (self.status !== 0) throw new Error(`The probe does not type-check against the old clone:\n${self.stdout}${self.stderr}`)
    const result = run(after)
    const removed = new Map<string, string[]>()
    for (const match of `${result.stdout}${result.stderr}`.matchAll(/web\.solid\.tsx\((\d+),\d+\): error/g)) {
      const { spec, name } = names[Number(match[1]) - 1]
      removed.set(spec, [...new Set([...(removed.get(spec) ?? []), name])])
    }
    console.log(`${names.length} exports checked. ${[...removed.values()].flat().length} removed or moved.`)
    for (const [spec, list] of removed) console.log(`${spec}: ${list.join(', ')}`)
    process.exitCode = removed.size ? 1 : 0
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
