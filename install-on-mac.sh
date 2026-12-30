#!/bin/zsh
# Builds Prodi from this folder and installs it, on the owner's Mac. Run from Terminal:
#   zsh "<this folder>/install-on-mac.sh"
# What it does: checks the page, packs and signs source/dist/Prodi.app (pack.sh, uses /Applications/Prodi.app as the Electron shell),
# quits Prodi, backs up the document, replaces /Applications/Prodi.app, verifies the signature, opens it, puts a copy of the new
# app at this folder's root (so the folder is again "everything"), and cleans up build leftovers.
set -e
HERE="${0:A:h}"; cd "$HERE"
[ -d /Applications/Prodi.app ] || { echo "Needs the current Prodi in /Applications (used as the Electron shell)."; exit 1; }
BID=$(defaults read /Applications/Prodi.app/Contents/Info.plist CFBundleIdentifier)
DATA="$HOME/Library/Application Support/Prodi"

echo "1/6 Checking the page"
[ -d source/tools/node_modules ] || (cd source/tools && npm install --silent)
python3 source/crm-page/inject.py >/dev/null
node --experimental-vm-modules "test scripts/checkjs.cjs" source/app/app/index.html 2>/dev/null | grep -q "bad 0" || { echo "Syntax check failed"; exit 1; }

echo "2/6 Packing and signing"
(cd source && ./pack.sh)

echo "3/6 Quitting Prodi and backing up your data"
osascript -e "tell application id \"$BID\" to quit" 2>/dev/null || true
for i in {1..40}; do pgrep -f "/Applications/Prodi.app/Contents/MacOS/Prodi" >/dev/null || break; sleep 0.5; done
pgrep -f "/Applications/Prodi.app/Contents/MacOS/Prodi" >/dev/null && { echo "Prodi is still open. Quit it, then run this again. Nothing was changed."; exit 1; }
[ -f "$DATA/prodi.json" ] && cp "$DATA/prodi.json" "$DATA/prodi.before-$(node -p "require('./source/app/package.json').version").json"

echo "4/6 Installing"
rm -rf /Applications/Prodi.new.app
ditto source/dist/Prodi.app /Applications/Prodi.new.app
rm -rf /Applications/Prodi.app && mv /Applications/Prodi.new.app /Applications/Prodi.app && xattr -cr /Applications/Prodi.app
codesign --verify --deep --strict /Applications/Prodi.app

echo "5/6 Opening Prodi"
open /Applications/Prodi.app

echo "6/6 Tidying this folder"
rm -rf Prodi.app && ditto /Applications/Prodi.app Prodi.app
rm -rf source/dist source/tools/node_modules
find . -name __pycache__ -type d -prune -exec rm -rf {} + ; find . -name .DS_Store -delete
echo "Installed Prodi $(defaults read /Applications/Prodi.app/Contents/Info.plist CFBundleShortVersionString)."
