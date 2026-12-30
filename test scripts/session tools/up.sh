#!/bin/zsh
# Starts the freshly built test copy (source/dist/Prodi.app) on a throwaway data folder with a debug port.
# Usage: ./up.sh [profile-name]   (folder lives in $TMPDIR/prodi-test/<name>; an empty folder is a brand new user)
# It first stops a running test copy the normal way (SIGTERM to the MAIN process; killing only helpers made it crash).
HERE="${0:A:h}"; SRC="$HERE/../../source"; P="${TMPDIR:-/tmp}/prodi-test/${1:-pt}"; mkdir -p "$P"
pkill -TERM -f "MacOS/Prodi --remote-debugging-port=${PORT:-9333}"
for i in {1..30}; do pgrep -f "MacOS/Prodi --remote-debugging-port=${PORT:-9333}" >/dev/null || break; sleep 0.3; done; sleep 0.5
(PRODI_USER_DATA="$P" "$SRC/dist/Prodi.app/Contents/MacOS/Prodi" --remote-debugging-port=${PORT:-9333} >"$P.log" 2>&1 &)
for i in {1..40}; do curl -s localhost:${PORT:-9333}/json | grep -q index.html && break; sleep 0.5; done; sleep 4; echo up "$P"
