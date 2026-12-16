import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { promisify } from 'node:util'

const run = promisify(execFile)

export const maxBytes = 20 * 1024 * 1024

// Returns the reasons why a tar.gz is unsafe. An empty list means it is safe to unpack.
// It lists the archive first: absolute paths, `..`, links and special files are rejected.
export async function inspectArchive(file: string): Promise<string[]> {
  const opts = { maxBuffer: 256 * 1024 * 1024 }
  let names: string[]
  let verbose: string[]
  try {
    names = (await run('tar', ['-tzf', file], opts)).stdout.split('\n').filter(Boolean)
    verbose = (await run('tar', ['-tvzf', file], opts)).stdout.split('\n').filter(Boolean)
  } catch (error) {
    return [`The archive cannot be read: ${(error as Error).message.split('\n')[0]}`]
  }
  const reasons: string[] = []
  if (!names.length) reasons.push('The archive is empty.')
  for (const name of names) {
    if (name.startsWith('/')) reasons.push(`Absolute path in archive: ${name}`)
    if (name.split('/').includes('..')) reasons.push(`Path with ".." in archive: ${name}`)
  }
  let total = 0
  for (const line of verbose) {
    const type = line[0]
    if (type !== '-' && type !== 'd')
      reasons.push(`Link or special file in archive: ${line.slice(0, 200)}`)
    total += Number(line.split(/\s+/)[2]) || 0
  }
  if (total > maxBytes) reasons.push(`The unpacked archive is larger than 20 MB (${total} bytes).`)
  return [...new Set(reasons)]
}

// Unpacks an inspected archive into an empty directory `dir`.
export async function unpack(file: string, dir: string): Promise<void> {
  mkdirSync(dir, { recursive: true })
  await run('tar', ['-xzf', file, '-C', dir, '--no-same-owner', '--no-same-permissions'])
}
