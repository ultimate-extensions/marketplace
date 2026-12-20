#!/usr/bin/env bash
# Wait until the live site serves the given commit, then check paths.
# Usage: scripts/live-check.sh <sha> [path:expected-content-type:expected-text]...
# Example: scripts/live-check.sh "$(git rev-parse HEAD)" /llms.txt:text/plain:"# Ultimate Extensions"
# SITE overrides the base URL.
set -u
SITE="${SITE:-https://ultimate-extensions.pages.dev}"
sha="${1:?usage: live-check.sh <sha> [path:content-type:text]...}"
shift

deadline=$(( $(date +%s) + 600 ))
while :; do
  live=$(curl -fsS -H 'Cache-Control: no-cache' "$SITE/version.txt?t=$(date +%s)" 2>/dev/null | head -n 1)
  if [ "$live" = "$sha" ]; then echo "ok: $SITE serves $sha"; break; fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "FAIL: after 10 min $SITE serves '${live:-nothing}', not $sha" >&2
    exit 1
  fi
  echo "wait: $SITE serves '${live:-nothing}', not $sha. Next try in 20 s."
  sleep 20
done

fail=0
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
for spec in "$@"; do
  path="${spec%%:*}"; rest="${spec#*:}"
  type="${rest%%:*}"; text="${rest#*:}"
  meta=$(curl -sS -o "$tmp" -w '%{http_code} %{content_type}' "$SITE$path")
  code="${meta%% *}"; ctype="${meta#* }"
  problems=()
  [ "$code" = 200 ] || problems+=("status $code")
  [[ "$ctype" == "$type"* ]] || problems+=("content type '$ctype', not '$type'")
  grep -qF -- "$text" "$tmp" || problems+=("text '$text' not found")
  if [ ${#problems[@]} -eq 0 ]; then
    echo "ok: $path ($code, $ctype)"
  else
    echo "FAIL: $path: $(IFS=';'; echo "${problems[*]}")" >&2
    fail=1
  fi
done
exit $fail
