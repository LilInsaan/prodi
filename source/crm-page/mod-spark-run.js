// ---------------------------------------------------------------------------------------------- Spark: one place for running answers
// An answer belongs to its conversation, not to the box it was asked from. Running answers live here by conversation key ("page:home",
// "task:<id>", "chat:<id>"), so leaving a page and coming back shows the same answer still being written, two conversations can answer at
// the same time, Stop stops the right one, and a second question can not start while the first one runs and overwrite it at the end.
const prodiRuns = new Map();
const prodiRunSubs = new Set();
let prodiConfirmSignal = null; // the Stop signal of the run whose approval dialog opens next (hooks_zfix_spark.py)
let prodiConfirmPlace = ""; // and the name of the conversation it belongs to
function prodiRunsNotify() { prodiRunSubs.forEach((fn) => { try { fn(); } catch {} }); }
function prodiUseRun(key) {
  const [, bump] = L.useState(0);
  L.useEffect(() => { const fn = () => bump((n) => n + 1); prodiRunSubs.add(fn); return () => { prodiRunSubs.delete(fn); }; }, []);
  return prodiRuns.get(key) || null;
}
// What the service gets of an earlier conversation: no empty and no failed answers, starting with a question.
function prodiRunTurns(list) {
  const turns = list.filter((m) => m.text && !m.failed && !m.error).map((m) => ({ role: m.role, content: m.text }));
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}
// A conversation that read shared or outside text stays marked: the answer repeats that text, so later questions ask before changes too.
function prodiRunTaint(list) {
  return list.some((m) => m.taint === "shared") ? "shared" : list.some((m) => m.taint) ? "external" : "";
}
/** Runs one question. run.answer is replaced by paint(patch); it ends with text, failed and taint set. Never throws. */
async function prodiRunSpark(run, request, earlier) {
  let grant = null;
  const before = prodiRunTaint(earlier);
  try {
    const result = await prodiMcpAsk({ ...await request(), signal: run.abort.signal,
      onGrant: (value) => { grant = value; if (before && grant.taint !== "shared") grant.taint = before; },
      onText: (partial) => run.paint({ text: String(partial || "") }) });
    const text = String((typeof result === "string" ? result : run.answer.text) || "").trim().replace(/\s—\s/g, ", ").replace(/—/g, ", ");
    if (text || (run.answer.actions || []).length) run.paint({ text });
    else run.paint({ text: x("Spark could not answer. Check Settings, AI."), failed: !0 });
  } catch (error) {
    const partial = String((error && error.partial) || run.answer.text || "").trim();
    if (run.abort.signal.aborted) run.paint(partial ? { text: partial } : { text: x("Stopped."), failed: !0 });
    else run.paint({ text: (partial ? partial + "\n\n" : "") + ((error instanceof Ht && error.message) || x("Spark could not answer. Check Settings, AI.")), failed: !0 });
  }
  const taint = (grant && grant.taint) || before;
  if (taint) run.paint({ taint });
}
/** The conversation of a page, a record or a task (settings.nativeAsk or settings.taskAsk). */
function prodiUseAsk(store, id) {
  const key = store + ":" + id;
  const run = prodiUseRun(key);
  const saved = (It().settings[store] || {})[id];
  const messages = run ? run.list : Array.isArray(saved) ? saved : prodiAskNone;
  const persist = (list) => { const all = { ...(It().settings[store] || {}) }; if (list.length) all[id] = list.slice(-40); else delete all[id]; Gt(store, all); };
  const ask = async (value, request) => {
    const content = prodiRedactSecrets(prodiClean(value));
    if (!content || prodiRuns.has(key)) return !1;
    const held = (It().settings[store] || {})[id];
    const earlier = Array.isArray(held) ? held : [];
    const history = [...earlier, { role: "user", text: content }];
    const current = { answer: { role: "assistant", text: "" }, list: null, abort: new AbortController(), dropped: !1 };
    current.paint = (patch) => { if (current.dropped) return; current.answer = { ...current.answer, ...patch }; current.list = [...history, current.answer]; prodiRunsNotify(); };
    prodiRuns.set(key, current);
    current.paint({});
    persist(history);
    await prodiRunSpark(current, async () => ({ ...(await request()), turns: prodiRunTurns(history), onActions: (list) => current.paint({ actions: (list || []).map((a) => a && a.label).filter(Boolean).slice(0, 8) }) }), earlier);
    if (current.dropped) return !0;
    prodiRuns.delete(key);
    persist(current.list);
    prodiRunsNotify();
    return !0;
  };
  const stop = () => { const current = prodiRuns.get(key); if (current) current.abort.abort(); };
  // Clearing while an answer runs stops it too, so it can not bring the conversation back.
  const clear = () => { const current = prodiRuns.get(key); if (current) { current.dropped = !0; prodiRuns.delete(key); current.abort.abort(); } persist([]); prodiRunsNotify(); };
  return { messages, busy: !!run, ask, stop, clear };
}
const prodiAskNone = [];
// A starter sentence is put into the box once: not again when you come back to a page after sending it.
let prodiAskSentAt = null;

// ---- The Spark page's chats. The question is saved at once; the end keeps a title, pin or archive changed while the answer was written.
function prodiChatRunSave(run) {
  if (run.dropped) return;
  const saved = prodiChats(It()).find((c) => c.id === run.chat.id);
  prodiSaveChat({ ...(saved || run.chat), messages: run.chat.messages, updatedAt: run.chat.updatedAt });
}
function prodiChatRunDrop(id) {
  const run = prodiRuns.get("chat:" + id);
  if (run) { run.dropped = !0; prodiRuns.delete("chat:" + id); run.abort.abort(); prodiRunsNotify(); }
}
async function prodiChatRunAsk(base, content, request) {
  if (base && prodiRuns.has("chat:" + base.id)) return;
  const now = Date.now();
  const earlier = base ? base.messages : [];
  const id = base ? base.id : hi();
  const question = { id: hi(), role: "user", text: content, at: now };
  const run = { answer: { id: hi(), role: "assistant", text: "", at: now }, chat: null, abort: new AbortController(), dropped: !1 };
  run.paint = (patch) => {
    if (run.dropped) return;
    const { failed, ...rest } = patch;
    run.answer = { ...run.answer, ...rest, ...(failed ? { error: !0 } : {}) };
    run.chat = { ...(base || { id, title: prodiChatTitle(content), createdAt: now }), updatedAt: Date.now(), messages: [...earlier, question, run.answer] };
    prodiRunsNotify();
  };
  prodiRuns.set("chat:" + id, run);
  run.paint({});
  prodiChatRunSave(run);
  prodiSetActiveChat(id);
  const blocked = prodiGuardCheck(content);
  if (blocked) run.paint({ text: blocked });
  else await prodiRunSpark(run, async () => ({ ...(await request()),
    turns: prodiRunTurns([...earlier.filter((m) => m.text && !m.error).slice(-12), question]),
    onActions: (actions) => run.paint({ actions }),
    onDone: ({ before }) => { const set = prodiStorableChangeSet(prodiChangeSet(before, It())); if (set) run.paint({ changes: set }); } }), earlier);
  if (run.dropped) return;
  prodiRuns.delete("chat:" + id);
  prodiChatRunSave(run);
  prodiRunsNotify();
}

// A service can answer 200 and put the failure inside the stream (an overloaded model, no credit left). "" when there is none.
function prodiStreamError(raw) {
  for (const line of String(raw || "").split("\n")) {
    if (!line.startsWith("data:") || !line.includes('"error"')) continue;
    try {
      const event = JSON.parse(line.slice(5).trim());
      if (event && event.error) return String((typeof event.error === "string" ? event.error : event.error.message) || "") || x("Spark could not answer. Check Settings, AI.");
    } catch {}
  }
  return "";
}

// ---- Agents: a queued change for another app, run once the person approved it.
const prodiApproving = new Set();
async function prodiApproveApp(server, proposal, run) {
  const base = { actor: "person", tool: proposal.label || server.name + ": " + proposal.tool, tier: "", trigger: run.agentName };
  if (prodiKilled()) { prodiAudit({ ...base, decision: "blocked" }); throw new Error(x("All AI is stopped. Resume it in Settings, Safety.")); }
  prodiAudit({ ...base, decision: "approved" });
  try {
    const result = await Ce.mcpCall(server.id, proposal.tool, proposal.args || {});
    if (result && result.isError) throw new Error(prodiMcpResultText(result).slice(0, 300) || x("Something went wrong."));
    prodiAudit({ ...base, decision: "done" });
  } catch (failure) {
    prodiAudit({ ...base, decision: "failed", detail: (failure && failure.message) || "" });
    throw failure;
  }
}

// ---- Undo of a run: the document without what the run's tools changed ([before, after] of each), keeping what the person did meanwhile.
function prodiBeforeSteps(steps) {
  return (steps || []).reduceRight((now, [before, after]) => prodiTakeBack(now, before, after), It());
}
function prodiTakeBack(now, before, after) {
  if (before === after || now === before) return now;
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  if (same(before, after)) return now;
  if (same(now, after)) return before;
  const items = (list) => Array.isArray(list) && list.every((item) => item && typeof item === "object" && item.id !== void 0);
  if (items(now) && items(before) && items(after)) {
    const old = new Map(before.map((item) => [item.id, item]));
    const made = new Map(after.map((item) => [item.id, item]));
    const here = new Set(now.map((item) => item.id));
    return [
      ...now.filter((item) => old.has(item.id) || !made.has(item.id)).map((item) => (old.has(item.id) && made.has(item.id) ? prodiTakeBack(item, old.get(item.id), made.get(item.id)) : item)),
      ...before.filter((item) => !made.has(item.id) && !here.has(item.id)),
    ];
  }
  const plain = (value) => value && typeof value === "object" && !Array.isArray(value);
  if (plain(now) && plain(before) && plain(after)) {
    const result = { ...now };
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const value = prodiTakeBack(now[key], before[key], after[key]);
      if (value === void 0) delete result[key];
      else result[key] = value;
    }
    return result;
  }
  return now; // the person changed this same field afterwards: theirs stays
}
