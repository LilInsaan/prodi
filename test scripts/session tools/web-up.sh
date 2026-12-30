#!/bin/zsh
# Screenshots without a window: loads the built page (source/app/app/index.html, CSP removed) in headless Chrome on a throwaway
# profile, debug port 9444, so drive.mjs can evaluate and screenshot with PORT=9444. The page runs as the web version (no Mac
# title bar, no bridge); Christmas decorations mount with window.prodiXmasEngine32.acquire(). A minimized test copy of the app
# paints no frames, so look at art and layout here. Usage: ./web-up.sh   (FRESH=1 starts with empty data)
HERE="${0:A:h}"; PAGE="${PAGE:-$HERE/../../source/app/app/index.html}"; W="${TMPDIR:-/tmp}/prodi-web-${WEB_PORT:-9444}"; mkdir -p "$W/profile"
pkill -f "remote-debugging-port=${WEB_PORT:-9444}"; sleep 1
[ -n "$FRESH" ] && rm -rf "$W/profile" && mkdir -p "$W/profile"
python3 -c "import re,sys; s=open(sys.argv[1]).read(); open(sys.argv[2],'w').write(re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>','',s))" "$PAGE" "$W/index.html"
(nohup "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=${WEB_PORT:-9444} --user-data-dir="$W/profile" --window-size=${WIDTH:-1440},${HEIGHT:-900} --hide-scrollbars --no-first-run "file://$W/index.html" >"$W/chrome.log" 2>&1 &)
for i in {1..30}; do curl -s localhost:${WEB_PORT:-9444}/json | grep -q prodi-web && break; sleep 0.5; done; sleep 4; echo web up
