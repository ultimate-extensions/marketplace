export const categories = [
  'agents',
  'code-and-reviews',
  'docs-and-notes',
  'integrations',
  'phone',
  'usage-and-costs',
  'appearance',
  'workflow',
] as const

export type Manifest = {
  id: string
  name: string
  description: string
  version: string
  sdk: string
  category: (typeof categories)[number]
  requires?: string[]
  permissions?: string[]
  screenshots?: string[]
  license?: string
  // Set when the extension needs a public fork of HazAT/ultimate. The code is then not type-checked.
  fork?: string
}

type Comparator = { op: '>=' | '>' | '<=' | '<' | '='; level: number }

// Parses an sdk range such as `>=1 <3` or `*`. Throws an Error with a clear message.
export function parseSdkRange(range: string): Comparator[] {
  if (typeof range !== 'string' || !range.trim()) throw new Error('The range is empty.')
  const parts = range.trim().split(/\s+/)
  if (parts.length === 1 && parts[0] === '*') return []
  return parts.map((part) => {
    const match = /^(>=|<=|>|<|=)(\d+)$/.exec(part)
    if (!match) throw new Error(`"${part}" is not a comparator (use >=N, >N, <=N, <N, =N or *).`)
    return { op: match[1] as Comparator['op'], level: Number(match[2]) }
  })
}

export function satisfies(range: string, level: number): boolean {
  return parseSdkRange(range).every(({ op, level: n }) => {
    if (op === '>=') return level >= n
    if (op === '>') return level > n
    if (op === '<=') return level <= n
    if (op === '<') return level < n
    return level === n
  })
}

const known = new Set([
  'id', 'name', 'description', 'version', 'sdk', 'category',
  'requires', 'permissions', 'screenshots', 'license', 'fork',
])
const imageFile = /\.(webp|png|jpe?g|gif)$/i

// Returns the list of problems. An empty list means the manifest is valid.
export function validateManifest(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return ['ultimate.json must be a JSON object.']
  const m = value as Record<string, unknown>
  const errors: string[] = []
  for (const key of Object.keys(m)) if (!known.has(key)) errors.push(`Unknown field "${key}".`)

  const text = (key: string, min: number, max: number) => {
    const v = m[key]
    if (typeof v !== 'string') errors.push(`"${key}" is required and must be a string.`)
    else if (v.length < min || v.length > max)
      errors.push(`"${key}" must be ${min}-${max} characters long (it has ${v.length}).`)
    return typeof v === 'string' ? v : undefined
  }

  const id = text('id', 1, 200)
  if (id !== undefined && !/^[a-z][a-z0-9-]{1,39}$/.test(id))
    errors.push('"id" must match ^[a-z][a-z0-9-]{1,39}$.')
  text('name', 1, 40)
  text('description', 10, 140)

  const version = text('version', 1, 200)
  if (version !== undefined && !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    errors.push('"version" must be semver X.Y.Z.')

  const sdk = text('sdk', 1, 200)
  if (sdk !== undefined) {
    try {
      parseSdkRange(sdk)
    } catch (error) {
      errors.push(`"sdk" is not a valid range: ${(error as Error).message}`)
    }
  }

  if (typeof m.category !== 'string' || !(categories as readonly string[]).includes(m.category))
    errors.push(`"category" must be one of: ${categories.join(', ')}.`)

  const list = (key: string, max: number, item: (v: string) => string | null) => {
    const v = m[key]
    if (v === undefined) return
    if (!Array.isArray(v)) return void errors.push(`"${key}" must be an array.`)
    if (v.length > max) errors.push(`"${key}" can hold at most ${max} items.`)
    for (const entry of v) {
      if (typeof entry !== 'string') errors.push(`"${key}" items must be strings.`)
      else {
        const problem = item(entry)
        if (problem) errors.push(`"${key}": ${problem}`)
      }
    }
  }
  list('requires', 20, (v) => (v.length >= 1 && v.length <= 40 ? null : `"${v}" must be 1-40 characters.`))
  list('permissions', 20, (v) =>
    /^(network|shell|files|models|secrets:[A-Z][A-Z0-9_]*)$/.test(v)
      ? null
      : `"${v}" is not allowed (use network, shell, files, models or secrets:<NAME>).`,
  )
  list('screenshots', 6, (v) => {
    if (v.startsWith('/') || v.includes('\\') || v.split('/').some((p) => p === '..' || p === ''))
      return `"${v}" must be a relative path inside the folder.`
    return imageFile.test(v) ? null : `"${v}" must end in .webp, .png, .jpg or .gif.`
  })

  if (m.license !== undefined && (typeof m.license !== 'string' || !m.license || m.license.length > 64))
    errors.push('"license" must be an SPDX id string.')
  if (m.fork !== undefined && (typeof m.fork !== 'string' || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(m.fork)))
    errors.push('"fork" must be a GitHub repo as owner/repo.')
  return errors
}
