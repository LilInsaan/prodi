// Audit log signed in the main process. Fresh profile started with DAYBOOK_TESTING=1; PROFILE_DIR names it. Ends ALL OK.
// A real Spark run (fake service) makes an audited change; the signed log has it, the check passes, then edits are noticed.
import fs from 'node:fs';
import path from 'node:path';
import { ev, send, close, sleep } from './drive.mjs';
import { fakeService, setupSpark, openSparkDock, ask } from './s-sec-lib.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const service = await fakeService((body, n) => {
  const tool = ((body.tools || []).map((t) => t.function && t.function.name).find((name) => /create_task$/.test(name || '')));
  const sawResult = (body.messages || []).some((m) => m.role === 'tool');
  if (!sawResult && tool) return { tool_calls: [{ name: tool, args: { title: 'Audit probe task' } }] };
  return { content: 'Done.' };
});
await sleep(6000);
await setupSpark(service.port);
const before = await ev(`prodiBridge.auditList(600).then((l) => l.length)`);
await openSparkDock();
await ask('Add a task called Audit probe task');
await sleep(4500);
const list = await ev(`prodiBridge.auditList(600)`);
check('the signed log got the Spark change', list.length > before && list.some((e) => e.tool === 'create_task' && e.actor === 'spark'), list.slice(0, 3));
const docLog = await ev(`prodiBridge.load().then((d) => ((d.document || d).settings.audit || []).map((e) => ({ seq: e.seq, hash: e.hash, actor: e.actor, tool: e.tool, decision: e.decision })))`);
check('the document holds the same entry', docLog.some((e) => e.tool === 'create_task'), docLog.slice(0, 3));
const good = await ev(`prodiBridge.auditVerify(${JSON.stringify(docLog)})`);
check('the check passes on an untouched log', good && good.ok === true && good.count >= 1, good);
// The Settings button reads it too.
const forged = docLog.map((e, i) => (i === 0 ? { ...e, hash: 'f'.repeat(64) } : e));
const bad1 = await ev(`prodiBridge.auditVerify(${JSON.stringify(forged)})`);
check('an entry the main process never signed is noticed', bad1 && bad1.ok === false, bad1);
const changed = docLog.map((e, i) => (i === 0 ? { ...e, decision: 'denied' } : e));
check('a changed outcome is noticed', (await ev(`prodiBridge.auditVerify(${JSON.stringify(changed)})`)).ok === false, null);
// The page cannot write the log itself except through append, and cannot read the key.
check('the page has no way to read the audit key', await ev(`typeof prodiBridge.auditKey === 'undefined' && !JSON.stringify(Object.keys(prodiBridge)).includes('Key')`), Object.keys(await ev(`prodiBridge`)));
const dir = path.join(process.env.PROFILE_DIR || '', 'Audit');
if (process.env.PROFILE_DIR) {
  const file = path.join(dir, 'audit.log');
  check('the log file holds no secret key text', fs.existsSync(file) && !/audit-key/.test(fs.readFileSync(file, 'utf8')), null);
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, text.replace('"decision":"done"', '"decision":"denied"'));
  const edited = await ev(`prodiBridge.auditVerify([])`);
  check('editing the log file is noticed', edited && edited.ok === false, edited);
  fs.writeFileSync(file, text);
  const back = await ev(`prodiBridge.auditVerify([])`);
  check('putting it back verifies again', back && back.ok === true, back);
  const lines = text.trim().split('\n');
  fs.writeFileSync(file, lines.slice(0, -1).join('\n') + '\n');
  const cut = await ev(`prodiBridge.auditVerify([])`);
  check('cutting the last entry is noticed', cut && cut.ok === false, cut);
  fs.writeFileSync(file, text);
}
service.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
