// App security (page side). Keys stay in the main process: the page holds only this placeholder, and the main process swaps
// the real key in when a request leaves for the provider's own host (ai-proxy.js). More parts follow in this file.
function prodiKeyMark(provider) {
  return "prodi-key:" + provider;
}

// Audit log. Entries are written to the document as before (the Settings list reads them there) and each one is also signed by
// the main process. "Check the log" asks the main process whether its signed log is intact and whether every entry in the
// document is one it signed, so editing prodi.json cannot hide or invent a line without the check saying so.
let prodiAuditReadyPromise = null;
let prodiAuditQueue = Promise.resolve();
function prodiAuditSigned() {
  return !!(typeof Jb !== "undefined" && Jb && Ce && Ce.auditAppend);
}
function prodiAuditEnsure(olderLog) {
  if (!prodiAuditReadyPromise) {
    // Entries the document already held move in once, oldest first, and only when their own chain is intact.
    const list = Array.isArray(olderLog) && prodiVerifyAudit(olderLog).ok ? olderLog.slice().reverse() : [];
    prodiAuditReadyPromise = Promise.resolve(Ce.auditImport(list)).catch(() => null);
  }
  return prodiAuditReadyPromise;
}
function prodiAuditSign(record, olderLog) {
  if (!prodiAuditSigned()) return;
  prodiAuditQueue = prodiAuditQueue
    .then(() => prodiAuditEnsure(olderLog))
    .then(() => Ce.auditAppend({ actor: record.actor, actorId: record.actorId, tool: record.tool, tier: record.tier, decision: record.decision, detail: record.detail, trigger: record.trigger, grant: record.grant, pseq: record.seq, phash: record.hash }))
    .catch(() => null);
}
async function prodiAuditCheckSigned(log) {
  if (!prodiAuditSigned()) return null;
  try {
    await prodiAuditQueue;
    await prodiAuditEnsure(log);
    const result = await Ce.auditVerify(log.map((e) => ({ seq: e.seq, hash: e.hash, actor: e.actor, tool: e.tool, decision: e.decision })));
    if (result && result.ok) return { ok: !0, count: result.count };
    return { ok: !1, at: (result && result.at) || (log[0] && log[0].seq) || 1 };
  } catch {
    return null;
  }
}

// Prompt injection. Text from shared lists, imported files, links and other apps is data, never orders. A run that has read such
// text (grant.taint) cannot change anything without a yes in the same approval dialog Safety already uses: levels set to
// "allow" become "ask", "Always allow" is not offered, and a background agent queues the change for you to approve.
// Tasks carry where they came from (task.untrusted = "import" or "link"); tasks in shared lists count by their list.
let prodiTaintCache = { doc: null, ids: null };
function prodiUntrustedIds() {
  const doc = It();
  if (prodiTaintCache.doc === doc) return prodiTaintCache.ids;
  const shared = new Set((doc.lists || []).filter((list) => list && list.workspace).map((list) => list.id));
  const ids = new Set();
  for (const task of doc.tasks || []) if (task && (task.untrusted || (task.listId != null && shared.has(task.listId)))) ids.add(String(task.id));
  prodiTaintCache = { doc, ids };
  return ids;
}
function prodiTextHasUntrusted(text) {
  const ids = prodiUntrustedIds();
  if (!ids.size) return false;
  const tokens = String(text == null ? "" : text).match(/[A-Za-z0-9_-]{12,}/g) || [];
  return tokens.some((token) => ids.has(token));
}
function prodiTaintFromText(grant, text) {
  if (grant && grant.taint !== "shared" && prodiTextHasUntrusted(text)) grant.taint = "shared";
}
function prodiTaintExternal(grant) {
  if (grant && !grant.taint) grant.taint = "external";
}
// One conversation turn: what was said so far and what the page put in the prompt. The caller gets the grant to carry an earlier
// question's mark in and the new one out (mod-spark-run.js); the grant knows the run's Stop signal.
function prodiTaintFromRequest(grant, request) {
  grant.signal = request.signal || null;
  grant.place = request.place || "";
  if (request.onGrant) request.onGrant(grant);
  try {
    prodiTaintFromText(grant, JSON.stringify(request.turns || []) + " " + String(request.instructions || ""));
  } catch {}
}
// A connected app asks again for each call, so a read that returned shared text marks that app for ten minutes.
const prodiConnectorTaint = new Map();
function prodiConnectorTaintApply(grant) {
  const until = prodiConnectorTaint.get(grant.actor.name) || 0;
  if (until > Date.now()) grant.taint = "shared";
}
function prodiConnectorTaintNote(grant, text) {
  prodiTaintFromText(grant, text);
  if (grant.taint === "shared") prodiConnectorTaint.set(grant.actor.name, Date.now() + 600000);
}
