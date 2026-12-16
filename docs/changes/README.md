# Migration notes

Each file here belongs to one API level of the compatibility table in [registry/compat.json](/registry/compat.json). The note tells an extension author, or an agent, how to move an extension from the level before to this level.

| Level | From Ultimate | Note |
| --- | --- | --- |
| 1 | `v2026.12.0` | [1.md](1.md): the base level, no migration |
| 2 | `v2026.12.1` | [2.md](2.md): 35 exports removed, one type changed |

## Fix an extension for a new level

Give an agent this task: "Fix the extension in `<folder>` for API level N. Follow `docs/changes/N.md` of github.com/ultimate-extensions/marketplace." The steps:

1. Clone Ultimate at the tag of the level (`git clone --depth 1 --branch v2026.12.1 https://github.com/HazAT/ultimate`). Run `pnpm install --frozen-lockfile` in it.
2. Run `node <clone>/scripts/check-extension.ts <folder>`. Each error names a file, a line and a missing name.
3. Find each missing name in the note's tables. Apply the "After" column.
4. Run the check again until it exits 0.
5. Change `sdk` in `ultimate.json`. Use `">=N"` when the extension now uses something new in level N. Use `">=M"` with the old lower bound when the code still works on the old level too (check it against the old tag as well).
6. Raise `version` in `ultimate.json`. Push the tag `<id>/vX.Y.Z`. The crawler lists the new release within 30 minutes.

## Add a level (for maintainers of this registry)

A level goes up by one with each Ultimate release that breaks outside extensions. The spec explains why in [docs/spec.md](/docs/spec.md#compatibility-table-registrycompatjson).

1. Clone the old and the new Ultimate tag (or main) and install both.
2. Run `node registry/src/surface.ts <old clone> <new clone>`. It type-checks a probe that imports every export of the old public surface against the new one, and lists each removed or moved name. Exit 1 means a break.
3. The probe finds removed names only. Also read `git diff <old>..<new> -- web/src/sdk web/src/components shared lib 'extensions/*/api.ts' 'extensions/*/refs.ts' 'extensions/*/ui.solid.tsx' 'extensions/*/types.ts'` for changed type shapes, and check that the extensions in the catalogue still pass.
4. Find the commit of each break with `git log -S'<name>' <old>..<new>`.
5. Add `{ "level": N, "from": "<new tag>" }` to `registry/compat.json`, set `pinned` to the new tag, and update `main`.
6. Write `docs/changes/N.md` in the form of the notes here: one row per removed name, with before and after code.
