// The document of a test copy, for checks that seed it. A new profile saves itself several times in its first seconds, and the page
// keeps its own copy, so a document saved too early is overwritten by the page's next save. seedDoc waits until those saves settle, saves,
// reloads the page and makes sure the seed is really there.
import { ev, send, sleep } from './drive.mjs';

export const loadDoc = async () => JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
export async function settled() {
  for (let last = 0, still = 0, n = 0; still < 4 && n < 60; n++) { const u = (await loadDoc()).updatedAt; still = u === last ? still + 1 : 0; last = u; await sleep(400); }
}
// change(doc) edits the document in place. Returns the document after the reload.
export async function seedDoc(change, wait = 4500) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await settled();
    const doc = await loadDoc();
    change(doc);
    const mark = Math.max(Date.now(), doc.updatedAt + 1);
    doc.updatedAt = mark;
    doc.settings.seedMark = mark;
    await ev(`prodiBridge.save(${JSON.stringify(doc)}); 1`); await sleep(150);
    await send('Page.reload'); await sleep(wait);
    const now = await loadDoc();
    if (now.settings.seedMark === mark) return now;
  }
  throw new Error('the seed was overwritten by the page every time');
}
