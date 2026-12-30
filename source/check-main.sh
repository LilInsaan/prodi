#!/bin/bash
# Syntax-checks every main process file that pack.sh lists (the "for f in ..." line), so the list lives in one place.
# Run from anywhere. Used by pack-ci.sh and by .github/workflows/ci.yml.
set -e
cd "$(dirname "$0")"
LIST=$(sed -n 's/^for f in \(.*\); do node --check.*$/\1/p' pack.sh)
[ -n "$LIST" ] || { echo "check-main: could not find the file list in pack.sh"; exit 1; }
n=0
for f in $LIST; do   # unquoted on purpose: the list holds globs
  [ -f "$f" ] || { echo "check-main: no such file: $f"; exit 1; }
  node --check "$f"; n=$((n+1))
done
echo "check-main: $n files OK"
