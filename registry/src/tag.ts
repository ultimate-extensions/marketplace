// Parses `v1.2.3` (path "") or `<id>/v1.2.3`. Returns null for anything else.
export function parseTag(tag: string): { path: string; version: string } | null {
  const match = /^(?:([a-z][a-z0-9-]{1,39})\/)?v(\d+\.\d+\.\d+)$/.exec(tag)
  return match ? { path: match[1] ?? '', version: match[2] } : null
}

export function compareSemver(a: string, b: string): number {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}
