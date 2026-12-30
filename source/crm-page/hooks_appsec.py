"""App security hooks: AI keys stay in the main process (the page keeps a placeholder), imports and exports never carry key
entries or the settings that decide where a key is sent, the audit log lives in the main process, and a run that reads
untrusted text (shared lists, other apps) asks before it changes anything. Applied by inject.py after hooks_ui.py. Each change
asserts its anchor occurs once and is skipped when already applied."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # ---- Keys: the page never holds one. -------------------------------------------------------------------------------
    hook('''      if (!i && o) {
        i = o;
        await Ce.secretSet(Do(n), o);
      }
''', '''      if (!i && o) {
        await Ce.secretSet(Do(n), o);
        i = (await Ce.secretGet(Do(n))) ?? "";
        if (!i) continue;
      }
''', 'key migration keeps the old copy when the keychain refuses')
    hook('''function Uy(t, e) {
  const n = String(e || "").trim();
  tu[t] = n;
  if (Jb) {
    Ce.secretSet(Do(t), n);
    try {
      window.localStorage.removeItem(Do(t));
    } catch {}
  } else prodiWebSecretSave(t, n);
  Qb();
}''', '''function Uy(t, e) {
  const n = String(e || "").trim();
  if (n === prodiKeyMark(t)) return;
  if (Jb) {
    // The key goes to the main process and stays there; the page keeps only a placeholder.
    tu[t] = n ? prodiKeyMark(t) : "";
    Promise.resolve(Ce.secretSet(Do(t), n)).then((ok) => { if (n && ok === !1) { tu[t] = ""; Qb(); Ne(x("The key could not be saved. The Mac keychain is not available.")); } }, () => {});
    try { window.localStorage.removeItem(Do(t)); } catch {}
  } else {
    tu[t] = n;
    prodiWebSecretSave(t, n);
  }
  Qb();
}''', 'keys: placeholder in the page')
    # Export and import never carry key entries (the web build keeps a sealed copy in page storage).
    hook('if (key && key.startsWith("prodi.")) local[key] = localStorage.getItem(key);',
         'if (key && key.startsWith("prodi.") && !key.startsWith("prodi.aiKey.")) local[key] = localStorage.getItem(key);', 'export skips key entries')
    hook('if (key.startsWith("prodi.") && typeof value === "string") localStorage.setItem(key, value);',
         'if (key.startsWith("prodi.") && !key.startsWith("prodi.aiKey.") && typeof value === "string") localStorage.setItem(key, value);', 'import skips key entries')
    # Where a key is sent (address, protocol, speech address) stays as set on this Mac.
    hook('for (const key of Object.keys(next.settings)) if (/^(aiBaseUrl|aiProvider)$|mcp/i.test(key)) delete next.settings[key];',
         'for (const key of Object.keys(next.settings)) if (/^(aiBaseUrl|aiProvider|aiProtocol|voiceBase)$|mcp/i.test(key)) delete next.settings[key];', 'import keeps where keys go (1)')
    hook('for (const key of Object.keys(mine)) if (/^(aiBaseUrl|aiProvider)$|mcp/i.test(key)) next.settings[key] = mine[key];',
         'for (const key of Object.keys(mine)) if (/^(aiBaseUrl|aiProvider|aiProtocol|voiceBase)$|mcp/i.test(key)) next.settings[key] = mine[key];', 'import keeps where keys go (2)')

    # ---- Audit log: every entry is also signed in the main process (audit-log.js). ----------------------------------------
    hook('''function prodiAudit(entry) {
  try {
    Pe((draft) => {
      const log = Array.isArray(draft.settings.audit) ? draft.settings.audit : [];
      const last = log[0];''', '''function prodiAudit(entry) {
  try {
    let signed = null;
    let before = [];
    Pe((draft) => {
      const log = Array.isArray(draft.settings.audit) ? draft.settings.audit : [];
      before = log.slice();
      const last = log[0];''', 'audit: keep the new entry')
    hook('''      draft.settings.audit = [record, ...log].slice(0, 600);
    });
  } catch {}
}''', '''      draft.settings.audit = [record, ...log].slice(0, 600);
      signed = record;
    });
    if (signed) prodiAuditSign(signed, before);
  } catch {}
}''', 'audit: sign the new entry')
    hook('''onClick: () => setCheck(prodiVerifyAudit(prodiAuditLog(It().settings))), children: [prodiIcon("shield", 15)''', '''onClick: () => { const shown = prodiAuditLog(It().settings); setCheck(prodiVerifyAudit(shown)); prodiAuditCheckSigned(shown).then((result) => { if (result) setCheck(result); }); }, children: [prodiIcon("shield", 15)''', 'audit: check against the signed log')

    # ---- Prompt injection: a run that read untrusted text asks before it changes anything. ---------------------------------
    hook('''  if (tier === "read") return result("allow", "");
  if (grant.writes >= safety.maxActions)''', '''  if (tier === "read") return external && grant.taint === "shared" ? { ...result("ask", ""), tainted: !0 } : result("allow", "");
  if (grant.writes >= safety.maxActions)''', 'policy: shared text makes connected-app reads ask')
    hook('''  if (kind === "agent" && grant.scope && grant.scope.mode === "ask" && decision === "allow") decision = "ask";
  return result(decision, decision === "block"''', '''  if (kind === "agent" && grant.scope && grant.scope.mode === "ask" && decision === "allow") decision = "ask";
  // After reading text from a shared list, an imported file or another app, nothing goes ahead without a yes.
  const tainted = !!grant.taint && decision !== "block";
  if (tainted) decision = "ask";
  if (tainted) return { ...result(decision, ""), tainted: !0 };
  return result(decision, decision === "block"''', 'policy: tainted runs ask')
    hook('''  return prodiMcpConfirm({ name: prodiActorName(grant.actor) }, { name: tool, title: (label || tool) + (scope ? ". " + scope : "") + " " + x("Risk: {tier}", { tier: x(verdict.tier) }) }, args);''',
         '''  return prodiMcpConfirm({ name: prodiActorName(grant.actor) }, { name: tool, title: (label || tool) + (scope ? ". " + scope : "") + " " + x("Risk: {tier}", { tier: x(verdict.tier) }) }, args, { tainted: !!verdict.tainted });''', 'approval: pass the taint')
    hook('''function prodiMcpConfirm(server, tool, args) {''', '''function prodiMcpConfirm(server, tool, args, options) {''', 'confirm: options')
    hook('''    hint.textContent = x("The assistant wants to use this action. Check the details before you allow it.");''',
         '''    hint.textContent = options && options.tainted ? x("This request came after text from a shared list, an imported file or another app was read. That text can try to steer the assistant, so check the details before you allow it.") : x("The assistant wants to use this action. Check the details before you allow it.");''', 'confirm: taint hint')
    hook('''    button(x("Always allow"), "quiet-button", "always");
    const allow = button(x("Allow once"), "primary-button", "once");''', '''    if (!(options && options.tainted)) button(x("Always allow"), "quiet-button", "always");
    const allow = button(x("Allow once"), "primary-button", "once");''', 'confirm: no always-allow when tainted')
    hook('''    if (answer === "always") {
      const kind = grant.actor.kind === "agent" ? "agents" : grant.actor.kind === "app" ? "apps" : "spark";''', '''    if (answer === "always" && !verdict.tainted) {
      const kind = grant.actor.kind === "agent" ? "agents" : grant.actor.kind === "app" ? "apps" : "spark";''', 'guarded run: no always-allow when tainted')
    hook('''  const detail = prodiActionDetail(tool, args);
  const base = { actor: grant ? grant.actor.kind : "unknown",''', '''  const detail = prodiActionDetail(tool, args) + (verdict.tainted ? " (after reading shared text)" : "");
  const base = { actor: grant ? grant.actor.kind : "unknown",''', 'guarded run: audit notes the taint')
    hook('''async function prodiMcpRun(entry, args, steps, update) {
  const { server, tool } = entry;
  const needsAsk = server.ask !== !1 && !tool.readOnly && !(server.allowed || []).includes(tool.name);''', '''async function prodiMcpRun(entry, args, steps, update, force) {
  const { server, tool } = entry;
  const needsAsk = !!force || (server.ask !== !1 && !tool.readOnly && !(server.allowed || []).includes(tool.name));''', 'mcp run: forced ask')
    hook('''    const answer = await prodiMcpConfirm(server, tool, args);
    if (answer === "no") {
      prodiMcpLogAdd({ server: server.name, tool: tool.title || tool.name, ok: !1, denied: !0 });''', '''    const answer = await prodiMcpConfirm(server, tool, args, { tainted: !!force });
    if (answer === "no") {
      prodiMcpLogAdd({ server: server.name, tool: tool.title || tool.name, ok: !1, denied: !0 });''', 'mcp run: taint in the dialog')
    hook('''    if (answer === "always") Ce.mcpSave({ id: server.id, allowed:''', '''    if (answer === "always" && !force) Ce.mcpSave({ id: server.id, allowed:''', 'mcp run: no always-allow when tainted')
    hook('''        step.state = "done";
        report();
        return { text: prodiMaskPii(prodiRedactSecrets(outcome.text)), error: !1 };''', '''        step.state = "done";
        report();
        prodiTaintFromText(grant, outcome.text);
        return { text: prodiMaskPii(prodiRedactSecrets(outcome.text)), error: !1 };''', 'spark run: reading shared text taints the run')
    hook('''    if (request.intercept && !entry.tool.readOnly) {
      prodiAudit({ ...auditBase, decision: "queued" });''', '''    if (request.intercept && (!entry.tool.readOnly || verdict.tainted)) {
      prodiAudit({ ...auditBase, decision: "queued" });''', 'agent run: tainted app calls queue')
    hook('''    const outcome = await prodiMcpRun(entry, args, steps, (label, state) => show({ label, state }));
    prodiAudit({ ...auditBase, decision: outcome.error''', '''    const outcome = await prodiMcpRun(entry, args, steps, (label, state) => show({ label, state }), !!verdict.tainted);
    prodiTaintExternal(grant);
    prodiAudit({ ...auditBase, decision: outcome.error''', 'app run: results from other apps taint the run')
    hook('''  const grant = request.grant || prodiGrant({ kind: "spark", name: "Spark" }, null, 15);
  if (!info ||''', '''  const grant = request.grant || prodiGrant({ kind: "spark", name: "Spark" }, null, 15);
  prodiTaintFromRequest(grant, request);
  if (!info ||''', 'spark run: the prompt itself can carry shared text')
    hook('''      const grant = prodiGrant({ kind: "app", name: (info && info.client) || "A connected app" }, null, 2);
''', '''      const grant = prodiGrant({ kind: "app", name: (info && info.client) || "A connected app" }, null, 2);
      prodiConnectorTaintApply(grant);
''', 'connector: apps that read shared text ask for a while')
    hook('''      prodiRevoke(grant);
      const text = outcome.text;
      Ce.connectorResult(id, { ok: !0, text: prodiRedactSecrets(text) });''', '''      prodiRevoke(grant);
      const text = outcome.text;
      prodiConnectorTaintNote(grant, text);
      Ce.connectorResult(id, { ok: !0, text: prodiRedactSecrets(text) });''', 'connector: note shared text')
    # Where text came from: links and imports are untrusted sources.
    hook('''priority:a.priority??"none",repeat:a.repeat}),Ne("Added: "+Yt(a.title))''', '''priority:a.priority??"none",repeat:a.repeat,untrusted:"link"}),Ne("Added: "+Yt(a.title))''', 'links: tasks from a link are untrusted')
    hook('''      Bb(next);
      Ne(x("Data imported"));''', '''      if (Array.isArray(next.tasks)) next.tasks = next.tasks.map((task) => (task && typeof task === "object" ? { ...task, untrusted: "import" } : task));
      Bb(next);
      Ne(x("Data imported"));''', 'import: tasks from a file are untrusted')
    return s
