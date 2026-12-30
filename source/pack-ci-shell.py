#!/usr/bin/env python3
"""Turns an unpacked official Electron.app into the Prodi.app shell, for source/pack-ci.sh.

Works on plain files and Python's plistlib only, so everything here also runs on Linux (the dry run).
Python 3.9 compatible (the macOS runner may use the system Python).

  pack-ci-shell.py rebrand <App.app> <icon.icns>   rename executables and helper apps, rewrite the Info.plist files,
                                                   drop default_app.asar, install the Prodi icon
  pack-ci-shell.py finish  <App.app> <version> <asar-hash>
                                                   write version and ElectronAsarIntegrity into Info.plist
  pack-ci-shell.py fake-shell <dir>                (dry run only) make a small stand-in for Electron.app
"""
import os
import plistlib
import shutil
import sys

NAME = "Prodi"
BUNDLE_ID = "app.daybook.mac"          # kept on purpose: changing it makes macOS ask for permissions again
OLD_ID_PREFIX = "com.github.Electron"
HELPER_SUFFIXES = ["", " (GPU)", " (Plugin)", " (Renderer)"]
MIC_TEXT = "Prodi listens only while you talk to it, to turn what you say into tasks."


def die(msg):
    sys.exit("pack-ci-shell: " + msg)


def load(path):
    with open(path, "rb") as f:
        return plistlib.load(f)


def save(path, data):
    with open(path, "wb") as f:
        plistlib.dump(data, f, fmt=plistlib.FMT_XML, sort_keys=False)


def rebrand(app, icon):
    contents = os.path.join(app, "Contents")
    main_plist = os.path.join(contents, "Info.plist")
    if not os.path.isfile(main_plist):
        die("not an app bundle: " + app)
    info = load(main_plist)
    if info.get("CFBundleExecutable") != "Electron":
        die("expected CFBundleExecutable 'Electron', found %r (is this an official Electron.app?)" % info.get("CFBundleExecutable"))
    electron_version = info.get("CFBundleShortVersionString", "")

    # Main executable.
    macos = os.path.join(contents, "MacOS")
    os.rename(os.path.join(macos, "Electron"), os.path.join(macos, NAME))

    # Helper apps: "Electron Helper (GPU).app" becomes "Prodi Helper (GPU).app", with its executable renamed to match.
    frameworks = os.path.join(contents, "Frameworks")
    for suffix in HELPER_SUFFIXES:
        old = "Electron Helper" + suffix
        new = NAME + " Helper" + suffix
        old_app = os.path.join(frameworks, old + ".app")
        new_app = os.path.join(frameworks, new + ".app")
        if not os.path.isdir(old_app):
            die("helper app missing: " + old_app)
        os.rename(old_app, new_app)
        hmacos = os.path.join(new_app, "Contents", "MacOS")
        if not os.path.isfile(os.path.join(hmacos, old)):
            die("helper executable missing: " + os.path.join(hmacos, old))
        os.rename(os.path.join(hmacos, old), os.path.join(hmacos, new))
        hp = os.path.join(new_app, "Contents", "Info.plist")
        h = load(hp)
        ident = h.get("CFBundleIdentifier", "")
        if not ident.startswith(OLD_ID_PREFIX):
            die("unexpected helper bundle id " + ident)
        h["CFBundleIdentifier"] = BUNDLE_ID + ident[len(OLD_ID_PREFIX):]   # app.daybook.mac.helper
        h["CFBundleName"] = new
        h["CFBundleDisplayName"] = new
        h["CFBundleExecutable"] = new
        h["CFBundleVersion"] = electron_version
        h["CFBundleShortVersionString"] = electron_version
        save(hp, h)
    leftovers = [n for n in os.listdir(frameworks) if n.startswith("Electron Helper")]
    if leftovers:
        die("unrenamed helpers: %r" % leftovers)

    # Main Info.plist.
    info["CFBundleExecutable"] = NAME
    info["CFBundleName"] = NAME
    info["CFBundleDisplayName"] = NAME
    info["CFBundleIdentifier"] = BUNDLE_ID
    info["CFBundleIconFile"] = "electron.icns"          # same file name as before; the file itself is replaced below
    info["LSApplicationCategoryType"] = "public.app-category.productivity"
    info["NSHumanReadableCopyright"] = NAME
    info["NSRequiresAquaSystemAppearance"] = True
    info["CFBundleURLTypes"] = [{"CFBundleURLName": NAME, "CFBundleURLSchemes": ["prodi"]}]
    info["NSCameraUsageDescription"] = "Prodi never uses the camera. You can choose Don't Allow."
    info["NSMicrophoneUsageDescription"] = MIC_TEXT
    info["NSSpeechRecognitionUsageDescription"] = MIC_TEXT
    ats = info.get("NSAppTransportSecurity")
    if isinstance(ats, dict):
        ats.pop("NSAllowsArbitraryLoads", None)          # as pack.sh does with plutil -remove
    info.pop("ElectronAsarIntegrity", None)              # rewritten by "finish" for the Prodi asar
    save(main_plist, info)

    # Resources: no default app, Prodi's icon under the name the plist points to.
    res = os.path.join(contents, "Resources")
    default_asar = os.path.join(res, "default_app.asar")
    if os.path.exists(default_asar):
        os.remove(default_asar)
    if not os.path.isfile(icon):
        die("icon not found: " + icon)
    shutil.copyfile(icon, os.path.join(res, "electron.icns"))
    print("rebranded %s (Electron %s)" % (app, electron_version))


def finish(app, version, asar_hash):
    if not asar_hash or len(asar_hash) != 64 or any(c not in "0123456789abcdef" for c in asar_hash):
        die("asar hash must be 64 lowercase hex characters, got %r" % asar_hash)
    if not version or not version[0].isdigit():
        die("odd version %r" % version)
    p = os.path.join(app, "Contents", "Info.plist")
    info = load(p)
    info["ElectronAsarIntegrity"] = {"Resources/app.asar": {"algorithm": "SHA256", "hash": asar_hash}}
    info["CFBundleShortVersionString"] = version
    info["CFBundleVersion"] = version
    save(p, info)
    print("Info.plist: version %s, asar hash %s" % (version, asar_hash))


def fake_shell(dest):
    """A tiny stand-in with the same layout, plists and a binary holding the fuse sentinel, for the Linux dry run."""
    app = os.path.join(dest, "Electron.app")
    c = os.path.join(app, "Contents")
    os.makedirs(os.path.join(c, "MacOS"))
    os.makedirs(os.path.join(c, "Resources"))
    with open(os.path.join(c, "MacOS", "Electron"), "wb") as f:
        f.write(b"fake")
    open(os.path.join(c, "Resources", "default_app.asar"), "wb").close()
    open(os.path.join(c, "Resources", "electron.icns"), "wb").close()
    save(os.path.join(c, "Info.plist"), {
        "CFBundleDisplayName": "Electron", "CFBundleExecutable": "Electron", "CFBundleIconFile": "electron.icns",
        "CFBundleIdentifier": OLD_ID_PREFIX, "CFBundleName": "Electron", "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": "0.0.0", "CFBundleVersion": "0.0.0",
        "ElectronAsarIntegrity": {"Resources/default_app.asar": {"algorithm": "SHA256", "hash": "0" * 64}},
        "LSApplicationCategoryType": "public.app-category.developer-tools",
        "NSAppTransportSecurity": {"NSAllowsArbitraryLoads": True},
    })
    fw = os.path.join(c, "Frameworks")
    ver = os.path.join(fw, "Electron Framework.framework", "Versions", "A")
    os.makedirs(ver)
    with open(os.path.join(ver, "Electron Framework"), "wb") as f:
        # Same layout fuses.cjs expects: sentinel, version 1, count 9, then one byte per fuse.
        f.write(b"\0" * 64 + b"dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX" + bytes([1, 9]) + b"010010r00" + b"\0" * 64)
    for suffix in HELPER_SUFFIXES:
        name = "Electron Helper" + suffix
        d = os.path.join(fw, name + ".app", "Contents")
        os.makedirs(os.path.join(d, "MacOS"))
        open(os.path.join(d, "MacOS", name), "wb").write(b"fake")
        save(os.path.join(d, "Info.plist"), {"CFBundleIdentifier": OLD_ID_PREFIX + ".helper", "CFBundleName": name,
                                              "CFBundlePackageType": "APPL", "LSUIElement": True})
    print("fake shell in " + dest)


def main(argv):
    if len(argv) >= 4 and argv[1] == "rebrand":
        rebrand(argv[2], argv[3])
    elif len(argv) == 5 and argv[1] == "finish":
        finish(argv[2], argv[3], argv[4])
    elif len(argv) == 3 and argv[1] == "fake-shell":
        fake_shell(argv[2])
    else:
        die(__doc__)


if __name__ == "__main__":
    main(sys.argv)
