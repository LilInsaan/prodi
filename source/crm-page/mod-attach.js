// Attachments (Scratchbook pages, the task panel and comments): a quiet strip of small tiles. Pictures are thumbnails, other
// files are chips with their type, name and size. Hover or keyboard focus shows Download, Show in Finder and Remove.
// prodiAttachments7 and prodiAttachList33 in index.html draw through these (hooks_attach.py).
// Files on tasks in shared lists also travel to teammates (the app uploads them and fetches theirs): a tile can be uploading,
// waiting to upload, failed (with Retry), or a file from a teammate that is only in the cloud until it is opened or downloaded.
const prodiAttachThumbs40 = new Map();

// What the app reports about files in transit, by content hash: {up: {sha: {state, size, sent, error}}, down: {sha: {state, size, received, error}}}.
const prodiAttachBlobs40 = (() => {
  let snapshot = { up: {}, down: {} };
  const subs = new Set();
  return { get: () => snapshot, set: (next) => { snapshot = next && next.up ? next : { up: {}, down: {} }; subs.forEach((fn) => fn()); }, sub: (fn) => { subs.add(fn); return () => subs.delete(fn); } };
})();
function prodiAttachBlobsSet40(snapshot) { prodiAttachBlobs40.set(snapshot); }
function prodiAttachBlobUse40(file) {
  if (file && file.sha256 && typeof prodiSyncInit === "function") prodiSyncInit();
  return L.useSyncExternalStore(prodiAttachBlobs40.sub, prodiAttachBlobs40.get);
}

// What a tile shows besides its size: null for a plain local file.
function prodiAttachStatus40(file, snapshot) {
  const sha = file && file.sha256;
  if (!sha) return null;
  const down = snapshot.down[sha];
  if (down) return down.state === "downloading" ? { kind: "downloading", percent: down.size ? Math.min(99, Math.floor(down.received / down.size * 100)) : 0 } : { kind: "dlfailed", error: down.error };
  const up = file.path ? snapshot.up[sha] : null;
  if (up) {
    if (up.state === "uploading") return { kind: "uploading", percent: up.size ? Math.min(99, Math.floor(up.sent / up.size * 100)) : 0 };
    if (up.state === "failed") return { kind: "failed", error: up.error };
    return { kind: "waiting" };
  }
  return !file.path && file.org ? { kind: "cloud" } : null;
}

function prodiAttachStatusText40(status) {
  if (!status) return "";
  if (status.kind === "uploading") return x("Uploading {percent}%", { percent: status.percent });
  if (status.kind === "downloading") return x("Downloading {percent}%", { percent: status.percent });
  if (status.kind === "waiting") return x("Waiting to upload");
  if (status.kind === "failed") return x("Upload failed");
  if (status.kind === "dlfailed") return x("Download failed");
  return x("In the cloud");
}

// Why a transfer stopped, in words (the app only sends a short code).
function prodiAttachWhy40(code, name) {
  if (code === "not_uploaded") return x("This file is not uploaded yet. Try again once the sender is back online.");
  if (code === "quota") return x("The team storage is full.");
  if (code === "too_large") return x("This file is too large for the team server.");
  if (code === "forbidden" || code === "not_found") return x("You do not have access to this file.");
  if (code === "hash_mismatch") return x("The file did not match the original and was discarded.");
  if (code === "network" || code === "offline" || code === "timeout") return x("Could not reach the server. Check your connection.");
  if (code === "signed_out" || code === "session_ended") return x("Sign in to open team files.");
  if (code === "disk") return x("Could not save the file on this Mac.");
  if (code === "server") return x("The server did not accept it after several tries.");
  return x("Could not download {name}", { name: name || "" });
}

// The file's place on this Mac, fetching it from the team first when it is only in the cloud. Returns null (after saying why) when it cannot.
const prodiAttachTried40 = new Map();
async function prodiAttachEnsure40(file, quiet) {
  if (file.path) return file.path;
  if (!file.sha256 || !file.org || typeof prodiSyncCall !== "function") {
    // A file block from someone else's page: only its name travels, the file itself stays where it was added.
    if (!quiet) Ne(x("Only on the Mac it was added from"));
    return null;
  }
  const res = await prodiSyncCall("blobFetch", { org: file.org, sha256: file.sha256, size: file.size });
  if (res && res.path) return res.path;
  const code = (res && res.error) || "failed";
  if (code !== "canceled" && !quiet) Ne(prodiAttachWhy40(code, file.name));
  return null;
}
function prodiAttachRetry40(file) { if (file.sha256 && typeof prodiSyncCall === "function") prodiSyncCall("blobRetry", { sha256: file.sha256 }); }
function prodiAttachCancel40(file) { if (file.sha256 && typeof prodiSyncCall === "function") prodiSyncCall("blobCancel", { sha256: file.sha256 }); }

function prodiAttachIsImage40(file) { return /^image\//.test((file && file.type) || ""); }

// The short type label and its colour family: PDF, DOCX, XLSX, ZIP...
function prodiAttachKind40(file) {
  const name = String((file && file.name) || "");
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const label = (ext || "file").slice(0, 4).toUpperCase();
  const tone = /^(pdf)$/.test(ext) ? "red"
    : /^(doc|docx|pages|rtf|odt|txt|md)$/.test(ext) ? "blue"
    : /^(xls|xlsx|csv|numbers|ods|tsv)$/.test(ext) ? "green"
    : /^(ppt|pptx|key|odp)$/.test(ext) ? "orange"
    : /^(zip|rar|7z|tar|gz|tgz|bz2|xz|dmg|pkg)$/.test(ext) ? "amber"
    : /^(mp3|wav|m4a|aac|flac|ogg|mp4|mov|m4v|avi|mkv|webm)$/.test(ext) ? "violet"
    : "plain";
  return { label, tone };
}

async function prodiAttachOpen40(file) {
  const bridge = window.prodiBridge;
  const where = await prodiAttachEnsure40(file);
  if (where && bridge && bridge.attachOpen) bridge.attachOpen(where, file.name);
}

async function prodiAttachReveal40(file) {
  const bridge = window.prodiBridge;
  const where = await prodiAttachEnsure40(file);
  if (where && bridge && bridge.attachReveal) bridge.attachReveal(where, file.name);
}

async function prodiAttachDownload40(file) {
  const bridge = window.prodiBridge;
  if (!bridge || !bridge.attachDownload) { Ne(x("Attachments need the Mac app.")); return; }
  try {
    const where = await prodiAttachEnsure40(file);
    if (!where) return;
    const done = await bridge.attachDownload({ path: where, name: file.name });
    if (done && done.ok) Ne(x("Saved {name}", { name: String(done.path).split(/[\\/]/).pop() }));
    else if (!done || !done.canceled) Ne(x("Could not save {name}", { name: file.name }));
  } catch { Ne(x("Could not save {name}", { name: file.name })); }
}

async function prodiAttachDownloadAll40(files) {
  const bridge = window.prodiBridge;
  if (!bridge || !bridge.attachDownloadAll) { Ne(x("Attachments need the Mac app.")); return; }
  try {
    const here = [];
    for (const f of files) { const where = await prodiAttachEnsure40(f, !0); if (where) here.push({ path: where, name: f.name }); }
    if (!here.length) { Ne(x("Could not save the files")); return; }
    const done = await bridge.attachDownloadAll(here);
    if (done && done.canceled) return;
    if (done && done.count) Ne(done.failed ? x("Saved {count} files, some could not be saved", { count: done.count }) : done.count === 1 ? x("Saved 1 file") : x("Saved {count} files", { count: done.count }));
    else Ne(x("Could not save the files"));
  } catch { Ne(x("Could not save the files")); }
}

function prodiAttachActs40({ file, onRemove }) {
  const button = (label, icon, run, extra) => p.jsx("button", {
    type: "button", className: "att40-act" + (extra ? " " + extra : ""), title: label, "aria-label": label,
    onClick: (event) => { event.stopPropagation(); run(); },
    children: prodiIcon(icon, 15),
  });
  return p.jsxs("div", { className: "att40-acts", role: "group", "aria-label": file.name, children: [
    button(x("Download"), "download", () => prodiAttachDownload40(file)),
    button(x("Show in Finder"), "folder", () => prodiAttachReveal40(file)),
    onRemove ? button(x("Remove"), "close", () => onRemove(file), "danger") : null,
  ] });
}

// A small cloud with a down arrow, for a file that is not on this Mac yet.
function prodiAttachCloud40(size) {
  if (typeof prodiIcons === "object" && prodiIcons && !prodiIcons.cloudDown40) prodiIcons.cloudDown40 = "M7 18.5a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.5 1.2A3.9 3.9 0 0 1 17.5 18.5M12 12v7m-2.5-2.5L12 19l2.5-2.5";
  return prodiIcon("cloudDown40", size, "att40-cloudic");
}

// A thin bar along the bottom of a tile while a file goes up or comes down.
function prodiAttachBar40({ status }) {
  if (!status || (status.kind !== "uploading" && status.kind !== "downloading")) return null;
  return p.jsx("span", { className: "att40-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": status.percent, children: p.jsx("i", { style: { inlineSize: Math.max(4, status.percent) + "%" } }) });
}

// Retry for a failed upload; Cancel for a download in progress.
function prodiAttachFix40({ file, status, className }) {
  if (!status) return null;
  const retry = status.kind === "failed";
  const cancel = status.kind === "downloading";
  if (!retry && !cancel) return null;
  return p.jsx("button", { type: "button", className: "att40-fix " + (className || ""), title: retry ? prodiAttachWhy40(status.error, file.name) : void 0,
    onClick: (event) => { event.stopPropagation(); if (retry) prodiAttachRetry40(file); else prodiAttachCancel40(file); }, children: retry ? x("Retry") : x("Cancel") });
}

function prodiAttachImage40({ file, onRemove }) {
  const snapshot = prodiAttachBlobUse40(file);
  const status = prodiAttachStatus40(file, snapshot);
  const [src, setSrc] = L.useState(prodiAttachThumbs40.get(file.path) || "");
  const box = L.useRef(null);
  L.useEffect(() => {
    let live = !0;
    const bridge = window.prodiBridge;
    if (file.path && !src && bridge && bridge.attachThumb) bridge.attachThumb(file.path).then((url) => { if (url) prodiAttachThumbs40.set(file.path, url); if (live && url) setSrc(url); }).catch(() => {});
    return () => { live = !1; };
  }, [file.path]);
  // A teammate's picture (up to 10 MB) is fetched for its thumbnail when the tile scrolls into view; the document then gets its path.
  L.useEffect(() => {
    if (file.path || !file.sha256 || !file.org || !(file.size <= 10 * 1024 * 1024) || !box.current || typeof IntersectionObserver !== "function") return;
    const seen = prodiAttachTried40.get(file.sha256);
    if (seen && Date.now() - seen < 60000) return;
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      watcher.disconnect();
      prodiAttachTried40.set(file.sha256, Date.now());
      prodiAttachEnsure40(file, !0);
    });
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, [file.path, file.sha256]);
  const kind = prodiAttachKind40(file);
  const note = status && status.kind !== "cloud" ? prodiAttachStatusText40(status) : "";
  return p.jsxs("div", { className: "att40-tile att40-image" + (status ? " att40-" + status.kind : ""), children: [
    p.jsxs("button", { type: "button", ref: box, className: "att40-open", title: file.name, "aria-label": x("Open {name}", { name: file.name }), onClick: () => prodiAttachOpen40(file),
      children: [
        src ? p.jsx("img", { src, alt: "", draggable: !1 }) : p.jsx("span", { className: "att40-type tone-" + kind.tone, children: kind.label }),
        !src && status && status.kind === "cloud" ? prodiAttachCloud40(13) : null,
        note ? p.jsx("span", { className: "att40-note", children: note }) : null,
        p.jsx(prodiAttachBar40, { status }),
      ] }),
    p.jsx(prodiAttachFix40, { file, status, className: "att40-fix-image" }),
    p.jsx(prodiAttachActs40, { file, onRemove }),
  ] });
}

function prodiAttachFile40({ file, onRemove }) {
  const snapshot = prodiAttachBlobUse40(file);
  const status = prodiAttachStatus40(file, snapshot);
  const kind = prodiAttachKind40(file);
  const size = prodiFileSize7(file.size);
  const note = prodiAttachStatusText40(status);
  return p.jsxs("div", { className: "att40-tile att40-file" + (status ? " att40-" + status.kind : ""), children: [
    p.jsxs("button", { type: "button", className: "att40-open", title: file.name, "aria-label": x("Open {name}", { name: file.name }), onClick: () => prodiAttachOpen40(file), children: [
      p.jsx("span", { className: "att40-type tone-" + kind.tone, children: kind.label }),
      p.jsxs("span", { className: "att40-text", children: [
        p.jsx("b", { dir: "auto", children: file.name }),
        size || note ? p.jsxs("small", { children: [
          size ? p.jsx("bdi", { dir: "ltr", children: size }) : null,
          size && note ? (typeof prodiCrmSep === "function" ? prodiCrmSep() : " \u00B7 ") : null,
          note ? p.jsxs("span", { className: "att40-state", children: [status.kind === "cloud" ? prodiAttachCloud40(12) : null, note] }) : null,
        ] }) : null,
      ] }),
      p.jsx(prodiAttachBar40, { status }),
    ] }),
    p.jsx(prodiAttachFix40, { file, status, className: "att40-fix-file" }),
    p.jsx(prodiAttachActs40, { file, onRemove }),
  ] });
}

function prodiAttachTiles40({ files, onRemove }) {
  if (!files || !files.length) return null;
  const images = files.filter(prodiAttachIsImage40);
  const others = files.filter((f) => !prodiAttachIsImage40(f));
  return p.jsxs("div", { className: "att40-tiles", children: [
    ...images.map((f) => p.jsx(prodiAttachImage40, { file: f, onRemove }, f.id)),
    ...others.map((f) => p.jsx(prodiAttachFile40, { file: f, onRemove }, f.id)),
  ] });
}

// The section around the tiles: a quiet heading, the count when there is more than one file, and Download all.
function prodiAttachSection40({ root, list, className, head, onRemove }) {
  return p.jsxs("section", { ref: root, className: "att40 " + className, children: [
    p.jsxs("div", { className: "att40-head", children: [
      p.jsx("h3", { children: x("Attachments") }),
      list.length > 1 ? p.jsx("span", { className: "att40-count", children: list.length }) : null,
      p.jsx("span", { className: "dp7-grow" }),
      list.length > 1 ? p.jsxs("button", { type: "button", className: "att40-all", onClick: () => prodiAttachDownloadAll40(list), children: [prodiIcon("download", 14), x("Download all")] }) : null,
      head,
    ] }),
    p.jsx(prodiAttachTiles40, { files: list, onRemove }),
  ] });
}
