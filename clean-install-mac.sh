#!/bin/zsh
# Clean install of Prodi on a Mac, WITHOUT touching your data.
#
# What it does:
#   1. Quits Prodi if it is running.
#   2. Copies your data to a dated backup folder on the Desktop (a copy; nothing is moved or deleted).
#   3. Removes only the OLD app (/Applications/Prodi.app and ~/Applications/Prodi.app).
#   4. Installs the Prodi.app that sits next to this script, clears the download quarantine flag, opens it.
#
# What it never does: it never deletes or edits "~/Library/Application Support/Prodi" (your tasks, notes, attachments, backups).
#
# Run it from Terminal (see START-HERE.md for the exact line):
#   zsh clean-install-mac.sh
set -u
HERE="${0:A:h}"
NEW_APP="$HERE/Prodi.app"; [ -d "$NEW_APP" ] || NEW_APP="$HERE/../Prodi.app"
DATA="$HOME/Library/Application Support/Prodi"
STAMP="$(date +%Y-%m-%d-%H%M%S)"
BACKUP="$HOME/Desktop/Prodi-data-backup-$STAMP"

say() { print -P "%F{green}==>%f $*"; }
warn() { print -P "%F{yellow}!!%f $*"; }
die() { print -P "%F{red}XX%f $*"; exit 1; }

[ -d "$NEW_APP" ] || die "Prodi.app was not found next to this script ($HERE). Unzip the whole zip first, then run the script from the unzipped folder."
[ "$(uname)" = "Darwin" ] || die "This script is for macOS only."
[ "$(uname -m)" = "arm64" ] || warn "This build is for Apple silicon (M1 and newer). It may not open on an Intel Mac."

# The new app must not be the installed one: step 3 removes that.
case "${NEW_APP:A}" in
  /Applications/Prodi.app|"$HOME/Applications/Prodi.app") die "The new Prodi.app is in the Applications folder already. Move the unzipped folder somewhere else (for example Downloads) and run the script from there. Nothing was changed." ;;
esac

# 1. Quit Prodi
say "1/5 Quitting Prodi if it is open"
osascript -e 'tell application "Prodi" to quit' >/dev/null 2>&1 || true
for i in {1..40}; do
  pgrep -f "Prodi.app/Contents/MacOS/Prodi" >/dev/null || break
  sleep 0.5
done
pkill -f "Prodi.app/Contents/MacOS/Prodi" >/dev/null 2>&1 || true
sleep 1

# 2. Back up the data (copy only)
say "2/5 Backing up your data (a copy only)"
if [ -d "$DATA" ]; then
  ditto "$DATA" "$BACKUP/Application Support/Prodi" || die "Backup failed. Nothing was removed. Stopping."
  defaults export app.daybook.mac "$BACKUP/app.daybook.mac.plist" >/dev/null 2>&1 || true
  print "    Backup: $BACKUP"
else
  warn "No data folder found at: $DATA"
  warn "If you expected your data to be here, STOP now and press Control+C. Your data may be in a folder like ~/Desktop/OLDDD/Prodi (see START-HERE.md, part 3)."
  print -n "    Continue and install anyway? [y/N] "
  read -r ans
  [ "$ans" = "y" ] || [ "$ans" = "Y" ] || die "Stopped. Nothing was changed."
fi

# 3. Remove the old app only
say "3/5 Removing the old app (not your data)"
rm -rf /Applications/Prodi.new.app
ditto "$NEW_APP" /Applications/Prodi.new.app || { rm -rf /Applications/Prodi.new.app; die "Could not copy the new app to /Applications. The old app is still there."; }
for old in "/Applications/Prodi.app" "$HOME/Applications/Prodi.app"; do
  if [ -d "$old" ]; then
    print "    removing $old (version $(defaults read "$old/Contents/Info.plist" CFBundleShortVersionString 2>/dev/null))"
    rm -rf "$old" || die "Could not remove $old. Close Prodi and try again."
  fi
done
# Other copies are listed, never deleted automatically.
OTHERS=$(mdfind "kMDItemCFBundleIdentifier == 'app.daybook.mac'" 2>/dev/null | grep -v -e "^$HERE" -e "^/Applications/Prodi.new.app" || true)
if [ -n "$OTHERS" ]; then
  warn "Other copies of Prodi were found. They were left alone. Delete them by dragging to the Bin if you do not need them:"
  print "$OTHERS" | sed 's/^/      /'
fi

# 4. Install the new app
say "4/5 Installing the new app"
mv /Applications/Prodi.new.app /Applications/Prodi.app || die "Could not put the new app in place. It is at /Applications/Prodi.new.app."
xattr -cr /Applications/Prodi.app
codesign --verify --deep --strict /Applications/Prodi.app 2>/dev/null && print "    signature OK" || warn "Signature check did not pass; the app may still open (right-click, Open)."

# 5. Open
say "5/5 Opening Prodi"
open /Applications/Prodi.app
print ""
print "Done. Installed Prodi $(defaults read /Applications/Prodi.app/Contents/Info.plist CFBundleShortVersionString)."
print "Your data was NOT touched. A safety copy is at: $BACKUP"
print ""
print "Notes:"
print "  - macOS may ask once for the keychain (Prodi Safe Storage). Choose Always Allow."
print "  - If macOS says the app cannot be opened: right-click Prodi in Applications, choose Open, then Open."
print "  - Never use App Cleaner (or similar) with 'remove related files' on Prodi: that deletes your data."
