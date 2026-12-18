// Rules that extensions and setups share: where a folder lives in a repo, and which license allows a listing.

// The places a folder named `<id>` can live, as path prefixes before `<id>/`:
// `<id>/`, `extensions/<id>/` and `**/.ultimate/extensions/<id>/` (dotfiles repos too).
export const folderPattern = (id: string, kind = 'extensions') =>
  new RegExp(`^(|extensions/|(?:.+/)?\\.ultimate/${kind}/)${id.replace(/[^a-z0-9-]/g, '')}/`)

// Finds the one folder named `id` that holds one of `markers`. `paths` are repo-relative file paths.
// Returns the folder path, or the reason why there is not exactly one.
export function findFolder(paths: string[], id: string, markers = ['server.ts', 'web.solid.tsx']): { path: string } | { reason: string } {
  const pattern = folderPattern(id)
  const found = new Set<string>()
  for (const p of paths) {
    const m = pattern.exec(p)
    if (m && markers.includes(p.slice(m[0].length))) found.add(`${m[1]}${id}`)
  }
  if (found.size === 1) return { path: [...found][0] }
  const where = `<id>/, extensions/<id>/ or .ultimate/extensions/<id>/`
  if (!found.size) return { reason: `No folder "${id}" with ${markers.join(' or ')} under ${where}.` }
  return { reason: `More than one folder "${id}" matches (${[...found].sort().join(', ')}). Keep one, or rename the others.` }
}

// The license a listing shows: the manifest's SPDX id, else the repo's license that GitHub found.
// null means no license: others may not copy the code, so it is not listed.
export function licenseOf(manifestLicense: string | undefined, repoLicense: { spdx_id?: string | null } | null | undefined): string | null {
  if (manifestLicense) return manifestLicense
  const spdx = repoLicense?.spdx_id
  return spdx && spdx !== 'NOASSERTION' ? spdx : null
}

export const noLicense = 'No license: others may not copy or install this code. Add a LICENSE file to the repo, or "license" to ultimate.json.'
