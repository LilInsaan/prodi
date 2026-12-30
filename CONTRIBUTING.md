# Contributing

Thank you for helping. Prodi is a one-person project, so small, focused changes are easiest to review.

1. Open an issue first for anything big.
2. The interface is built from the modules and hooks in `source/crm-page/`; never edit `source/app/app/index.html` by hand. Write plain sentence case, no emoji, no em dashes, and every string in English, Spanish, Turkish and Arabic.
3. Run the checks you can: `python3 source/crm-page/inject.py`, `node source/csp.cjs source/app/app/index.html`, `node --experimental-vm-modules "test scripts/checkjs.cjs" source/app/app/index.html`, `node tools/scan-secrets.mjs`, and for the server `cd multiuser/server && node --test` (Node 24).
4. Never include keys, tokens or personal data in a commit, an issue or a screenshot.
5. By contributing you agree your work is released under the MIT licence.
