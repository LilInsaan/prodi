#!/bin/zsh
# Starts the freshly built test copy (source/dist/Prodi.app) MINIMIZED on a throwaway data folder with a debug port.
# Usage: ./up-min.sh [profile-name]   (folder lives in $TMPDIR/prodi-test/<name>; an empty folder is a brand new user)
# Only one test copy runs at a time: a running one is stopped first (SIGTERM to the MAIN process, never the helpers).
HERE="${0:A:h}"; SRC="$HERE/../../source"; P="${TMPDIR:-/tmp}/prodi-test/${1:-pt}"; mkdir -p "$P"
pkill -TERM -f "MacOS/Prodi --remote-debugging-port=${PORT:-9333}"
for i in {1..30}; do pgrep -f "MacOS/Prodi --remote-debugging-port=${PORT:-9333}" >/dev/null || break; sleep 0.3; done; sleep 0.5
(PRODI_TEST_MINIMIZED=1 PRODI_USER_DATA="$P" "$SRC/dist/Prodi.app/Contents/MacOS/Prodi" --remote-debugging-port=${PORT:-9333} >"$P.log" 2>&1 &)
for i in {1..40}; do curl -s localhost:${PORT:-9333}/json | grep -q index.html && break; sleep 0.5; done; sleep 3; echo up "$P"
