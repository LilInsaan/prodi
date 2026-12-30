// ====================================================================================================
// Lists in every rich text editor (Scratchbook pages, task notes): one model for bulleted, numbered and checklist items.
//
// The schema already lets any list sit inside any item (listItem and taskItem both hold "paragraph block*"), so a bullet can live
// under a checklist item and a checklist under a bullet. What TipTap's own commands could not do is cross the kinds: its Tab
// (sinkListItem) only nests an item under a previous item of the same list, its Shift-Tab (liftListItem) only lifts into a list of
// the same item type, and its toggle commands change the whole list around the caret. These commands work on items whatever
// their kind, and each one is a single transaction (one Undo):
//
// - Indent (Tab, Mod-], the Indent tile): the selected items go under the item above them. For the first item of a list that is the
//   last item of a list right before it (a bullet typed after a checklist nests under its last item). It keeps its own kind; it
//   joins a sublist of the same kind at the end of that item, or starts one. With nothing above it, Tab does nothing and the
//   caret stays in the editor. Outside lists Tab is left to the page (focus moves on, as it always has).
// - Outdent (Shift-Tab, Mod-[, the Outdent tile, Backspace at the start of an item): the items go one level out and keep their
//   kind. Under an item of another kind the outer list is split around them; items that followed them become their children so
//   the order on screen never changes. At the top level an item becomes plain text.
// - Enter on an empty item: a nested one goes one level out and continues the outer list (it takes the outer kind, so Enter twice
//   gets back to the outer checklist); a top-level one leaves the list.
// - Kind (toolbar buttons, slash commands, Mod-Shift-7/8/9, "- ", "1. ", "[] " typed at the start of an item): only the selected
//   items change; the list is split around them and they join a neighbouring list of the new kind. When every selected line is
//   already that kind, they turn back into plain text.
//
// ====================================================================================================

const prodiListsKinds = { bulletList: "listItem", orderedList: "listItem", taskList: "taskItem" };
const prodiListsIs = (node) => !!node && Object.prototype.hasOwnProperty.call(prodiListsKinds, node.type.name);
const prodiListsIsItem = (node) => !!node && (node.type.name === "listItem" || node.type.name === "taskItem");
const prodiListsKids = (node, from, to) => { const out = []; for (let i = from; i < to; i += 1) out.push(node.child(i)); return out; };

// The depth of the innermost list item around a position (-1 outside lists).
function prodiListsItemDepth($pos, below) {
  for (let d = Math.min(below == null ? $pos.depth : below, $pos.depth); d > 1; d -= 1) if (prodiListsIsItem($pos.node(d)) && prodiListsIs($pos.node(d - 1))) return d;
  return -1;
}
// The innermost list that holds both ends of the selection, and the items a..b of it that the selection covers.
function prodiListsRange(sel) {
  const { $from, $to } = sel;
  for (let d = prodiListsItemDepth($from); d > 1; d = prodiListsItemDepth($from, d - 1)) {
    const ld = d - 1;
    if ($to.depth > ld && $to.start(ld) === $from.start(ld)) return { list: $from.node(ld), pos: $from.before(ld), depth: ld, a: $from.index(ld), b: $to.index(ld) };
  }
  return null;
}
// A list node shaped like `like` (its attributes), of `type`, holding `items`. Numbered lists get `start`.
function prodiListsMake(like, type, items, start) {
  const attrs = {};
  for (const key of Object.keys(type.attrs)) if (like && key in like.attrs) attrs[key] = like.attrs[key];
  if (type.name === "orderedList") attrs.start = start || 1;
  return type.create(attrs, X.fromArray(items));
}
// An item as another item type, with the same content (the textblocks inside stay the very same nodes, so the caret finds them).
function prodiListsRetype(item, itemType) {
  if (item.type === itemType) return item;
  const attrs = {};
  for (const key of Object.keys(itemType.attrs)) if (key in item.attrs && key !== "checked" && key !== "prodiRank") attrs[key] = item.attrs[key];
  return itemType.create(attrs, item.content, item.marks);
}

// The caret is kept by identity: ProseMirror reuses unchanged nodes when a range is replaced, so after a rebuild the textblock the
// caret was in is found again and the caret goes back to the same offset in it. `swap` maps textblocks that were recreated.
function prodiListsMark(sel) {
  return { anchor: sel.$anchor.parent, aOff: sel.$anchor.parentOffset, head: sel.$head.parent, hOff: sel.$head.parentOffset, ok: sel.$anchor.parent.isTextblock && sel.$head.parent.isTextblock, swap: new Map() };
}
function prodiListsRestore(tr, mark) {
  if (!mark.ok) return;
  const want = [mark.swap.get(mark.anchor) || mark.anchor, mark.swap.get(mark.head) || mark.head];
  const found = [null, null];
  tr.doc.descendants((node, pos) => {
    if (found[0] != null && found[1] != null) return !1;
    if (!node.isTextblock) return !0;
    if (found[0] == null && node === want[0]) found[0] = pos + 1 + Math.min(mark.aOff, node.content.size);
    if (found[1] == null && node === want[1]) found[1] = pos + 1 + Math.min(mark.hOff, node.content.size);
    return !1;
  });
  if (found[0] == null || found[1] == null) return;
  try { tr.setSelection(fe.create(tr.doc, found[0], found[1])); } catch {}
}

// ---------------------------------------------------------------------------------------------- indent
// Returns "none" (not in a list), "stuck" (in a list, nothing above to go under) or "done".
function prodiListsIndentTr(tr, dry) {
  const r = prodiListsRange(tr.selection);
  if (!r) return "none";
  const { list, pos: listPos, depth, a, b } = r;
  const $from = tr.selection.$from;
  const holder = $from.node(depth - 1), at = $from.index(depth - 1);
  const itemPos = (i) => { let p = listPos + 1; for (let k = 0; k < i; k += 1) p += list.child(k).nodeSize; return p; };
  let target = null, targetPos = 0;
  if (a > 0) { target = list.child(a - 1); targetPos = itemPos(a - 1); }
  else if (at > 0 && prodiListsIs(holder.child(at - 1))) { target = holder.child(at - 1).lastChild; targetPos = listPos - 1 - target.nodeSize; }
  if (!target) return "stuck";
  if (dry) return "done";
  const mark = prodiListsMark(tr.selection);
  const items = prodiListsKids(list, a, b + 1);
  const steps = tr.steps.length;
  const last = target.lastChild;
  if (last && last.type === list.type) tr.insert(targetPos + target.nodeSize - 2, X.fromArray(items));
  else tr.insert(targetPos + target.nodeSize - 1, prodiListsMake(list, list.type, items, 1));
  const map = tr.mapping.slice(steps);
  if (a === 0 && b === list.childCount - 1) tr.delete(map.map(listPos), map.map(listPos + list.nodeSize));
  else tr.delete(map.map(itemPos(a)), map.map(itemPos(b + 1)));
  prodiListsRestore(tr, mark);
  return "done";
}

// ---------------------------------------------------------------------------------------------- outdent and unwrap
// Items a..b of the list at `pos` become plain blocks where the list was; the list is split around them.
function prodiListsUnwrapTr(tr, pos, a, b) {
  const list = tr.doc.nodeAt(pos);
  const out = [];
  if (a > 0) out.push(prodiListsMake(list, list.type, prodiListsKids(list, 0, a), list.attrs.start));
  for (let i = a; i <= b; i += 1) out.push(...prodiListsKids(list.child(i), 0, list.child(i).childCount));
  if (b < list.childCount - 1) out.push(prodiListsMake(list, list.type, prodiListsKids(list, b + 1, list.childCount), (list.attrs.start || 1) + b + 1));
  tr.replaceWith(pos, pos + list.nodeSize, out);
}
// adopt: the lifted items take the kind of the outer list (Enter on an empty nested item continues the outer list).
function prodiListsOutdentTr(tr, adopt, dry) {
  const r = prodiListsRange(tr.selection);
  if (!r) return "none";
  if (dry) return "done";
  const mark = prodiListsMark(tr.selection);
  const { list: sub, depth, a, b } = r;
  const $from = tr.selection.$from;
  const holder = depth >= 3 ? $from.node(depth - 1) : null;
  if (!holder || !prodiListsIsItem(holder) || !prodiListsIs($from.node(depth - 2))) {
    prodiListsUnwrapTr(tr, r.pos, a, b);
    prodiListsRestore(tr, mark);
    return "done";
  }
  const outer = $from.node(depth - 2), outerPos = $from.before(depth - 2);
  const inHolder = $from.index(depth - 1), inOuter = $from.index(depth - 2);
  // the holder keeps what came before the lifted items
  const keep = prodiListsKids(holder, 0, inHolder);
  if (a > 0) keep.push(prodiListsMake(sub, sub.type, prodiListsKids(sub, 0, a), sub.attrs.start));
  const holderNew = holder.type.create(holder.attrs, X.fromArray(keep), holder.marks);
  // the last lifted item takes the items that followed it and whatever followed the sublist in the holder, so nothing moves on screen
  const lifted = prodiListsKids(sub, a, b + 1);
  const rest = prodiListsKids(sub, b + 1, sub.childCount), tail = prodiListsKids(holder, inHolder + 1, holder.childCount);
  if (rest.length || tail.length) {
    const lastItem = lifted[lifted.length - 1];
    const content = prodiListsKids(lastItem, 0, lastItem.childCount);
    if (rest.length) {
      const end = content[content.length - 1];
      if (content.length > 1 && end.type === sub.type) content[content.length - 1] = end.type.create(end.attrs, end.content.append(X.fromArray(rest)));
      else content.push(prodiListsMake(sub, sub.type, rest, 1));
    }
    content.push(...tail);
    lifted[lifted.length - 1] = lastItem.type.create(lastItem.attrs, X.fromArray(content), lastItem.marks);
  }
  const before = prodiListsKids(outer, 0, inOuter), after = prodiListsKids(outer, inOuter + 1, outer.childCount);
  const outerItem = tr.doc.type.schema.nodes[prodiListsKinds[outer.type.name]];
  let out;
  if (outer.type === sub.type || adopt) {
    const moved = lifted.map((item) => prodiListsRetype(item, outerItem));
    out = [outer.type.create(outer.attrs, X.fromArray(before.concat([holderNew], moved, after)), outer.marks)];
  } else {
    // another kind: the outer list is split around the lifted items, which keep their own kind
    out = [outer.type.create(outer.attrs, X.fromArray(before.concat([holderNew])), outer.marks), prodiListsMake(sub, sub.type, lifted, 1)];
    if (after.length) out.push(prodiListsMake(outer, outer.type, after, (outer.attrs.start || 1) + inOuter + 1));
  }
  tr.replaceWith(outerPos, outerPos + outer.nodeSize, out);
  prodiListsRestore(tr, mark);
  return "done";
}

// ---------------------------------------------------------------------------------------------- kind of the selected items
// Every textblock in the selection names its line: the list item it belongs to, or itself when it is in no list item. Items are
// grouped by their list, plain lines by their parent and order. Groups are changed from the end of the document backwards, so the
// positions of the ones still to do stay true.
function prodiListsSetTr(tr, name, dry) {
  const schema = tr.doc.type.schema, T = schema.nodes[name], itemT = schema.nodes[prodiListsKinds[name]], para = schema.nodes.paragraph;
  if (!T || !itemT) return !1;
  const { from, to } = tr.selection;
  const groups = new Map();
  let same = !0, any = !1;
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return !0;
    const $p = tr.doc.resolve(pos + 1), d = $p.depth;
    const itemD = prodiListsItemDepth($p, d - 1);
    if (itemD === d - 1) {
      const lpos = $p.before(d - 2), i = $p.index(d - 2);
      const g = groups.get(lpos) || { kind: "list", pos: lpos, a: i, b: i };
      g.a = Math.min(g.a, i); g.b = Math.max(g.b, i);
      groups.set(lpos, g);
      if ($p.node(d - 2).type !== T) same = !1;
    } else {
      const key = "p" + $p.start(d - 1);
      const g = groups.get(key) || { kind: "lines", pos, lines: [] };
      g.lines.push({ pos, index: $p.index(d - 1) });
      groups.set(key, g);
      same = !1;
    }
    any = !0;
    return !1;
  });
  if (!any) return !1;
  if (dry) return !0;
  const mark = prodiListsMark(tr.selection);
  const todo = [...groups.values()].sort((x1, x2) => x2.pos - x1.pos);
  for (const g of todo) {
    if (g.kind === "list") {
      if (same) prodiListsUnwrapTr(tr, g.pos, g.a, g.b);
      else prodiListsRetypeTr(tr, g.pos, g.a, g.b, T, itemT);
    } else {
      // consecutive plain lines in the same parent become one list
      const runs = [];
      for (const line of g.lines) {
        const run = runs[runs.length - 1];
        if (run && run[run.length - 1].index === line.index - 1) run.push(line); else runs.push([line]);
      }
      for (const run of runs.reverse()) prodiListsWrapTr(tr, run, T, itemT, para, mark);
    }
  }
  prodiListsRestore(tr, mark);
  return !0;
}
// Items a..b of the list at `pos` become `T` items; the list is split around them and they join a neighbouring list of kind T.
function prodiListsRetypeTr(tr, pos, a, b, T, itemT) {
  const list = tr.doc.nodeAt(pos);
  if (list.type === T) return;
  const items = prodiListsKids(list, a, b + 1).map((item) => prodiListsRetype(item, itemT));
  const before = a > 0 ? prodiListsMake(list, list.type, prodiListsKids(list, 0, a), list.attrs.start) : null;
  const after = b < list.childCount - 1 ? prodiListsMake(list, list.type, prodiListsKids(list, b + 1, list.childCount), (list.attrs.start || 1) + b + 1) : null;
  prodiListsPlace(tr, pos, pos + list.nodeSize, before, items, after, T, list);
}
function prodiListsWrapTr(tr, run, T, itemT, para, mark) {
  const first = tr.doc.resolve(run[0].pos), parent = first.parent;
  const last = run[run.length - 1];
  const items = run.map((line) => {
    const node = tr.doc.nodeAt(line.pos);
    let block = node;
    if (node.type !== para) {
      const attrs = {};
      for (const key of Object.keys(para.attrs)) if (key in node.attrs) attrs[key] = node.attrs[key];
      block = para.create(attrs, node.content, node.marks);
      mark.swap.set(node, block);
    }
    return itemT.create(null, block);
  });
  const end = last.pos + tr.doc.nodeAt(last.pos).nodeSize;
  if (!parent.canReplace(run[0].index, last.index + 1, X.from(T.create(null, X.fromArray(items))))) return;
  prodiListsPlace(tr, run[0].pos, end, null, items, null, T, null);
}
// Replaces from..to with [before][T list of items][after], joining the new list with a list of kind T right before or after it.
function prodiListsPlace(tr, from, to, before, items, after, T, like) {
  const $from = tr.doc.resolve(from), $to = tr.doc.resolve(to);
  let start = from, end = to, head = [], tail = [], lead = null;
  const prev = !before ? $from.nodeBefore : null, next = !after ? $to.nodeAfter : null;
  if (prev && prev.type === T) { start = from - prev.nodeSize; head = prodiListsKids(prev, 0, prev.childCount); lead = prev; }
  if (next && next.type === T) { end = to + next.nodeSize; tail = prodiListsKids(next, 0, next.childCount); }
  const out = [];
  if (before) out.push(before);
  const keep = lead || (next && next.type === T ? next : null) || (like && like.type === T ? like : null);
  out.push(prodiListsMake(keep || like, T, head.concat(items, tail), keep ? keep.attrs.start : 1));
  if (after) out.push(after);
  tr.replaceWith(start, end, out);
}

// The list kind at the caret (the innermost list), for the toolbar's active buttons.
function prodiListsInner(editor) {
  try {
    const $from = editor.state.selection.$from;
    const d = prodiListsItemDepth($from);
    return d > 1 ? $from.node(d - 1).type.name : "";
  } catch { return ""; }
}

// ---------------------------------------------------------------------------------------------- typed markers inside items
// "- ", "* ", "+ ", "1. ", "[] ", "[ ] " and "[x] " typed at the start of a list item of another kind change that item. In plain
// lines TipTap's own input rules still do the work (they cannot wrap a line that is already the first line of an item).
function prodiListsTyped(view, from, to, text) {
  if (text !== " ") return !1;
  const state = view.state, sel = state.selection;
  if (!sel.empty || from !== to) return !1;
  const $from = sel.$from;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return !1;
  const d = prodiListsItemDepth($from);
  if (d < 0 || $from.depth !== d + 1 || $from.index(d) !== 0) return !1;
  const before = $from.parent.textBetween(0, $from.parentOffset, void 0, "￼");
  let name = null, checked = !1;
  if (/^\s*[-+*]$/.test(before)) name = "bulletList";
  else if (/^\s*\d+[.)]$/.test(before)) name = "orderedList";
  else { const m = /^\s*\[([ xX]?)\]$/.exec(before); if (m) { name = "taskList"; checked = m[1].toLowerCase() === "x"; } }
  if (!name || $from.node(d - 1).type.name === name) return !1;
  const tr = state.tr.delete($from.start(), $from.pos);
  prodiListsSetTr(tr, name, !1);
  if (checked) {
    const $at = tr.selection.$from, id = prodiListsItemDepth($at);
    if (id > 1) tr.setNodeMarkup($at.before(id), null, { ...$at.node(id).attrs, checked: !0 });
  }
  view.dispatch(prodiListsStep(tr, !0, !0) && tr.scrollIntoView());
  return !0;
}

// Typing "[] " or "- [ ] " style triggers is handled by prodiListsTyped; the plugin only carries that handler.
function prodiListsPlugin() {
  return new Xe({ key: new rt("prodiLists"), props: { handleTextInput: prodiListsTyped } });
}

// Every list change is its own Undo step, never merged with the typing just before it ("closeHistory$" is the key of
// prosemirror-history's closeHistory flag).
function prodiListsStep(tr, ok, dispatch) {
  if (ok && dispatch) tr.setMeta("closeHistory$", !0);
  return ok;
}

// ---------------------------------------------------------------------------------------------- the extension
// Priority 900: after the slash menu (1000, which takes Tab and Enter only while it is open), before the list extensions (100).
let prodiListsExt = null;
function prodiListsExtension() {
  if (!prodiListsExt) {
    prodiListsExt = Ge.create({
      name: "prodiLists",
      priority: 900,
      addCommands() {
        return {
          prodiListSet: (name) => ({ tr, dispatch }) => prodiListsStep(tr, prodiListsSetTr(tr, name, !dispatch), dispatch),
          prodiListIndent: () => ({ tr, dispatch }) => prodiListsStep(tr, prodiListsIndentTr(tr, !dispatch) === "done", dispatch),
          prodiListOutdent: (adopt) => ({ tr, dispatch }) => prodiListsStep(tr, prodiListsOutdentTr(tr, !!adopt, !dispatch) === "done", dispatch),
        };
      },
      addKeyboardShortcuts() {
        const editor = this.editor;
        const indent = () => {
          const state = editor.state;
          const how = prodiListsIndentTr(state.tr, !0);
          if (how === "none") return !1;
          if (how === "done") return editor.commands.prodiListIndent();
          // nothing to go under: Tab stays in the editor and does nothing, except in a table, where it moves to the next cell
          return !editor.isActive("table");
        };
        const outdent = () => (prodiListsRange(editor.state.selection) ? editor.commands.prodiListOutdent(!1) : !1);
        const atItemStart = () => {
          const sel = editor.state.selection;
          if (!sel.empty) return -1;
          const $from = sel.$from, d = prodiListsItemDepth($from);
          if (d < 0 || $from.depth !== d + 1 || $from.index(d) !== 0 || $from.parentOffset !== 0 || !$from.parent.isTextblock) return -1;
          return d;
        };
        return {
          Tab: indent,
          "Mod-]": indent,
          "Shift-Tab": outdent,
          "Mod-[": outdent,
          Enter: () => {
            const d = atItemStart();
            if (d < 0 || editor.state.selection.$from.parent.content.size || editor.state.selection.$from.node(d).childCount !== 1) return !1;
            return editor.commands.prodiListOutdent(!0);
          },
          Backspace: () => {
            if (atItemStart() < 0) return !1;
            if (editor.commands.undoInputRule()) return !0;
            return editor.commands.prodiListOutdent(!1);
          },
          "Mod-Shift-8": () => editor.commands.prodiListSet("bulletList"),
          "Mod-Shift-7": () => editor.commands.prodiListSet("orderedList"),
          "Mod-Shift-9": () => editor.commands.prodiListSet("taskList"),
        };
      },
      addProseMirrorPlugins() { return [prodiListsPlugin()]; },
    });
  }
  return prodiListsExt;
}

// A list in the Home table: what is open (in the app's own order), then a Done group, folded, newest first.
function prodiListGroups(documentState, view, route) {
  const open = ((view.sections || [])[0] || { tasks: [] }).tasks.filter((t) => !t.done);
  const done = documentState.tasks.filter((t) => t.listId === route.listId && t.done).sort((a, b) => String(b.doneAt || "").localeCompare(String(a.doneAt || "")));
  const groups = [{ id: "open", title: "", tasks: open }];
  if (done.length) groups.push({ id: "done", title: x("Done"), tasks: done });
  return groups;
}
