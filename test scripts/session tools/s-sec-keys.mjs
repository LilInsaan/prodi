// AI keys stay in the main process. Run on a fresh profile started with DAYBOOK_TESTING=1 (safeStorage has a plain fallback on Linux).
// The page gets a placeholder, never the key; the fake service still receives the real key; the document, backups and page
// storage never hold it. Ends ALL OK. Never uses a real key.
import fs from 'node:fs';
import path from 'node:path';
import { ev, send, close, sleep } from './drive.mjs';
import { fakeService, FAKE_KEY, setupSpark, openSparkDock, ask } from './s-sec-lib.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const service = await fakeService();
await sleep(6000); // a new profile settles its first saves
await setupSpark(service.port);

check('the page gets a placeholder, not the key', (await ev(`prodiBridge.secretGet('prodi.aiKey.custom')`)) === 'prodi-key:custom', await ev(`prodiBridge.secretGet('prodi.aiKey.custom')`));
check('the page can not read other secrets', (await ev(`prodiBridge.secretGet('sync.token')`)) === '', null);
check('the page can not store an odd name', (await ev(`prodiBridge.secretSet('../evil', 'x')`)) === false, null);
check('page storage holds no key', await ev(`!Object.keys(localStorage).some((k) => k.startsWith('prodi.aiKey.')) && !JSON.stringify(localStorage).includes('sk-fake')`), null);

await openSparkDock();
await ask('Say pong');
await sleep(2500);
const chats = service.seen.filter((s) => s.url.includes('chat/completions'));
check('Spark reached the fake service', chats.length >= 1, [service.seen.map((s) => s.url), await ev(`(document.querySelector('.sp-dock')||{}).innerText`)]);
check('the service got the real key', chats.length && chats[0].headers.authorization === 'Bearer ' + FAKE_KEY, chats[0] && chats[0].headers.authorization);
check('no placeholder reached the service', !service.seen.some((s) => JSON.stringify(s.headers).includes('prodi-key:') || s.body.includes('prodi-key:')), null);
check('the key did not reach the page text', await ev(`!document.body.innerText.includes(${JSON.stringify(FAKE_KEY)})`), null);

// The document the page keeps, its saved file and the backups.
const doc = await ev(`prodiBridge.load().then((d) => JSON.stringify(d))`);
check('the document holds no key', !doc.includes(FAKE_KEY), null);
const profile = process.env.PROFILE_DIR;
if (profile) {
  const files = [path.join(profile, 'prodi.json'), ...(fs.existsSync(path.join(profile, 'Backups')) ? fs.readdirSync(path.join(profile, 'Backups')).map((n) => path.join(profile, 'Backups', n)) : [])];
  check('prodi.json and backups hold no key', files.every((f) => !fs.existsSync(f) || !fs.readFileSync(f, 'utf8').includes(FAKE_KEY)), files);
  const secrets = fs.readFileSync(path.join(profile, 'secrets.json'), 'utf8');
  check('secrets.json holds it sealed, not as text', !secrets.includes(FAKE_KEY) && secrets.includes('prodi.aiKey.custom'), secrets.slice(0, 80));
}

// A key found in the document moves out on the next start: seeded by the check, read after a restart (see the second run).
await ev(`prodiBridge.secretSet('prodi.aiKey.custom', '')`);
check('removing a key empties the placeholder', (await ev(`prodiBridge.secretGet('prodi.aiKey.custom')`)) === '', null);
service.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
