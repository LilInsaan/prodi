#!/bin/zsh
# Injects the page modules, syntax-checks, packs and restarts the minimized test copy: ./rebuild.sh [profile]
setopt pipefail
HERE="${0:A:h}"; ROOT="$HERE/../.."
cd "$ROOT" && python3 source/crm-page/inject.py | tail -1 && node --experimental-vm-modules "test scripts/checkjs.cjs" source/app/app/index.html 2>&1 | head -1 && (cd source && ./pack.sh | tail -1) && "$HERE/up-min.sh" "${1:-xm2}"
