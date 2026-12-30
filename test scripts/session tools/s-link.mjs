// Task <-> CRM link: chip click opens the record; task panel CRM row; link an unlinked task; unlink.
import { ev, shot, close, sleep, send } from './drive.mjs';
const out = '/private/tmp/claude-501/';
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
const click = async (selExpr) => { const r = await ev(`(()=>{const e=${selExpr};if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`); if(!r) return false; await sleep(150); const [x,y]=r; for (const type of ['mouseMoved','mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1,buttons:type==='mousePressed'?1:0}); await sleep(500); return true; };
const key = async (k) => { await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:k}); await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k}); await sleep(300); };
await ev(`[...document.querySelectorAll('.view-link')].find(e=>/^Today/.test(e.textContent.trim()))?.click()`); await sleep(1000);
console.log('chip click', await click(`document.querySelector('.task-meta .sc-chip')`));
await sleep(900);
console.log('route is CRM record:', await ev(`!!document.querySelector('.crm-page') + ' ' + (document.querySelector('.crm-page h1, .crm-record h1, .crm-page h2')?.textContent||'')`));
await shot(out+'link-1.png');
// back to Today, open a task panel
await ev(`[...document.querySelectorAll('.view-link')].find(e=>/^Today/.test(e.textContent.trim()))?.click()`); await sleep(900);
console.log('open task', await click(`[...document.querySelectorAll('.task-row, .task')].find(e=>/Call Lina Haddad/.test(e.textContent))`));
await sleep(700); await shot(out+'link-2.png');
console.log('panel row', await ev(`document.querySelector('.tp7-row[data-row=crm]')?.textContent`));
// unlink
console.log('unlink', await click(`[...document.querySelectorAll('.tp7-row[data-row=crm] .sc-small')].find(e=>/Unlink/.test(e.textContent))`));
console.log('after unlink', await ev(`document.querySelector('.tp7-row[data-row=crm]')?.textContent`));
// link again via search
console.log('open picker', await click(`document.querySelector('.tp7-row[data-row=crm] .sc-add')`));
await sleep(500); await shot(out+'link-3.png');
await ev(`(()=>{const i=document.querySelector('.sc-input');i.focus();})()`);
await send('Input.insertText',{text:'Nort'}); await sleep(800); await shot(out+'link-4.png');
console.log('results', await ev(`[...document.querySelectorAll('.sc-result')].map(e=>e.textContent).join(' | ')`));
console.log('escape closes', (await key('Escape'), await ev(`!document.querySelector('.sc-pop')`)), 'panel still open', await ev(`!!document.querySelector('.tv-frame')`));
console.log('open picker again', await click(`document.querySelector('.tp7-row[data-row=crm] .sc-add')`));
await send('Input.insertText',{text:'Nort'}); await sleep(800);
console.log('pick', await click(`document.querySelector('.sc-result')`));
console.log('linked', await ev(`document.querySelector('.tp7-row[data-row=crm]')?.textContent`));
await sleep(300); await shot(out+'link-5.png');
close();
