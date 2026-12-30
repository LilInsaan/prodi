#!/bin/bash
# CI-friendly build of source/dist/Prodi.app, with no Prodi.app installed and no signing identity (see pack.sh for the local build).
# Downloads the official Electron darwin-arm64 release named in source/ELECTRON_VERSION, turns it into Prodi.app the way the
# owner's shell was made (name, bundle id, helper apps, icon), packs source/app into app.asar, sets the integrity hash and the
# fuses, and signs ad hoc (no Apple Developer identity).
#
#   ./pack-ci.sh                      build and sign (macOS only)
#   DRY_RUN=1 ./pack-ci.sh            everything except the Electron download and codesign; runs on Linux. With no ELECTRON_ZIP
#                                     it uses a small fake shell, so only the steps themselves are tested, not the real Electron.
#   ELECTRON_ZIP=/path/electron-v44.10.1-darwin-arm64.zip ./pack-ci.sh   use a zip you already have (no download, no checksum check)
#   ELECTRON_VERSION=44.10.1          override source/ELECTRON_VERSION
#   NO_NPM=1                          do not run "npm ci" in tools/ when the asar packer is missing
set -euo pipefail
cd "$(dirname "$0")"

DRY_RUN=${DRY_RUN:-0}
EV=${ELECTRON_VERSION:-$(tr -d ' \r\n' < ELECTRON_VERSION)}
case "$EV" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "pack-ci: odd Electron version '$EV'"; exit 1;; esac
if [ "$DRY_RUN" != 1 ] && [ "$(uname)" != Darwin ]; then echo "pack-ci: signing needs macOS; use DRY_RUN=1 elsewhere"; exit 1; fi

sha256() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1; else sha256sum "$1" | cut -d' ' -f1; fi; }

# The asar packer.
if [ ! -x tools/node_modules/.bin/asar ]; then
  [ "${NO_NPM:-0}" = 1 ] && { echo "pack-ci: tools/node_modules missing and NO_NPM=1"; exit 1; }
  (cd tools && npm ci --no-audit --no-fund)
fi

# Same checks as pack.sh: syntax of every main process file, then the page's CSP hashes.
./check-main.sh
node csp.cjs app/app/index.html
find app -name .DS_Store -delete

rm -rf dist; mkdir -p dist/work
APP=dist/Prodi.app

# 1. The Electron shell.
if [ -n "${ELECTRON_ZIP:-}" ]; then
  ZIP=$ELECTRON_ZIP
  [ -f "$ZIP" ] || { echo "pack-ci: $ZIP not found"; exit 1; }
elif [ "$DRY_RUN" = 1 ]; then
  ZIP=
else
  ZIP=dist/work/electron.zip
  BASE="https://github.com/electron/electron/releases/download/v$EV"
  FILE="electron-v$EV-darwin-arm64.zip"
  curl -fsSL --retry 3 --retry-delay 5 -o "$ZIP" "$BASE/$FILE"
  curl -fsSL --retry 3 --retry-delay 5 -o dist/work/SHASUMS256.txt "$BASE/SHASUMS256.txt"
  WANT=$(awk -v f="*$FILE" '$2 == f { print $1 }' dist/work/SHASUMS256.txt)
  [ -n "$WANT" ] || { echo "pack-ci: $FILE not listed in SHASUMS256.txt"; exit 1; }
  GOT=$(sha256 "$ZIP")
  [ "$WANT" = "$GOT" ] || { echo "pack-ci: checksum mismatch for $FILE (wanted $WANT, got $GOT)"; exit 1; }
  echo "downloaded $FILE, sha256 verified"
fi
mkdir dist/work/shell
if [ -n "$ZIP" ]; then
  if command -v ditto >/dev/null 2>&1; then ditto -x -k "$ZIP" dist/work/shell; else unzip -q "$ZIP" -d dist/work/shell; fi
else
  python3 pack-ci-shell.py fake-shell dist/work/shell
fi
[ -d dist/work/shell/Electron.app ] || { echo "pack-ci: no Electron.app inside the zip"; exit 1; }
mv dist/work/shell/Electron.app "$APP"
rm -rf dist/work

# 2. Prodi's name, bundle id, helpers, icon, plists; no default app.
python3 pack-ci-shell.py rebrand "$APP" app/assets/Prodi.icns

# 3. Fuses (on the framework binary, before signing), then the app archive and its integrity hash.
FW="$APP/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework"
[ -f "$FW" ] || { echo "pack-ci: framework binary not found"; exit 1; }
node fuses.cjs "$FW"
tools/node_modules/.bin/asar pack app "$APP/Contents/Resources/app.asar"
HASH=$(node hash.cjs "$APP/Contents/Resources/app.asar")
VER=$(node -p "require('./app/package.json').version")
python3 pack-ci-shell.py finish "$APP" "$VER" "$HASH"

# 4. The native dictation helper. It is a prebuilt binary that is not built from this repo; the app works without it
#    (no voice input). Put the file at source/native/prodi-listen to ship it.
if [ -f native/prodi-listen ]; then
  cp native/prodi-listen "$APP/Contents/Resources/prodi-listen"
  chmod 755 "$APP/Contents/Resources/prodi-listen"
else
  echo "pack-ci: WARNING: source/native/prodi-listen not found, this build has no voice input"
fi

# 5. Sign ad hoc, innermost first for the loose helper, then the whole bundle (as pack.sh does), and verify.
if [ "$DRY_RUN" = 1 ]; then
  echo "pack-ci: DRY_RUN, skipping xattr and codesign"
else
  xattr -cr "$APP"
  [ -f "$APP/Contents/Resources/prodi-listen" ] && codesign --force --sign - "$APP/Contents/Resources/prodi-listen"
  codesign --force --deep --sign - "$APP"
  codesign --verify --deep --strict --verbose=2 "$APP"
fi
echo "packed $VER (Electron $EV) -> source/$APP"
