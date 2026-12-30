// Spark's answers belong to their conversation: leaving mid-answer, two at once, Stop, Clear, and what the person sees when the service fails.
// Fresh profile, fake local service, never a real key. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { typeText } from './input.mjs';
import { fakeService, setupSpark, openSparkDock, ask } from './s-sec-lib.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const slow = (word, n = 24) => ({ stream: Array.from({ length: n }, (_, i) => word + i + ' '), gap: 300 });
const service = await fakeService((body) => {
  const q = String([...(body.messages || [])].reverse().find((m) => m.role === 'user').content);
  if (/slow/.test(q)) return slow('alpha');
  if (/long/.test(q)) return slow('beta', 30);
  if (/refuse/.test(q)) return { status: 500, error: 'The model fell over.' };
  if (/overload/.test(q)) return { stream: ['Half an '], fail: 'Overloaded, try later.' };
  if (/broken/.test(q)) return { stream: ['Cut off '], gap: 200, fail: 'break' };
  if (/silent/.test(q)) return { content: '' };
  return { content: 'Quick answer.' };
});
const asked = () => service.seen.filter((s) => s.url.includes('chat/completions')).map((s) => JSON.parse(s.body).messages);
await sleep(5000);
await setupSpark(service.port);
const side = (n) => ev(`(()=>{const e=[...document.querySelectorAll('.sidebar button, .sidebar a, nav button, nav a')].find(b=>b.textContent.trim()===${JSON.stringify(n)});e&&e.click();return !!e})()`);
const rail = (n) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(n)});e&&e.click();return !!e})()`);
const dock = () => ev(`(document.querySelector('.sp-dock .ta7-list')||{}).innerText || ''`);
const last = () => ev(`([...document.querySelectorAll('.sp-dock .ta7-msg')].pop()||{}).innerText || ''`);
const stopShown = () => ev(`!!document.querySelector('.sp-dock .ta7-send[aria-label="Stop"]')`);
const saved = () => ev(`prodiBridge.load().then((d) => (d.document || d).settings.nativeAsk || {})`);

await openSparkDock();
await ask('slow question'); await sleep(1200);
check('the answer shows while it is written', /alpha0/.test(await dock()), await dock());
await side('Today'); await sleep(700);
check('the panel stays with its page', await ev(`!document.querySelector('.sp-dock') && document.querySelector('.tb-spark').getAttribute('aria-pressed') === 'false'`), null);
await ev(`document.querySelector('.tb-spark').click()`); await sleep(500);
await ask('quick question'); await sleep(900);
check('a second conversation answers at the same time', /Quick answer/.test(await dock()), await dock());
await rail('Scratchbook'); await sleep(500);
await ev(`document.querySelector('.sp-dock') || document.querySelector('.tb-spark').click()`); await sleep(400); // one panel at a time: Today's took over
check('coming back shows the answer still being written', /alpha\d/.test(await last()) && await stopShown(), await dock());
await sleep(6000);
check('and its end', /alpha23/.test(await last()) && !(await stopShown()), await last());
let doc = await saved();
check('both conversations are saved whole', Object.values(doc).some((l) => l.length === 2 && /alpha23/.test(l[1].text)) && Object.values(doc).some((l) => l.length === 2 && l[1].text === 'Quick answer.'), doc);

await ask('long question'); await sleep(1500);
await ev(`document.querySelector('.sp-dock .ta7-send[aria-label="Stop"]').click()`); await sleep(500);
check('Stop keeps what was written', /beta0/.test(await last()) && !(await stopShown()), await last());

await ask('please refuse'); await sleep(700);
check('a refusal shows the reason', /The model fell over/.test(await last()), await last());
await ask('hello again'); await sleep(700);
check('a failed answer is not sent back as something Spark said', !JSON.stringify(asked().pop()).includes('fell over'), null);
await ask('overload please'); await sleep(700);
check('an error inside the stream is shown, with the text so far', /Half an/.test(await last()) && /Overloaded, try later/.test(await last()), await last());
await ask('broken please'); await sleep(1000);
check('a cut connection says so and keeps the text', /Cut off/.test(await last()) && /Could not reach/.test(await last()), await last());
await ask('silent please'); await sleep(700);
check('an empty answer is not an empty bubble', /could not answer/.test(await last()), await last());

await ask('my key is sk-' + 'proj-' + 'abcdefghij'.repeat(4)); await sleep(700);
doc = JSON.stringify(await saved());
check('a key pasted in the panel is not kept', !doc.includes('abcdefghijklmnopqrstuvwxyz0123'), null);

await ask('slow question two'); await sleep(900);
await ev(`document.querySelector('.sp-dock [aria-label="Clear this conversation"]').click()`); await sleep(5000);
check('a cleared conversation stays cleared', await ev(`!document.querySelector('.sp-dock .ta7-msg')`) && !JSON.stringify(await saved()).includes('question two'), await dock());

// The Spark page: Stop keeps the text, and a new chat does not have to wait for the first one.
await ev(`document.querySelector('.sp-dock [aria-label="Open the Spark page"]').click()`); await sleep(900);
const pageAsk = async (t) => { await ev(`document.querySelector('.sp7-compose textarea').focus()`); await typeText(t); await sleep(250); await ev(`document.querySelector('.sp7-compose .ta7-send').click()`); };
const page = () => ev(`(document.querySelector('.sp7')||{}).innerText || ''`);
check('no Spark button on the Spark page', await ev(`!!document.querySelector('.sp7') && !document.querySelector('.tb-spark')`), null);
await pageAsk('long page question'); await sleep(1500);
await ev(`document.querySelector('.sp7-compose .ta7-send[aria-label="Stop"]').click()`); await sleep(600);
check('Spark page: Stop keeps what was written', /beta0/.test(await page()) && !/Something went wrong/.test(await page()), (await page()).slice(-200));
await ev(`[...document.querySelectorAll('.sp7 .s31-hub-item')].find((b) => b.textContent.trim() === 'Ask Spark').click()`); await sleep(400);
await pageAsk('slow page question'); await sleep(900);
await ev(`[...document.querySelectorAll('.sp7 .s31-hub-item')].find((b) => b.textContent.trim() === 'Ask Spark').click()`); await sleep(400);
await pageAsk('quick page question'); await sleep(900);
check('Spark page: a second chat answers while the first runs', /Quick answer/.test(await page()), (await page()).slice(-200));
await sleep(6000);
const chats = await ev(`prodiBridge.load().then((d) => (d.document || d).assistantChats.map((c) => [c.title, c.messages.length, (c.messages[1] || {}).text]))`);
check('Spark page: both are saved', chats.some((c) => c[0] === 'slow page question' && /alpha23/.test(c[2])) && chats.some((c) => c[0] === 'quick page question' && c[2] === 'Quick answer.'), chats);
service.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close(); process.exit(0);
