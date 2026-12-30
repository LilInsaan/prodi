// ---------------------------------------------------------------------------------------------- multi-user sync (mod-sync)
// The page side of sync. The document stays the page's model: shared lists carry `workspace`, tasks carry `assignees`, and
// comments stay in settings.taskComments; the app turns every save into synced changes. This file adds the Team page in
// Settings (account, workspace, members, invites, shared lists and access), the Assignees row in the task panel, comment
// authors, @mentions (comments, task notes, Scratchbook) and the Inbox bell on the rail. Signed out, it draws nothing and
// asks the app only once for the state (no network, no timers).

const prodiSyncStore = (() => {
  let state = { signedIn: false, status: "off", pending: 0, lastError: null, user: null, server: null, orgs: [], dirs: {}, unread: 0, inboxNonce: 0 };
  const subs = new Set();
  return {
    get: () => state,
    set: (patch) => { state = { ...state, ...patch }; subs.forEach((fn) => fn()); },
    sub: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
})();
function prodiSyncBridge() { return window.prodiBridge && window.prodiBridge.syncCall ? window.prodiBridge : null; }
async function prodiSyncCall(channel, body) {
  const bridge = prodiSyncBridge();
  if (!bridge) return { error: "unavailable" };
  try { return (await bridge.syncCall(channel, body || {})) || {}; } catch { return { error: "unavailable" }; }
}
function prodiSyncTeams(state) { return (state.orgs || []).filter((o) => !o.personal); }
async function prodiSyncLoadDirs() {
  const dirs = {};
  for (const org of prodiSyncTeams(prodiSyncStore.get())) {
    const dir = await prodiSyncCall("directory", { org: org.id });
    if (!dir.error) dirs[org.id] = dir;
  }
  prodiSyncStore.set({ dirs });
}
async function prodiSyncLoadUnread() {
  const res = await prodiSyncCall("notifications", { unread: !0 });
  if (!res.error) prodiSyncStore.set({ unread: res.unread || 0, inboxNonce: prodiSyncStore.get().inboxNonce + 1 });
}
function prodiSyncApply(next) {
  if (!next || next.error) return;
  const before = prodiSyncStore.get();
  const orgKey = (s) => prodiSyncTeams(s).map((o) => o.id + ":" + o.role).join(",");
  prodiSyncStore.set({ signedIn: !!next.signedIn, status: next.status, pending: next.pending || 0, lastError: next.lastError || null, user: next.user, server: next.server, orgs: next.orgs || [] });
  if (!next.signedIn) { if (before.signedIn) prodiSyncStore.set({ dirs: {}, unread: 0 }); return; }
  if (!before.signedIn || orgKey(before) !== orgKey(next)) { prodiSyncLoadDirs(); prodiSyncLoadUnread(); }
}
let prodiSyncStarted = !1;
function prodiSyncInit() {
  if (prodiSyncStarted) return;
  prodiSyncStarted = !0;
  const bridge = prodiSyncBridge();
  if (!bridge) return;
  bridge.onSyncEvent((message) => {
    if (!message) return;
    if (message.type === "state") prodiSyncApply(message.payload);
    else if (message.type === "notifications") prodiSyncLoadUnread();
    else if (message.type === "org") prodiSyncLoadDirs();
    else if (message.type === "blobs") prodiAttachBlobsSet40(message.payload);
    else if (message.type === "rejected") {
      const title = message.payload && message.payload.title;
      Ne(title ? x("You no longer have edit access to \"{title}\"", { title }) : x("You no longer have edit access to that item"));
    }
  });
  prodiSyncCall("state").then(prodiSyncApply);
  prodiSyncCall("blobs").then((snapshot) => { if (snapshot && !snapshot.error) prodiAttachBlobsSet40(snapshot); });
  prodiSyncMentionListen();
}
function prodiSyncUse() {
  prodiSyncInit();
  return L.useSyncExternalStore(prodiSyncStore.sub, prodiSyncStore.get);
}

// ---------------------------------------------------------------------------------------------- people
function prodiSyncMe() { const u = prodiSyncStore.get().user; return u ? u.id : null; }
function prodiSyncPeople() {
  const out = new Map();
  for (const dir of Object.values(prodiSyncStore.get().dirs)) for (const m of dir.members || []) if (!out.has(m.id)) out.set(m.id, m);
  return out;
}
function prodiSyncName(id) {
  if (!id) return x("Someone");
  if (id === prodiSyncMe()) return x("You");
  const m = prodiSyncPeople().get(id);
  return m ? m.name || m.email || x("Someone") : x("Someone");
}
function prodiSyncInitial(name) { return String(name || "?").trim().slice(0, 1).toUpperCase() || "?"; }
function prodiSyncAvatar(person, size) {
  const name = person ? person.name || person.email : "?";
  return p.jsx("span", { className: "sync-avatar", style: { width: size || 20, height: size || 20, fontSize: Math.round((size || 20) * 0.5) }, "aria-hidden": "true", children: prodiSyncInitial(name) });
}
// Who wrote a comment: You for your own (and for comments written before sync), the member's name otherwise.
function prodiSyncAuthor(item) {
  return !item || !item.by || item.by === prodiSyncMe() ? x("You") : prodiSyncName(item.by);
}
function prodiSyncListOf(task) { return task && task.listId != null ? (It().lists || []).find((l) => l.id === task.listId) : null; }
function prodiSyncShared(task) {
  const state = prodiSyncStore.get();
  const list = prodiSyncListOf(task);
  return !!(state.signedIn && list && list.workspace && state.orgs.some((o) => o.id === list.workspace));
}

// ---------------------------------------------------------------------------------------------- mentions
// Comments are plain text: a mention is @[Name](user:<id>), shown as a chip and edited as @Name. Rich text (task notes and
// the Scratchbook) keeps it as a mention mark: <span data-mention="user:<id>">@Name</span>. The server reads both.
const prodiSyncToken = /@\[([^\]\n]{1,200})\]\((user|team):([0-9a-f-]{36})\)/g;
function prodiSyncMentionText(text, linkify) {
  const source = String(text || "");
  const out = [];
  let last = 0;
  prodiSyncToken.lastIndex = 0;
  let m;
  while ((m = prodiSyncToken.exec(source))) {
    if (m.index > last) out.push(...[].concat(linkify(source.slice(last, m.index))));
    out.push(p.jsx("span", { className: "sync-mention", "data-mention": m[2] + ":" + m[3], children: "@" + m[1] }, "m" + m.index));
    last = m.index + m[0].length;
  }
  if (!out.length) return linkify(source);
  if (last < source.length) out.push(...[].concat(linkify(source.slice(last))));
  return out;
}
function prodiSyncMentionDecode(text) { return String(text || "").replace(prodiSyncToken, (_m, name) => "@" + name); }
function prodiSyncMentionEncode(text) {
  const people = [...prodiSyncPeople().values()].filter((m) => m.name).sort((a, b) => b.name.length - a.name.length);
  let out = String(text || "");
  for (const m of people) {
    const name = m.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp("(^|[^\\[\\w])@" + name + "(?![\\w\\]])", "g"), (_all, lead) => lead + "@[" + m.name.replace(/[\]\n]/g, "") + "](user:" + m.id + ")");
  }
  return out;
}
function prodiSyncMentionMark() {
  return Ai.create({
    name: "mention",
    inclusive: !1,
    addAttributes() { return { mention: { default: null, parseHTML: (el) => el.getAttribute("data-mention"), renderHTML: (attrs) => (attrs.mention ? { "data-mention": attrs.mention } : {}) } }; },
    parseHTML() { return [{ tag: "span[data-mention]" }]; },
    renderHTML({ HTMLAttributes }) { return ["span", { ...HTMLAttributes, class: "sync-mention" }, 0]; },
  });
}

// The @ picker: one small list under the caret, for the comment box, task notes and the Scratchbook. Arrow keys, Return or Tab
// to pick, Escape or a click elsewhere to close.
let prodiSyncPick = null;
function prodiSyncPickClose() {
  if (!prodiSyncPick) return;
  prodiSyncPick.el.remove();
  prodiSyncPick = null;
}
function prodiSyncPickDraw() {
  const pick = prodiSyncPick;
  pick.el.replaceChildren(...pick.items.map((m, i) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "sync-pick-item" + (i === pick.index ? " on" : "");
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(i === pick.index));
    const face = document.createElement("span");
    face.className = "sync-avatar";
    face.textContent = prodiSyncInitial(m.name || m.email);
    const name = document.createElement("span");
    name.className = "sync-pick-name";
    name.textContent = m.name || m.email;
    const mail = document.createElement("small");
    mail.textContent = m.email || "";
    row.append(face, name, mail);
    row.addEventListener("mousedown", (event) => { event.preventDefault(); pick.index = i; prodiSyncPickChoose(); });
    return row;
  }));
}
function prodiSyncPickChoose() {
  const pick = prodiSyncPick;
  if (!pick) return;
  const m = pick.items[pick.index];
  prodiSyncPickClose();
  if (!m) return;
  const label = "@" + (m.name || m.email);
  if (pick.editor) {
    pick.editor.chain().focus().deleteRange({ from: pick.from, to: pick.to }).insertContent([{ type: "text", text: label, marks: [{ type: "mention", attrs: { mention: "user:" + m.id } }] }, { type: "text", text: " " }]).run();
    return;
  }
  const el = pick.input;
  const value = el.value.slice(0, pick.from) + label + " " + el.value.slice(pick.to);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: !0 }));
  const caret = pick.from + label.length + 1;
  el.setSelectionRange(caret, caret);
}
function prodiSyncPickOpen(query, place) {
  const me = prodiSyncMe();
  const q = query.replace(/[İı]/g, "i").toLowerCase();
  const items = [...prodiSyncPeople().values()].filter((m) => m.id !== me && ((m.name || "").replace(/[İı]/g, "i").toLowerCase().includes(q) || (m.email || "").replace(/[İı]/g, "i").toLowerCase().startsWith(q))).slice(0, 6);
  if (!items.length) { prodiSyncPickClose(); return; }
  if (!prodiSyncPick) {
    const el = document.createElement("div");
    el.className = "sync-pick";
    el.setAttribute("role", "listbox");
    el.setAttribute("aria-label", x("Mention someone"));
    document.body.appendChild(el);
    prodiSyncPick = { el, index: 0 };
  }
  Object.assign(prodiSyncPick, place, { items, index: Math.min(prodiSyncPick.index, items.length - 1) });
  const left = Math.max(12, Math.min(place.x, window.innerWidth - 272));
  const below = window.innerHeight - place.y > 240;
  prodiSyncPick.el.style.left = left + "px";
  prodiSyncPick.el.style.top = below ? place.y + 6 + "px" : "auto";
  prodiSyncPick.el.style.bottom = below ? "auto" : window.innerHeight - place.top + 6 + "px";
  prodiSyncPickDraw();
}
const prodiSyncAt = /(^|\s)@([^\s@]{0,30})$/;
function prodiSyncMentionInput(event) {
  if (!prodiSyncStore.get().signedIn || !prodiSyncPeople().size) return;
  const target = event.target;
  if (target instanceof HTMLTextAreaElement && target.closest(".cm7-composer")) {
    const before = target.value.slice(0, target.selectionStart);
    const m = prodiSyncAt.exec(before);
    if (!m) { prodiSyncPickClose(); return; }
    const box = target.getBoundingClientRect();
    prodiSyncPickOpen(m[2], { input: target, editor: null, from: target.selectionStart - m[2].length - 1, to: target.selectionStart, x: box.left, y: box.bottom, top: box.top });
    return;
  }
  const root = target && target.closest ? target.closest(".ProseMirror") : null;
  const editor = root && root.editor;
  if (!editor || !editor.schema.marks.mention) return;
  const { $from, empty } = editor.state.selection;
  if (!empty) { prodiSyncPickClose(); return; }
  const before = $from.parent.textBetween(0, $from.parentOffset, null, "￼");
  const m = prodiSyncAt.exec(before);
  if (!m) { prodiSyncPickClose(); return; }
  const coords = editor.view.coordsAtPos($from.pos);
  prodiSyncPickOpen(m[2], { input: null, editor, from: $from.pos - m[2].length - 1, to: $from.pos, x: coords.left, y: coords.bottom, top: coords.top });
}
function prodiSyncMentionListen() {
  document.addEventListener("input", prodiSyncMentionInput, !0);
  document.addEventListener("keydown", (event) => {
    const pick = prodiSyncPick;
    if (!pick) return;
    const keys = { ArrowDown: 1, ArrowUp: -1 };
    if (keys[event.key]) pick.index = (pick.index + keys[event.key] + pick.items.length) % pick.items.length, prodiSyncPickDraw();
    else if (event.key === "Enter" || event.key === "Tab") prodiSyncPickChoose();
    else if (event.key === "Escape") prodiSyncPickClose();
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, !0);
  document.addEventListener("pointerdown", (event) => { if (prodiSyncPick && !prodiSyncPick.el.contains(event.target)) prodiSyncPickClose(); }, !0);
  window.addEventListener("blur", prodiSyncPickClose);
}

// ---------------------------------------------------------------------------------------------- small shared pieces
function prodiSyncUseEscape(open, close) {
  L.useEffect(() => {
    if (!open) return;
    const key = (event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } };
    window.addEventListener("keydown", key, !0);
    return () => window.removeEventListener("keydown", key, !0);
  }, [open]);
}
function prodiSyncWhen(at) { return at ? prodiTimeAgo(at) : ""; }
const prodiSyncErrors = {
  bad_credentials: "The email or password is wrong.",
  exists: "An account with this email already exists. Sign in instead.",
  invite_required: "This server needs an invite link to create an account.",
  invite_email: "This invite is for another email address.",
  invite_invalid: "This invite link no longer works.",
  weak_password: "Use a password of at least 10 characters.",
  invalid: "Check the details and try again.",
  bad_server: "The server address must start with https://",
  network: "Could not reach the server.",
  timeout: "The server did not answer in time.",
  no_keychain: "The Mac keychain is not available, so the session cannot be kept.",
  forbidden: "You do not have permission to do that.",
  not_found: "That is no longer there.",
  session_ended: "Your session ended. Sign in again.",
  items_skipped: "Some items are too large to sync. They stay on this Mac.",
  rate_limited: "Too many tries. Wait a minute and try again.",
  signed_out: "Sign in first.",
  already_member: "This person is already in the workspace.",
  limit_reached: "This server's limit is reached. Ask the person who runs it.",
  busy: "The server is busy. Try again in a minute.",
};
function prodiSyncError(code) { return code ? x(prodiSyncErrors[code] || "Something went wrong. Try again.") : ""; }
const prodiSyncRoles = { owner: "team@@Owner", admin: "Admin", member: "Member", guest: "Guest" };
function prodiSyncCopy(text) {
  try { navigator.clipboard.writeText(text); Ne(x("Link copied")); } catch { Ne(x("Could not copy the link")); }
}
function prodiSyncStatusLine(state) {
  if (state.status === "syncing") return x("Syncing");
  if (state.status === "online") return state.pending ? x("Sending {count} changes", { count: state.pending }) : x("Up to date");
  return state.pending ? x("Offline, {count} changes wait on this Mac", { count: state.pending }) : x("Offline");
}

// ---------------------------------------------------------------------------------------------- Settings > Team
function prodiSyncInput({ value, onChange, placeholder, type, label, width, onEnter }) {
  return p.jsx("input", { className: "crm-input sync-input", style: width ? { width } : void 0, type: type || "text", value, placeholder, "aria-label": label || placeholder, spellCheck: !1, autoComplete: "off",
    onChange: (event) => onChange(event.target.value), onKeyDown: (event) => { event.stopPropagation(); if (event.key === "Enter" && onEnter) { event.preventDefault(); onEnter(); } } });
}
function prodiSyncSignIn({ state }) {
  const [mode, setMode] = L.useState("in");
  const [form, setForm] = L.useState({ server: state.server || "", name: (It().settings || {}).profileName || "", email: "", password: "", invite: "" });
  const [busy, setBusy] = L.useState(!1);
  const [error, setError] = L.useState(null);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const create = mode === "new";
  const ready = form.server.trim() && form.email.trim() && form.password && (!create || form.name.trim());
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(!0); setError(null);
    const res = await prodiSyncCall("signIn", { ...form, create });
    setBusy(!1);
    if (res.error) setError(res.error);
    else { prodiSyncApply(res); Ne(x("Signed in. Your tasks are syncing.")); }
  };
  return p.jsx(prodiSxSection, { id: "sync-account", title: x("Account"), hint: x("Sign in to a Prodi server to share lists, assign tasks and mention people. Without an account everything stays on this Mac."), foot: error ? prodiSyncError(error) : null, children: [
    p.jsx(prodiSxRow, { id: "sync-mode", title: x("I want to"), control: p.jsx(prodiSxSeg, { label: x("I want to"), value: mode, options: [{ value: "in", label: x("Sign in") }, { value: "new", label: x("Create an account") }], onChange: (v) => { setMode(v); setError(null); } }) }, "mode"),
    p.jsx(prodiSxRow, { id: "sync-server", title: x("Server"), hint: x("The address your team uses, for example https://prodi.example.com"), control: p.jsx(prodiSyncInput, { value: form.server, onChange: set("server"), placeholder: "https://", label: x("Server"), width: 260, onEnter: submit }) }, "server"),
    create ? p.jsx(prodiSxRow, { id: "sync-name", title: x("Your name"), control: p.jsx(prodiSyncInput, { value: form.name, onChange: set("name"), placeholder: x("Name"), width: 260, onEnter: submit }) }, "name") : null,
    p.jsx(prodiSxRow, { id: "sync-email", title: x("Email"), control: p.jsx(prodiSyncInput, { value: form.email, onChange: set("email"), placeholder: "name@company.com", label: x("Email"), type: "email", width: 260, onEnter: submit }) }, "email"),
    p.jsx(prodiSxRow, { id: "sync-password", title: x("Password"), hint: create ? x("At least 10 characters.") : null, control: p.jsx(prodiSyncInput, { value: form.password, onChange: set("password"), placeholder: x("Password"), type: "password", width: 260, onEnter: submit }) }, "password"),
    p.jsx(prodiSxRow, { id: "sync-invite", title: x("Invite link"), hint: create ? x("Needed unless you are the first person on this server.") : x("Optional. Joins the workspace it is for."), control: p.jsx(prodiSyncInput, { value: form.invite, onChange: set("invite"), placeholder: x("Paste the link"), label: x("Invite link"), width: 260, onEnter: submit }) }, "invite"),
    p.jsx(prodiSxRow, { id: "sync-go", title: "", control: p.jsx(prodiSxButton, { primary: !0, label: busy ? x("Connecting") : create ? x("Create account") : x("Sign in"), disabled: !ready || busy, onClick: submit }) }, "go"),
  ] });
}
function prodiSyncAccount({ state }) {
  let host = state.server || "";
  try { host = new URL(state.server).host; } catch {}
  const dot = state.status === "online" ? " on" : state.status === "syncing" ? " busy" : "";
  return p.jsx(prodiSxSection, { id: "sync-account", title: x("Account"), foot: state.lastError ? prodiSyncError(state.lastError) : null, children: [
    p.jsx(prodiSxRow, { id: "sync-me", lead: prodiSyncAvatar(state.user, 28), title: state.user ? state.user.name : "", hint: (state.user ? state.user.email : "") + (host ? prodiCrmSep() + host : ""),
      control: p.jsxs("span", { className: "crm-inline", children: [
        p.jsxs("span", { className: "sync-status" + dot, role: "status", children: [p.jsx("i", { "aria-hidden": "true" }), prodiSyncStatusLine(state)] }),
      ] }) }, "me"),
  ] });
}
// Sign out: one place, the very bottom of the Settings list, only while signed in.
function prodiSyncSignOut() { return prodiSyncCall("signOut").then((s) => { prodiSyncApply(s); Ne(x("Signed out. Shared lists left this Mac; your own tasks stay.")); }); }
function prodiSyncNavSignOut() {
  const state = prodiSyncUse();
  if (!state.signedIn) return null;
  return p.jsxs("button", { type: "button", className: "sx-item sx-signout", onClick: prodiSyncSignOut, children: [prodiSxIcon("log-out", 16), p.jsx("span", { children: x("Sign out") })] });
}
function prodiSyncWorkspaceStart() {
  const [name, setName] = L.useState("");
  const [link, setLink] = L.useState("");
  const [busy, setBusy] = L.useState(!1);
  const [error, setError] = L.useState(null);
  const run = async (channel, body, done) => {
    setBusy(!0); setError(null);
    const res = await prodiSyncCall(channel, body);
    setBusy(!1);
    if (res.error) setError(res.error); else { done(); prodiSyncCall("state").then(prodiSyncApply); }
  };
  return p.jsx(prodiSxSection, { id: "sync-workspace", title: x("Workspace"), hint: x("A workspace holds the lists you share and the people you share them with."), foot: error ? prodiSyncError(error) : null, children: [
    p.jsx(prodiSxRow, { id: "sync-create", title: x("Start a workspace"), control: p.jsxs("span", { className: "crm-inline", children: [
      p.jsx(prodiSyncInput, { value: name, onChange: setName, placeholder: x("Company or team name"), width: 200, onEnter: () => name.trim() && run("createWorkspace", { name }, () => setName("")) }),
      p.jsx(prodiSxButton, { label: x("Create"), disabled: !name.trim() || busy, onClick: () => run("createWorkspace", { name }, () => setName("")) }),
    ] }) }, "create"),
    p.jsx(prodiSyncJoinRow, { link, setLink, busy, run }, "join"),
  ] });
}
function prodiSyncJoinRow({ link, setLink, busy, run }) {
  return p.jsx(prodiSxRow, { id: "sync-join", title: x("Join with an invite link"), control: p.jsxs("span", { className: "crm-inline", children: [
    p.jsx(prodiSyncInput, { value: link, onChange: setLink, placeholder: x("Paste the link"), width: 200, onEnter: () => link.trim() && run("acceptInvite", { token: link }, () => setLink("")) }),
    p.jsx(prodiSxButton, { label: x("Join"), disabled: !link.trim() || busy, onClick: () => run("acceptInvite", { token: link }, () => setLink("")) }),
  ] }) });
}
function prodiSyncMembers({ org, dir, admin, me }) {
  const isOwner = dir.role === "owner";
  const change = async (user, role) => { const res = await prodiSyncCall("setRole", { org, user, role }); if (res.error) Ne(prodiSyncError(res.error)); prodiSyncLoadDirs(); };
  const remove = async (m) => { const res = await prodiSyncCall("removeMember", { org, user: m.id }); if (res.error) Ne(prodiSyncError(res.error)); else Ne(x("Removed {name}", { name: m.name })); prodiSyncLoadDirs(); };
  return p.jsx(prodiSxSection, { id: "sync-members", title: x("Members"), children: (dir.members || []).map((m) => {
    const editable = admin && m.role !== "owner" && m.id !== me && (isOwner || m.role !== "admin");
    const roles = (isOwner ? ["admin", "member", "guest"] : ["member", "guest"]).map((r) => ({ value: r, label: x(prodiSyncRoles[r]) }));
    return p.jsx(prodiSxRow, { id: "sync-member", lead: prodiSyncAvatar(m, 28), title: m.name + (m.id === me ? " (" + x("you") + ")" : ""), hint: m.email || "",
      control: editable
        ? p.jsxs("span", { className: "crm-inline", children: [p.jsx(prodiSxSelect, { label: x("Role of {name}", { name: m.name }), value: m.role, options: roles, onChange: (r) => change(m.id, r), width: 110 }), p.jsx(prodiSxIconButton, { icon: "x", label: x("Remove {name}", { name: m.name }), onClick: () => remove(m) })] })
        : p.jsx("span", { className: "sync-role", children: x(prodiSyncRoles[m.role] || m.role) }) }, m.id);
  }) });
}
function prodiSyncInvites({ org, dir }) {
  const [email, setEmail] = L.useState("");
  const [role, setRole] = L.useState("member");
  const [sent, setSent] = L.useState(null);
  const [pending, setPending] = L.useState([]);
  const [error, setError] = L.useState(null);
  const load = () => prodiSyncCall("invites", { org }).then((res) => { if (!res.error) setPending(res.invites || []); });
  L.useEffect(() => { load(); }, [org]);
  const invite = async () => {
    if (!email.trim()) return;
    setError(null);
    const res = await prodiSyncCall("invite", { org, email, role });
    if (res.error) { setError(res.error); return; }
    setSent({ email: res.invite.email, link: res.link });
    setEmail("");
    load();
  };
  const roles = (dir.role === "owner" ? ["member", "admin", "guest"] : ["member", "guest"]).map((r) => ({ value: r, label: x(prodiSyncRoles[r]) }));
  return p.jsx(prodiSxSection, { id: "sync-invite", title: x("Invite people"), hint: x("Members see every list in the workspace. Guests see only the lists you give them."), foot: error ? prodiSyncError(error) : null, children: [
    p.jsx(prodiSxRow, { id: "sync-invite-new", title: x("Email"), control: p.jsxs("span", { className: "crm-inline", children: [
      p.jsx(prodiSyncInput, { value: email, onChange: setEmail, placeholder: "name@company.com", type: "email", label: x("Email"), width: 200, onEnter: invite }),
      p.jsx(prodiSxSelect, { label: x("Role"), value: role, options: roles, onChange: setRole, width: 100 }),
      p.jsx(prodiSxButton, { primary: !0, label: x("Invite"), disabled: !email.trim(), onClick: invite }),
    ] }) }, "new"),
    sent ? p.jsx(prodiSxRow, { id: "sync-invite-link", title: x("Invite link for {email}", { email: sent.email }), hint: x("Send it to them. It works for 7 days and only for that email address."), control: p.jsx(prodiSxButton, { label: x("Copy link"), onClick: () => prodiSyncCopy(sent.link) }) }, "link") : null,
    ...pending.map((inv) => p.jsx(prodiSxRow, { id: "sync-pending", title: inv.email, hint: x("Invited as {role}, waiting", { role: x(prodiSyncRoles[inv.role] || inv.role).toLowerCase() }), control: p.jsx(prodiSxIconButton, { icon: "x", label: x("Cancel the invite for {email}", { email: inv.email }), onClick: () => prodiSyncCall("revokeInvite", { org, id: inv.id }).then(load) }) }, inv.id)),
  ] });
}
function prodiSyncAccess({ org, dir, list }) {
  const people = (dir.members || []).filter((m) => m.role !== "owner" && m.role !== "admin" && (list.private || m.role === "guest"));
  if (!people.length) return null;
  const levelOf = (m) => { const g = (dir.grants || []).find((g) => g.subject_type === "user" && g.subject_id === m.id && g.object_type === "list" && g.object_id === list.id); return g ? g.level : "none"; };
  const levels = [["none", "No access"], ["view", "Can view"], ["comment", "Can comment"], ["edit", "Can edit"], ["full", "Full access"]].map(([value, label]) => ({ value, label: x(label) }));
  const set = async (m, level) => {
    const res = await prodiSyncCall("grant", { org, grant: { subject_type: "user", subject_id: m.id, object_type: "list", object_id: list.id, level } });
    if (res.error) Ne(prodiSyncError(res.error));
    prodiSyncLoadDirs();
  };
  return p.jsx("div", { className: "sync-access", children: people.map((m) => p.jsxs("div", { className: "sync-access-row", children: [
    prodiSyncAvatar(m, 20), p.jsx("span", { className: "sync-access-name", children: m.name }), p.jsx("small", { children: x(prodiSyncRoles[m.role]) }),
    p.jsx(prodiSxSelect, { label: x("Access for {name}", { name: m.name }), value: levelOf(m), options: levels, onChange: (level) => set(m, level), width: 130 }),
  ] }, m.id)) });
}
function prodiSyncSharedLists({ org, dir, admin }) {
  const doc = et();
  const lists = (doc.lists || []).filter((l) => !l.workspace || l.workspace === org);
  const share = (list, on) => Pe((d) => {
    const l = d.lists.find((v) => v.id === list.id);
    if (!l) return;
    if (on) l.workspace = org; else { delete l.workspace; delete l.private; }
  });
  const setPrivate = (list, on) => Pe((d) => { const l = d.lists.find((v) => v.id === list.id); if (l) l.private = on; });
  if (!lists.length) return null;
  return p.jsx(prodiSxSection, { id: "sync-lists", title: x("Shared lists"), hint: x("A shared list moves into the workspace with its tasks and comments. Members can see and edit it."), children: lists.flatMap((list) => {
    const on = list.workspace === org;
    const count = doc.tasks.filter((t) => t.listId === list.id && !t.done).length;
    return [p.jsx(prodiSxRow, { id: "sync-list", lead: prodiListIconNode(list.id, 16), title: list.name, hint: on ? (list.private ? x("Private: only the people below and admins") : x("Everyone in the workspace")) + prodiCrmSep() + (count === 1 ? x("1 open task") : x("{count} open tasks", { count })) : x("Only on this account"),
      control: p.jsxs("span", { className: "crm-inline", children: [
        on && admin ? p.jsx(prodiSxSelect, { label: x("Who sees {name}", { name: list.name }), value: list.private ? "private" : "all", options: [{ value: "all", label: x("Everyone") }, { value: "private", label: x("Private") }], onChange: (v) => setPrivate(list, v === "private"), width: 110 }) : null,
        p.jsx(prodiSxSwitch, { checked: on, label: x("Share {name}", { name: list.name }), disabled: on && !admin, onChange: (v) => share(list, v) }),
      ] }) }, list.id), on && admin ? p.jsx(prodiSyncAccess, { org, dir, list }, list.id + "-access") : null];
  }) });
}
// "Storage 1.2 GB of 5 GB": what the workspace's shared files use on the server.
function prodiSyncBytes(n) {
  if (!(n > 0)) return "0 KB";
  if (n < 1048576) return Math.max(1, Math.round(n / 1024)) + " KB";
  if (n < 1073741824) return Math.round(n / 104857.6) / 10 + " MB";
  return Math.round(n / 107374182.4) / 10 + " GB";
}
function prodiSyncStorage({ org }) {
  const [usage, setUsage] = L.useState(null);
  L.useEffect(() => {
    let live = !0;
    prodiSyncCall("usage", { org }).then((res) => { if (live && res && !res.error && typeof res.blobBytes === "number") setUsage(res); });
    return () => { live = !1; };
  }, [org]);
  if (!usage) return null;
  const used = prodiSyncBytes(usage.blobBytes);
  return p.jsx(prodiSxSection, { id: "sync-storage", title: x("Storage"), children: p.jsx(prodiSxRow, {
    id: "sync-storage-row", title: usage.quotaBytes > 0 ? x("{used} of {total}", { used, total: prodiSyncBytes(usage.quotaBytes) }) : x("{used} used", { used }),
    hint: x("Files attached to shared tasks"),
  }, "storage") });
}
function prodiSyncSettings() {
  const state = prodiSyncUse();
  const teams = prodiSyncTeams(state);
  const [pick, setPick] = L.useState(null);
  const org = (teams.find((o) => o.id === pick) || teams[0] || {}).id;
  const dir = org ? state.dirs[org] : null;
  const me = prodiSyncMe();
  const admin = !!dir && (dir.role === "owner" || dir.role === "admin");
  if (!prodiSyncBridge()) return p.jsx(prodiSxPage, { title: x("Team"), desc: x("Your account, your workspace and the people you share lists with."), children: p.jsx("p", { className: "sx-hint" }, x("Teams work in the Mac app.")) });
  return p.jsx(prodiSxPage, { title: x("Team"), desc: x("Your account, your workspace and the people you share lists with."), children: p.jsxs("div", { className: "sync-page", children: [
    state.signedIn ? p.jsx(prodiSyncAccount, { state }) : p.jsx(prodiSyncSignIn, { state }),
    state.signedIn && !teams.length ? p.jsx(prodiSyncWorkspaceStart, {}) : null,
    state.signedIn && teams.length ? p.jsx(prodiSxSection, { id: "sync-workspace", title: x("Workspace"), children: [
      p.jsx(prodiSxRow, { id: "sync-org", title: dir && dir.org ? dir.org.name : (teams.find((o) => o.id === org) || {}).name, hint: x("Your role: {role}", { role: x(prodiSyncRoles[dir ? dir.role : "member"]).toLowerCase() }),
        control: teams.length > 1 ? p.jsx(prodiSxSelect, { label: x("Workspace"), value: org, options: teams.map((o) => ({ value: o.id, label: o.name })), onChange: setPick, width: 180 }) : null }, "org"),
    ] }) : null,
    state.signedIn && org ? p.jsx(prodiSyncStorage, { org }, "storage-" + org) : null,
    dir ? p.jsx(prodiSyncMembers, { org, dir, admin, me }) : null,
    dir && admin ? p.jsx(prodiSyncInvites, { org, dir }, org) : null,
    dir ? p.jsx(prodiSyncSharedLists, { org, dir, admin }) : null,
  ] }) });
}

// ---------------------------------------------------------------------------------------------- task panel: Assignees
function prodiSyncAssignees({ task }) {
  const state = prodiSyncUse();
  const list = prodiSyncListOf(task);
  const dir = list ? state.dirs[list.workspace] : null;
  const [at, setAt] = L.useState(null);
  prodiSyncUseEscape(!!at, () => setAt(null));
  const ids = Array.isArray(task.assignees) ? task.assignees : [];
  const granted = (m) => m.role !== "guest" || (dir.grants || []).some((g) => g.subject_type === "user" && g.subject_id === m.id && g.object_id === task.listId && g.level !== "none");
  const people = dir ? (dir.members || []).filter(granted) : [];
  const byId = new Map(people.map((m) => [m.id, m]));
  const toggle = (id) => wi(task.id, { assignees: ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id] });
  const shown = ids.map((id) => byId.get(id) || { id, name: prodiSyncName(id) });
  return p.jsxs("div", { className: "tp7-anchor", children: [
    p.jsx("button", { type: "button", className: "tp7-field sync-assignees" + (at ? " on" : ""), "aria-label": x("Assignees"), onClick: (event) => setAt(at ? null : prodiFloatAt7(event.currentTarget.getBoundingClientRect(), 260, 320)),
      children: shown.length
        ? [p.jsx("span", { className: "sync-faces", children: shown.slice(0, 4).map((m) => p.jsx(L.Fragment, { children: prodiSyncAvatar(m, 22) }, m.id)) }, "f"), p.jsx("span", { className: "tp7-ellipsis", children: shown.length === 1 ? shown[0].name : x("{count} people", { count: shown.length }) }, "n")]
        : p.jsx("span", { className: "ph", children: x("Empty") }) }),
    at ? p.jsxs(p.Fragment, { children: [
      p.jsx("div", { className: "tp7-catch", onPointerDown: () => setAt(null) }),
      p.jsx("div", { className: "tp7-pop pp7 sync-pop", style: at, role: "menu", "aria-label": x("Assign to"), children: people.length
        ? people.map((m) => p.jsxs("button", { type: "button", role: "menuitemcheckbox", "aria-checked": ids.includes(m.id), className: "pp7-item" + (ids.includes(m.id) ? " on" : ""), onClick: () => toggle(m.id), children: [
            prodiSyncAvatar(m, 22), p.jsx("span", { className: "pp7-name", children: m.name + (m.id === prodiSyncMe() ? " (" + x("you") + ")" : "") }), ids.includes(m.id) ? p.jsx("span", { className: "pp7-check", children: prodiIcon("check", 14) }) : null] }, m.id))
        : p.jsx("p", { className: "sync-pop-empty", children: x("Loading people") }) }),
    ] }) : null,
  ] });
}

// ---------------------------------------------------------------------------------------------- Inbox
const prodiSyncKinds = {
  assigned: "{name} assigned you",
  mentioned: "{name} mentioned you",
  comment: "{name} commented",
  comment_assigned: "{name} gave you a comment to handle",
  comment_resolved: "{name} resolved your comment",
  closed: "{name} completed it",
};
function prodiSyncInbox({ at, onClose }) {
  const state = prodiSyncUse();
  const [items, setItems] = L.useState(null);
  const load = () => prodiSyncCall("notifications", {}).then((res) => { if (!res.error) { setItems(res.notifications || []); prodiSyncStore.set({ unread: res.unread || 0 }); } else setItems([]); });
  L.useEffect(() => { load(); }, [state.inboxNonce]);
  prodiSyncUseEscape(!0, onClose);
  const groups = [];
  for (const n of items || []) {
    const id = (n.task && n.task.id) || n.entity_id;
    let g = groups.find((v) => v.id === id);
    if (!g) groups.push(g = { id, task: n.task, items: [] });
    g.items.push(n);
  }
  const open = async (g) => {
    const unread = g.items.filter((n) => !n.read_at).map((n) => n.id);
    if (unread.length) prodiSyncCall("markRead", { ids: unread }).then(prodiSyncLoadUnread);
    onClose();
    if (g.task && g.task.id && It().tasks.some((t) => t.id === g.task.id)) xe({ selectedTaskId: g.task.id, openTaskId: g.task.id });
  };
  const readAll = () => prodiSyncCall("markRead", { ids: "all" }).then(() => { load(); prodiSyncLoadUnread(); });
  return p.jsxs(p.Fragment, { children: [
    p.jsx("div", { className: "tp7-catch sync-inbox-catch", onPointerDown: onClose }),
    p.jsxs("div", { className: "tp7-pop sync-inbox", style: at, role: "dialog", "aria-label": x("Inbox"), children: [
      p.jsxs("header", { className: "sync-inbox-head", children: [p.jsx("h3", { children: x("Inbox") }), state.unread ? p.jsx("button", { type: "button", className: "sx-link", onClick: readAll, children: x("Mark all as read") }) : null] }),
      items === null ? p.jsx("p", { className: "sync-pop-empty", children: x("Loading") })
        : !groups.length ? p.jsx("p", { className: "sync-pop-empty", children: x("Nothing new. Assignments, mentions and comments on your tasks show here.") })
        : groups.map((g) => p.jsxs("button", { type: "button", className: "sync-inbox-group" + (g.items.some((n) => !n.read_at) ? " unread" : ""), onClick: () => open(g), children: [
            p.jsx("b", { className: "sync-inbox-title", children: (g.task && g.task.title) || x("A task") }),
            ...g.items.slice(0, 3).map((n) => p.jsxs("span", { className: "sync-inbox-line", children: [prodiSyncAvatar(prodiSyncPeople().get(n.actor_id) || { name: prodiSyncName(n.actor_id) }, 18), p.jsx("span", { children: x(prodiSyncKinds[n.kind] || "{name} changed it", { name: prodiSyncName(n.actor_id) }) }), p.jsx("small", { children: prodiSyncWhen(n.created_at) })] }, n.id)),
          ] }, g.id)),
    ] }),
  ] });
}
function prodiSyncBell({ look }) {
  const state = prodiSyncUse();
  const [at, setAt] = L.useState(null);
  if (!state.signedIn) return null;
  const toggle = (event) => {
    if (at) { setAt(null); return; }
    const box = event.currentTarget.getBoundingClientRect();
    // Opens upward from the foot of the bell, like the other rail panels.
    setAt({ "--pl": box.right + 8 + "px", "--pt": "auto", "--pb": Math.max(12, window.innerHeight - box.bottom) + "px", "--pmax": Math.min(460, box.bottom - 12) + "px" });
  };
  return p.jsxs(p.Fragment, { children: [
    p.jsxs("button", { type: "button", className: "rail-item sync-bell" + (at ? " active" : ""), title: look && look.tips && !look.labels ? x("Inbox") : void 0, "aria-label": state.unread ? x("Inbox, {count} unread", { count: state.unread }) : x("Inbox"), onClick: toggle, children: [
      p.jsxs("span", { className: "rail-icon", children: [prodiSxIcon("bell", look ? look.icon : 20), state.unread ? p.jsx("span", { className: "rail-badge tabular", children: state.unread > 99 ? "99+" : state.unread }) : null] }),
      look && look.labels ? p.jsx("span", { className: "rail-label", children: x("Inbox") }) : null,
    ] }),
    // Drawn on the page itself, so it stays above Settings and every other page.
    at ? rv.createPortal(p.jsx(prodiSyncInbox, { at, onClose: () => setAt(null) }), document.body) : null,
  ] });
}
