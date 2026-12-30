// Real input through the debug port, for a test copy that is minimized or unfocused (nothing needs the window on screen).
// import { ev, send, sleep, close } from './drive.mjs'; import { click, dblclick, rightclick, typeText, press, rectOf, focusEmulation } from './input.mjs';
import { ev, send, sleep } from './drive.mjs';

export const focusEmulation = (on = true) => send('Emulation.setFocusEmulationEnabled', { enabled: on });
// The box of the first element matching a selector, in page pixels (page zoom is taken into account by getBoundingClientRect).
export const rectOf = async (selector, nth = 0) => {
  const r = await ev(`(() => { const n = document.querySelectorAll(${JSON.stringify(selector)})[${nth}]; if (!n) return null; const b = n.getBoundingClientRect(); return JSON.stringify({ x: b.x, y: b.y, w: b.width, h: b.height }); })()`);
  return r ? JSON.parse(r) : null;
};
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
export async function clickAt(x, y, { count = 1, button = 'left' } = {}) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (let i = 1; i <= count; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: button === 'left' ? 1 : 2, clickCount: i });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: i });
  }
}
const center = async (selector, nth) => { const r = await rectOf(selector, nth); if (!r) throw new Error('not found: ' + selector); return [r.x + r.w / 2, r.y + r.h / 2]; };
export const click = async (selector, nth = 0) => { const [x, y] = await center(selector, nth); await clickAt(x, y); };
export const dblclick = async (selector, nth = 0) => { const [x, y] = await center(selector, nth); await clickAt(x, y, { count: 2 }); };
export const rightclick = async (selector, nth = 0) => { const [x, y] = await center(selector, nth); await clickAt(x, y, { button: 'right' }); };
export const typeText = (text) => send('Input.insertText', { text });
const KEYS = { Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }, Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 } };
export async function press(name, modifiers = 0) {
  const k = KEYS[name] || { key: name, code: name };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers, ...k });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers, ...k });
}
export const selectAll = () => send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 4, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, commands: ['selectAll'] });
