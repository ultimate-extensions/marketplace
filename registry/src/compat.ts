export type Compat = { levels: { level: number; from: string }[]; pinned: string }

// Turns `v2026.12.1` or `2026.12.1` into numbers. Returns null when the text is not a version.
export function parseUltimateVersion(text: string): number[] | null {
  const match = /^v?(\d+(?:\.\d+)*)$/.exec(text)
  return match ? match[1].split('.').map(Number) : null
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

// The level of an Ultimate tag or version: the highest level whose `from` is at or before it.
// A version older than every `from` has level 0.
export function levelFor(compat: Compat, tagOrVersion: string): number {
  const version = parseUltimateVersion(tagOrVersion)
  if (!version) throw new Error(`Not an Ultimate version: ${tagOrVersion}`)
  let level = 0
  for (const entry of compat.levels) {
    const from = parseUltimateVersion(entry.from)
    if (!from) throw new Error(`Bad "from" in compat.json: ${entry.from}`)
    if (compare(from, version) <= 0 && entry.level > level) level = entry.level
  }
  return level
}
