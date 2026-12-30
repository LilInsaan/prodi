#!/bin/bash
# Packs app/ into dist/Prodi.app, using the installed Prodi.app as the Electron shell, then signs it ad hoc.
# First time: cd tools && npm install   (gets the asar packer). Then edit app/, run ./pack.sh, install dist/Prodi.app.
set -e
cd "$(dirname "$0")"
for f in app/main.js app/menu-words.js app/atomic-write.js app/attach-copy.js app/secret-store.js app/audit-log.js app/spell.js app/window-layout.js app/cli/prodi.js app/preload.js app/ai-proxy.js app/connector-tools.js app/connector-server.js app/mcp-host.js app/start.js app/crm/*.cjs app/sync/*.cjs app/sync/*/*.cjs; do node --check "$f"; done
node csp.cjs app/app/index.html
find app -name .DS_Store -delete
rm -rf dist; mkdir dist; ditto /Applications/Prodi.app dist/Prodi.app
rm -f dist/Prodi.app/Contents/Resources/app.asar
node fuses.cjs "dist/Prodi.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework"
plutil -remove NSAppTransportSecurity.NSAllowsArbitraryLoads dist/Prodi.app/Contents/Info.plist 2>/dev/null || true
tools/node_modules/.bin/asar pack app dist/Prodi.app/Contents/Resources/app.asar
HASH=$(node hash.cjs dist/Prodi.app/Contents/Resources/app.asar)
plutil -replace 'ElectronAsarIntegrity.Resources/app\.asar.hash' -string "$HASH" dist/Prodi.app/Contents/Info.plist
VER=$(node -p "require('./app/package.json').version")
plutil -replace CFBundleShortVersionString -string "$VER" dist/Prodi.app/Contents/Info.plist
plutil -replace CFBundleVersion -string "$VER" dist/Prodi.app/Contents/Info.plist
xattr -cr dist/Prodi.app
# Sign with the permanent local identity when it exists (made once by setup-signing.sh), so macOS keeps keychain and
# microphone permissions across reinstalls. Falls back to ad hoc signing.
ID="Prodi Local Signing"
if security find-identity -v -p codesigning 2>/dev/null | grep -q "$ID"; then SIGN="$ID"; else SIGN="-"; fi
codesign --force --deep --sign "$SIGN" dist/Prodi.app
echo "packed $VER"
