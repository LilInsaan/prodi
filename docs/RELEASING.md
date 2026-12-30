# Releasing Prodi

Prodi is distributed as a zip on GitHub Releases. There is no Apple Developer account, so the app is signed ad hoc and not notarized.
GitHub Actions builds it on an Apple silicon runner; nothing needs to be built by hand.

## Make a release

1. Set the new number in `source/app/package.json` (`version`). The tag must equal it with a `v` in front.
2. Run the page build and commit the result (CI fails when `index.html` is not the built page):
   `python3 source/crm-page/inject.py && node source/csp.cjs source/app/app/index.html`.
3. Commit and push to the main branch. Wait for the CI workflow to go green.
4. Tag and push the tag:
   ```
   git tag v1.6.1
   git push origin v1.6.1
   ```
5. The Release workflow (`.github/workflows/release.yml`) runs on the tag: it checks the tag against `package.json`, checks the page and the sync
   copies, runs `source/pack-ci.sh`, zips with `ditto`, and creates the release with `Prodi-<version>-arm64.zip` and `Prodi-<version>-arm64.zip.sha256`.
   A second job then packs Windows and Linux from the same source (`source/desktop`, electron-builder, unsigned) and adds those files to the release.
   A tag with a dash (`v1.7.0-beta1`) is marked as a pre-release.

If the workflow fails after the tag exists, fix the problem, then move the tag (`git tag -f v1.6.1 && git push -f origin v1.6.1`) or delete the tag
and the draft release and tag again. Re-running the workflow on an existing release replaces the two files.

## What the CI build is

`source/pack-ci.sh` does what `source/pack.sh` does, without needing an installed Prodi.app or a local signing identity:

- downloads the official Electron darwin-arm64 zip for the version in `source/ELECTRON_VERSION` and checks it against Electron's published SHA-256 list,
- renames it to Prodi.app (bundle id `app.daybook.mac`, helper apps `Prodi Helper`, `(GPU)`, `(Renderer)`, `(Plugin)`, the Prodi icon, the usage texts),
- packs `source/app` into `app.asar`, writes its integrity hash into `Info.plist`, sets the Electron fuses (`source/fuses.cjs`), writes the version,
- copies `source/native/prodi-listen` (the prebuilt dictation helper) into Resources,
- signs ad hoc with `codesign --force --deep --sign -` and verifies the signature.

To change the Electron version, edit `source/ELECTRON_VERSION` (and test a build before tagging).

Try the script without a Mac: `DRY_RUN=1 source/pack-ci.sh` does everything except the download and `codesign` (it uses a small stand-in for Electron).
With a zip you already have: `DRY_RUN=1 ELECTRON_ZIP=/path/electron-v44.10.1-darwin-arm64.zip source/pack-ci.sh`. CI runs the plain dry run on every push.

## What users do on first open

The app is not notarized, so macOS Gatekeeper blocks a downloaded copy the first time ("Apple could not verify..."). Tell users to do one of these:

- In Terminal, after moving Prodi.app to Applications: `xattr -cr /Applications/Prodi.app`, then open it. This works on every macOS version.
- Or right-click Prodi.app, choose Open, then Open. On macOS 15 and later that may not offer the button: open System Settings, Privacy & Security,
  scroll to the message about Prodi and choose Open Anyway.

Check the download with `shasum -a 256 -c Prodi-<version>-arm64.zip.sha256` in the folder holding both files.

## Why the app asks for keychain access

Prodi keeps its secrets (AI keys, sync sign-in) encrypted with a key that Electron stores in the login keychain, in an item called "Prodi Safe Storage".
macOS lets an app use a keychain item without asking only when it recognizes the app by its code signature. An ad hoc signature has no certificate:
its identity is a hash of the exact build. So:

- the first time a build opens, macOS asks to allow keychain access (and later microphone and speech recognition when voice input is first used);
- every new build, whether built on GitHub or on the Mac, is a different identity, so the question comes back once after each update. Choose Always Allow.
  The stored data is not lost; the same keychain item is reused.

A build signed with a stable certificate keeps its answers across updates. That is why `install-on-mac.sh` signs with "Prodi Local Signing"
(made once by `setup-signing.sh`). That certificate lives only on the owner's Mac, so the GitHub builds cannot use it. Changing the bundle id would also
reset the answers, so it stays `app.daybook.mac`.
