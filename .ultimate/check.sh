#!/bin/sh
# Lander check: run `check`, `test` and `build` in every package that defines them.
# Packages are the repo root and its top-level folders with a package.json.
set -e
found=0
for dir in . registry site marketplace worker; do
  [ -f "$dir/package.json" ] || continue
  found=1
  for script in check test build; do
    if node -e "process.exit(require('./$dir/package.json').scripts?.['$script'] ? 0 : 1)"; then
      echo "== $dir: pnpm $script"
      (cd "$dir" && pnpm run "$script")
    fi
  done
done
# Project extensions keep plain node tests in their test/ folder.
for dir in .ultimate/extensions/*/test; do
  [ -d "$dir" ] || continue
  found=1
  echo "== $dir: node --test"
  node --test "$dir"/
done
[ "$found" = 1 ] || echo "No package.json yet: nothing to check."
