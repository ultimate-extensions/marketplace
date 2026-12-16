// Writes registry/builtins.json from the folders under extensions/ of the pinned Ultimate tag.
// Usage: node registry/src/builtins.ts <clone> [tag]
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

export function builtinNames(clone: string, tag: string): string[] {
  const out = execFileSync('git', ['-C', clone, 'ls-tree', '-d', '--name-only', tag, 'extensions/'], {
    encoding: 'utf8',
  })
  return out
    .split('\n')
    .filter(Boolean)
    .map((path) => path.replace(/^extensions\//, ''))
    .sort()
}

if (import.meta.main) {
  const file = new URL('../builtins.json', import.meta.url)
  const compat = JSON.parse(readFileSync(new URL('../compat.json', import.meta.url), 'utf8'))
  const clone = process.argv[2] ?? process.env.ULTIMATE_CLONE
  if (!clone) throw new Error('Pass the Ultimate clone path.')
  const tag = process.argv[3] ?? compat.pinned
  const names = builtinNames(clone, tag)
  writeFileSync(file, `${JSON.stringify({ tag, names }, null, 2)}\n`)
  console.log(`Wrote ${names.length} built-in names for ${tag}.`)
}
