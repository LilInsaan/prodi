// Shared helpers for the s-sec-* checks: a fake OpenAI-compatible service (never a real key), page setup through the bridge,
// and asking Spark through the real panel.
import http from 'node:http';
import { ev, sleep } from './drive.mjs';
import { typeText } from './input.mjs';

export const FAKE_KEY = 'sk-' + 'fake-appsec-0123456789abcdef0123456789';

/** A service that answers like OpenAI's chat endpoint. script(requestBody, n) returns { content } or { tool_calls: [{ name, args }] }, or one of
 *  { delay, tool_calls } (late), { status, error } (a refusal), { stream: [pieces], gap, fail } (sent piece by piece, gap ms apart; fail "break" cuts the connection, any other
 *  text goes out as an error inside the stream). */
export async function fakeService(script) {
  const seen = [];
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', async () => {
      const entry = { method: request.method, url: request.url, headers: request.headers, body };
      seen.push(entry);
      response.setHeader('content-type', 'application/json');
      if (request.url.startsWith('/v1/models')) return response.end(JSON.stringify({ data: [{ id: 'fake-model' }] }));
      let parsed = {};
      try { parsed = JSON.parse(body); } catch {}
      const out = script ? script(parsed, seen.filter((s) => s.url.includes('chat/completions')).length) : { content: 'pong' };
      if (out.delay) await sleep(out.delay);
      if (out.status) { response.statusCode = out.status; return response.end(JSON.stringify({ error: { message: out.error } })); }
      if (out.stream) {
        response.setHeader('content-type', 'text/event-stream');
        (async () => {
          for (const piece of out.stream) { if (response.destroyed) return; response.write('data: ' + JSON.stringify({ choices: [{ delta: { content: piece } }] }) + '\n\n'); await sleep(out.gap || 0); }
          if (out.fail === 'break') return response.destroy();
          if (out.fail) response.write('data: ' + JSON.stringify({ error: { message: out.fail } }) + '\n\n');
          response.end('data: [DONE]\n\n');
        })();
        return;
      }
      const message = out.tool_calls
        ? { role: 'assistant', content: null, tool_calls: out.tool_calls.map((call, index) => ({ id: 'call' + seen.length + '_' + index, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args || {}) } })) }
        : { role: 'assistant', content: out.content == null ? 'pong' : out.content };
      response.end(JSON.stringify({ choices: [{ message }] }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: server.address().port, seen, close: () => server.close() };
}

/** Points Spark at the fake service as the "other service" and puts the fake key in the main process. */
export async function setupSpark(port, extra = {}) {
  await ev(`(async () => {
    const d = await prodiBridge.load(); const doc = d.document || d;
    doc.settings = { ...doc.settings, aiProvider: 'custom', aiBaseUrl: 'http://127.0.0.1:${port}/v1', aiModels: { custom: 'fake-model' }, ...${JSON.stringify(extra)} };
    doc.updatedAt = Date.now() + 1000;
    prodiBridge.save(doc);
    await prodiBridge.secretSet('prodi.aiKey.custom', ${JSON.stringify(FAKE_KEY)});
  })()`);
  await sleep(900);
  await ev('location.reload()');
  await sleep(4500);
}

/** Opens Spark beside the Scratchbook with the title bar button, the one way in every page has. Fails loudly when the panel is not there. */
export async function openSparkDock(page = 'Scratchbook') {
  await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')===${JSON.stringify(page)});e&&e.click();return !!e})()`);
  await sleep(1500);
  await ev(`document.querySelector('.sp-dock') || document.querySelector('.tb-spark').click()`);
  await sleep(1500);
  if (!(await ev(`!!document.querySelector('.sp-dock textarea')`))) throw new Error('Spark did not open beside ' + page);
}

export async function ask(text) {
  await ev(`document.querySelector('.sp-dock textarea').focus()`);
  await typeText(text);
  await sleep(500);
  await ev(`document.querySelector('.sp-dock .ta7-send').click()`);
}
