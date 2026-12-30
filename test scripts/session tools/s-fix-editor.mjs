// The Scratchbook keeps what you type: a long burst is stored before you pause, typing is stored the moment the window loses the keyboard,
// and a page deleted right after typing keeps its last words. A double click renames a group. A file block pasted into a task becomes its
// attachment, and a stored file stays while another block shows it. Fresh profile, needs the real bridge. Ends ALL OK.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ev, send, close, sleep } from './drive.mjs';
import { typeText, clickAt, rightclick } from './input.mjs';
import { openScratchbook, typeKeys, until, checker, PM } from './scratch.mjs';
import { seedDoc, loadDoc } from './doc.mjs';
const { check, done } = checker();
const today = new Date().toLocaleDateString('en-CA');
await seedDoc((d) => {
  const s = d.settings;
  s.scratchPages = { a: { html: '<p>Alpha</p>', text: 'Alpha' }, b: { html: '<p>Beta</p>', text: 'Beta' } };
  s.scratchGroups = [{ id: 'g1', name: 'Work', color: 'red', collapsed: false }];
  s.scratchTabs = [{ id: 'main', name: '' }, { id: 'a', name: 'Alpha', group: 'g1' }, { id: 'b', name: 'Beta' }];
  d.tasks = [{ id: 'aaaaaaaa-0000-4000-8000-000000000009', title: 'With a file', order: 1, notes: '', notesHtml: '', tags: [], priority: 'none', date: today, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, listId: null, createdAt: new Date().toISOString() }];
});
await openScratchbook();
const openTab = async (name) => { await ev(`(()=>{const t=[...document.querySelectorAll('.sb2-tab')].find(t=>t.querySelector('.sb2-name').textContent===${JSON.stringify(name)});(t.querySelector('button')||t).click()})()`); await sleep(900); };
const stored = (id) => ev(`prodiBridge.load().then((d)=>{const s=(d.document||d).settings;return ((s.scratchPages||{})['${id}']||{}).text||''})`);

// 1. A burst without a pause of 350 ms
await openTab('Alpha');
await ev(`${PM}.editor.commands.focus('end');1`);
const typing = typeKeys(' word'.repeat(16), 70);
let early = ''; for (let i = 0; i < 24 && !early.includes('word'); i++) { await sleep(250); early = await stored('a'); }
let still = true; typing.then(() => { still = false; }); await sleep(0);
check('a long burst is stored before it ends', early.includes('word') && still, early); await typing; await sleep(800);
check('and whole after it', (await stored('a')).endsWith(' word'.repeat(16)), await stored('a'));

// 2. The window loses the keyboard (or closes) right after a key
await typeText(' last words'); await ev(`window.dispatchEvent(new Event('blur'));1`); await sleep(120);
check('typing is stored at once when the window loses the keyboard', (await stored('a')).includes('last words'), await stored('a'));

// 3. A page deleted right after typing
await openTab('Beta');
await ev(`${PM}.editor.commands.focus('end');1`);
const at = await ev(`[...document.querySelectorAll('.sb2-tab')].findIndex(t=>t.querySelector('.sb2-name').textContent==='Beta')`);
await rightclick('.sb2-tab', at); await sleep(400);
await ev(`(()=>{${PM}.editor.commands.insertContentAt(${PM}.editor.state.doc.content.size-1,' unsaved');const b=[...document.querySelectorAll('.sb2-menu button')].find(b=>/^Delete/.test(b.textContent.trim()));b&&b.click();return !!b})()`);
await ev(`(async()=>{for(let i=0;i<20;i++){const b=[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.trim()==='Delete page');if(b){b.click();return !0}await new Promise(r=>setTimeout(r,15))}return !1})()`); await sleep(1200);
let doc = await loadDoc();
const gone = (doc.settings.scratchClosed || [])[0];
check('a deleted page keeps the last words', !!gone && /Beta unsaved/.test(gone.page.text), gone);
check('and leaves nothing behind', !('b' in doc.settings.scratchPages), Object.keys(doc.settings.scratchPages));

// 4. A double click on a group's label
const chip = JSON.parse(await ev(`(()=>{const b=document.querySelector('.sb2-group-chip').getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`));
await clickAt(...chip, { count: 2 }); await sleep(500);
check('a double click opens the name of the group', await ev(`!!document.querySelector('.sb2-group input')`), await ev(`document.querySelector('.sb2-group').outerHTML.slice(0,300)`));
await ev(`document.activeElement.select&&document.activeElement.select();1`); await typeText('Office'); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await sleep(900);
doc = await loadDoc();
check('the group is renamed and not folded', doc.settings.scratchGroups[0].name === 'Office' && !doc.settings.scratchGroups[0].collapsed, doc.settings.scratchGroups);

// 5. File blocks
const FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-file-')), 'note.txt'); fs.writeFileSync(FILE, 'a note\n');
await openTab('Alpha');
await send('DOM.enable'); const root = (await send('DOM.getDocument', { depth: 0 })).result.root;
const input = (await send('DOM.querySelector', { nodeId: root.nodeId, selector: '.scratch-sheet .editor-toolbar input[type=file]' })).result;
await send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [FILE] }); await until(`document.querySelector('.pf-block')`); await sleep(500);
const html = await ev(`${PM}.editor.getHTML()`); const block = (/<div[^>]*data-prodi-file[^>]*><\/div>/.exec(html) || [''])[0];
const place = (/data-path="([^"]+)"/.exec(block) || [])[1] || '';
check('the block names a stored file', !!place && fs.existsSync(place.replace(/&amp;/g, '&')), block);
await ev(`${PM}.editor.commands.insertContentAt(${PM}.editor.state.doc.content.size, ${JSON.stringify(block + '<p></p>')});1`); await sleep(900);
check('two blocks show it', await ev(`document.querySelectorAll('.pf-block').length`) === 2, null);
await ev(`document.querySelector('.pf-block .pf-act.danger').click()`); await sleep(1200);
check('removing one keeps the stored file for the other', fs.existsSync(place), place);
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button')].find(n=>n.getAttribute('aria-label')==='Home');e.click()})()`); await sleep(1200);
await ev(`(()=>{const e=[...document.querySelectorAll('main *')].filter(e=>e.textContent.trim()==='With a file').pop();e.click();return 1})()`); await sleep(1500);
const paste = await ev(`(()=>{const pm=document.querySelector('.tp7 .ProseMirror');if(!pm)return 'no editor';pm.editor.commands.focus();const d=new DataTransfer();d.setData('text/html',${JSON.stringify('<p>see</p>' + block)});pm.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));return pm.editor.getHTML()})()`); await sleep(1200);
const task = (await loadDoc()).tasks.find((t) => t.title === 'With a file');
check('a block pasted into a task becomes its attachment', (task.attachments || []).length === 1 && task.attachments[0].path === place && !/data-prodi-file/.test(task.notesHtml || ''), { paste, a: task.attachments, h: task.notesHtml });
done(); close(); process.exit(0);
