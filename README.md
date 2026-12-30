<p align="center"><a href="https://adamalmajd.github.io/prodi/"><img src="docs/cover.jpg" alt="Prodi, a free and open-source task workspace, showing today's tasks" width="100%"></a></p>

# Prodi: a free, open-source task manager for Mac, Windows and Linux

[![Latest release](https://img.shields.io/github/v/release/AdamAlMajd/prodi?label=release&color=2f7cf6)](https://github.com/AdamAlMajd/prodi/releases/latest) [![CI](https://github.com/AdamAlMajd/prodi/actions/workflows/ci.yml/badge.svg)](https://github.com/AdamAlMajd/prodi/actions/workflows/ci.yml) [![MIT licence](https://img.shields.io/github/license/AdamAlMajd/prodi)](LICENSE)

Prodi is a local-first workspace that keeps your tasks, notes and focus time together. No account, and your data stays on your computer.

I am a ClickUp power user who got fed up with its limitations, so I built the workspace I wanted.

**[Website](https://adamalmajd.github.io/prodi/)** · **[Download](https://github.com/AdamAlMajd/prodi/releases/latest)** · Made with ❤️ by [Adam AlMajd](https://www.linkedin.com/in/adamsliprofile/) · Part of [Lil Insaan Initiative](https://adamalmajd.github.io/)

## What is inside

- Tasks and lists: Today, Scheduled, Upcoming, Completed, due dates, repeats, priorities, tags, steps, notes and attachments.
- Scratchbook: named pages as tabs, groups and colours, slash commands, checklists, bullet and numbered lists, files inside the page.
- Focus: a timer tied to tasks, with a menu bar countdown.
- Spark: an assistant that reads and acts on your tasks, only when you open it. You bring your own AI key; it stays in your system's keychain.
- CRM, Statistics and Rewards.
- Seasonal touches: a countdown to occasions through the year, and a Christmas mode in December.
- Teams (optional): run your own server (`multiuser/`), share lists, assign tasks, comment, attach files. See `multiuser/deploy/DEPLOY.md`.

## Screenshots

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/home-dark.jpg"><img src="docs/home.jpg" alt="Prodi home screen with today's tasks and agenda"></picture>

| Scratchbook | Statistics |
| --- | --- |
| ![Notes page with a checklist](docs/scratchbook.jpg) | ![Focus time for the week](docs/statistics.jpg) |
| **CRM** | **Dark mode** |
| ![CRM overview with pipeline](docs/crm.jpg) | ![Prodi home screen in dark mode](docs/home-dark.jpg) |

Screenshots use sample data.

## Download

From the [latest release](https://github.com/AdamAlMajd/prodi/releases/latest):

| System | File |
| --- | --- |
| Mac, Apple silicon (M1 and newer) | `Prodi-<version>-arm64.zip` |
| Windows 10 and 11, 64-bit (early) | `Prodi-Setup-<version>.exe` |
| Linux, 64-bit (early) | `Prodi-<version>-linux-x86_64.AppImage` or `Prodi-<version>-linux-x64.tar.gz` |

Each file has a `.sha256` file next to it to check the download, for example `shasum -a 256 -c Prodi-<version>-arm64.zip.sha256`.

## First open on Windows

The installer is not signed with a paid certificate, so Windows SmartScreen warns: choose More info, then Run anyway. Your data lives in `%APPDATA%\Prodi`.

## First open on Linux

Run `chmod +x Prodi-*.AppImage`, then open it (some systems need the `libfuse2` package). Or unpack the `.tar.gz` and run `prodi`. AI keys are kept in the system keyring (GNOME Keyring or KWallet). Your data lives in `~/.config/Prodi`.

## Only on the Mac for now

Voice input, spelling suggestions, the Shortcuts link for Do Not Disturb, the notch and changing the Dock icon. Opening at login works on the Mac and Windows.

## First open on the Mac

Prodi is free and open source, and it is not signed with a paid Apple developer certificate, so macOS warns the first time. Do this once:

1. Unzip it and drag Prodi to your Applications folder.
2. Open Terminal and run:

```bash
xattr -cr /Applications/Prodi.app
```

3. Open Prodi. macOS may ask once for access to the keychain ("Prodi Safe Storage"): choose Always Allow. It asks again after each update, because the app is signed ad hoc.

If you prefer: right-click Prodi, choose Open, then Open. On macOS 15 and later you may need System Settings, Privacy & Security, then Open Anyway.

Your data lives in `~/Library/Application Support/Prodi`. Do not use an app cleaner with "remove related files" on Prodi, because that deletes your tasks and notes. Prodi keeps a dated backup there every day.

## Build from source

You need a Mac with Node.js and Python 3. The interface is built from the files in `source/crm-page/`:

```bash
python3 source/crm-page/inject.py
node source/csp.cjs source/app/app/index.html
```

The main process is in `source/app/`, newer interface code in `source/crm-page/`, the team server in `multiuser/`. Never edit `source/app/app/index.html` by hand. Releases are built on GitHub from a tag; see `docs/RELEASING.md`.

Windows and Linux packages: `cd source/desktop && npm ci && npm run dist`. They land in `source/dist-desktop/`.

## Questions and answers

**Is Prodi a ClickUp alternative?** For personal tasks, notes and focus time, it can be. It is a small, one-person project, not a full replacement for a large team, and it is not affiliated with ClickUp.

**Does it work offline?** Yes. Only team sharing, the AI assistant and other services you connect need a network.

**Is it free?** Yes, under the MIT licence. The AI assistant is optional and uses your own key, which your AI provider may charge for.

**Are the Windows and Linux versions ready?** They are early and have not been tested on real computers yet. Please [report what you find](https://github.com/AdamAlMajd/prodi/issues).

**Does it run on Intel Macs?** No, it needs Apple silicon and macOS 13 or newer.

## Contributing and security

Read `CONTRIBUTING.md`. To report a security problem, read `SECURITY.md`. Please do not open a public issue for it.

## Also by me

[Clipshelf](https://github.com/AdamAlMajd/clipshelf): a free, open-source clipboard history for Mac, Windows and Linux.

## Licence

MIT, see `LICENSE`. Fonts, pictures, sounds and libraries keep their own licences: see `NOTICE.md` and `THIRD-PARTY-NOTICES.md`.
