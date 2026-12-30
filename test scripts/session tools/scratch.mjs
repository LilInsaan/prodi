// Opens the Scratchbook in a test copy and waits until its editor is really there. A minimized copy is slow to change pages, so a fixed
// sleep after the click is not enough: keys typed too early land on the page before it.
import { ev, send, sleep } from './drive.mjs';
import { focusEmulation } from './input.mjs';
export const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
export async function openScratchbook() {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await focusEmulation(true);
  for (let i = 0; i < 150; i++) {
    if (i % 25 === 0) await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>n.getAttribute('aria-label')==='Scratchbook');e&&e.click()})()`);
    await sleep(100);
    if (await ev(`!!(${PM}&&${PM}.editor&&!${PM}.editor.isDestroyed)`) === true) { await sleep(500); return; }
  }
  throw new Error('the Scratchbook did not open');
}
// Types text one real key at a time, so shortcuts, input rules and autocorrect all see it.
export async function typeKeys(text, gap = 25) {
  for (const c of text) {
    const key = c === '\n' ? { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' } : { key: c, code: c === ' ' ? 'Space' : undefined, text: c, unmodifiedText: c, windowsVirtualKeyCode: c === ' ' ? 32 : /[a-z0-9]/i.test(c) ? c.toUpperCase().charCodeAt(0) : 0 };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key, text: undefined, unmodifiedText: undefined });
    if (gap) await sleep(gap);
  }
}
// Waits for an expression to become true (up to ms).
export async function until(expression, ms = 4000) {
  for (let t = 0; t < ms; t += 100) { if (await ev(`!!(${expression})`) === true) return true; await sleep(100); }
  return false;
}
export function checker() {
  let bad = 0;
  const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
  return { check, done: () => console.log(bad ? 'FAILED ' + bad : 'ALL OK') };
}
