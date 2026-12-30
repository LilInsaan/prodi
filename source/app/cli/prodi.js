#!/usr/bin/env node
// prodi: Prodi from the command line, and an MCP bridge for apps that start a local command.
// It talks to the Prodi app's connector (Settings, Connections) on this Mac, so Prodi must be open with the
// connector on. The access token and port are kept in ~/.prodi/cli/config.json, written by Settings, Connections,
// Set up the command line. Nothing leaves this computer.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const configPath = path.join(os.homedir(), ".prodi", "cli", "config.json");
function config() {
  try { const c = JSON.parse(fs.readFileSync(configPath, "utf8")); if (c.token) return { port: c.port || 47320, token: c.token }; } catch {}
  fail("Prodi's command line is not set up. In Prodi, open Settings, Connections, turn the connector on, then press Set up under Command line and MCP.");
}
function fail(message, code) { process.stderr.write("prodi: " + message + "\n"); process.exit(code || 1); }

let nextId = 1;
function rpc(method, params) {
  const { port, token } = config();
  const body = JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params: params || {} });
  return post(port, token, body).then((reply) => {
    if (reply.error) throw new Error(reply.error.message || "Prodi refused the request");
    return reply.result;
  });
}
function post(port, token, body) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: "127.0.0.1", port, path: "/mcp", method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer " + token, "content-length": Buffer.byteLength(body) } }, (response) => {
      let data = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { data += chunk; });
      response.on("end", () => {
        if (response.statusCode === 401) return reject(new Error("The access token was not accepted. Set up the command line again in Settings, Connections."));
        if (!data.trim()) return resolve({});
        try { resolve(JSON.parse(data)); } catch { reject(new Error("Prodi answered with something unexpected (" + response.statusCode + ").")); }
      });
    });
    request.on("error", (error) => reject(new Error(error.code === "ECONNREFUSED" ? "Prodi is not reachable. Open Prodi and turn the connector on in Settings, Connections." : error.message)));
    request.end(body);
  });
}
async function call(tool, args) {
  const result = await rpc("tools/call", { name: tool, arguments: args || {} });
  const text = (result.content || []).map((c) => c.text || "").join("\n");
  if (result.isError) throw new Error(text || "The action failed");
  try { return JSON.parse(text); } catch { return text; }
}

// Arguments: positional words, then --name value pairs; repeated --tag collects into a list.
function parse(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2).replace(/-/g, "_");
      const next = argv[i + 1];
      const value = next === undefined || next.startsWith("--") ? true : (i++, next);
      if (key === "tag") (out.tag = out.tag || []).push(value); else out[key] = value;
    } else out._.push(a);
  }
  return out;
}
const asJson = process.argv.includes("--json");
function print(value, render) {
  if (asJson || typeof render !== "function") { process.stdout.write((typeof value === "string" ? value : JSON.stringify(value, null, 2)) + "\n"); return; }
  process.stdout.write(render(value) + "\n");
}
const line = (t) => (t.done ? "[x] " : "[ ] ") + (t.time ? t.time + "  " : "") + t.title + (t.list ? "  (" + t.list + ")" : "") + (t.due_date ? "  due " + t.due_date : "") + "  #" + String(t.id).slice(0, 8);
const listOf = (value) => (Array.isArray(value) ? value : value && Array.isArray(value.tasks) ? value.tasks : []);

const help = `prodi, Prodi from the command line

  prodi today                         today's tasks, what is overdue, and focus
  prodi agenda [YYYY-MM-DD]            the day as a schedule
  prodi tasks [--view today|upcoming|all|done] [--list NAME] [--query WORDS]
  prodi show ID                        one task with notes and steps
  prodi add "TITLE" [--due DATE] [--start DATE] [--time HH:MM] [--list NAME] [--priority high|medium|low] [--tag T]
  prodi done ID  |  prodi undone ID
  prodi status ID todo|progress|postponed|done
  prodi comment ID "TEXT"
  prodi lists
  prodi focus [--task ID] [--minutes N]  |  prodi pause
  prodi note "TEXT"                    add to the Scratchbook
  prodi pages  |  prodi page NAME       Scratchbook pages
  prodi stats [Week|Month|Year]
  prodi tools                          every action Prodi offers
  prodi call ACTION '{"json": "arguments"}'
  prodi mcp                            run as an MCP server over standard input and output

  Dates take YYYY-MM-DD, today, tomorrow or a weekday. Add --json to any command for raw output.
  IDs can be the first 8 characters shown after #.`;

async function resolveId(prefix) {
  if (!prefix) fail("Give a task id.");
  if (String(prefix).length > 12) return prefix;
  const all = listOf(await call("list_tasks", { view: "all", limit: 2000 })).concat(listOf(await call("list_tasks", { view: "done", limit: 2000 })));
  const found = all.filter((t) => String(t.id).startsWith(prefix));
  if (found.length === 1) return found[0].id;
  fail(found.length ? "More than one task starts with " + prefix + "." : "No task starts with " + prefix + ".");
}

// MCP over stdio: each line on standard input is a JSON-RPC message, passed to the app's connector unchanged.
function mcp() {
  const { port, token } = config();
  let buffer = "";
  let queue = Promise.resolve();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const raw = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!raw) continue;
      queue = queue.then(async () => {
        let message;
        try { message = JSON.parse(raw); } catch { return; }
        try {
          const reply = await post(port, token, raw);
          if (message.id !== undefined && reply && (reply.result !== undefined || reply.error !== undefined)) process.stdout.write(JSON.stringify(reply) + "\n");
        } catch (error) {
          if (message.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: error.message } }) + "\n");
        }
      });
    }
  });
  process.stdin.on("end", () => queue.then(() => process.exit(0)));
}

async function main() {
  const args = parse(process.argv.slice(2).filter((a) => a !== "--json"));
  const [command, ...rest] = args._;
  switch (command) {
    case undefined: case "help": case "-h": return print(help);
    case "mcp": return mcp();
    case "today": return print(await call("get_today"), (v) => {
      const out = ["Today, " + v.date];
      const open = v.open_tasks_today || [];
      out.push(open.length ? open.map((t) => "  " + line({ ...t, title: t.title })).join("\n") : "  Nothing open for today.");
      const due = (v.due_today_or_overdue || []).filter((t) => !open.some((o) => o.id === t.id));
      if (due.length) out.push("Due or overdue:", due.map((t) => "  " + line(t)).join("\n"));
      out.push("Focus: " + (v.focus_sessions_done || 0) + " of " + (v.daily_goal || 0) + " sessions" + (v.streak_days ? ", streak " + v.streak_days + " days" : ""));
      return out.join("\n");
    });
    case "agenda": return print(await call("get_agenda", rest[0] ? { date: rest[0] } : {}), (v) => [v.date, ...v.timed.map((t) => (t.done ? "[x] " : "[ ] ") + t.time + "  " + t.title + "  #" + t.id.slice(0, 8)), ...(v.anytime.length ? ["anytime:", ...v.anytime.map((t) => "    " + t.title + "  #" + t.id.slice(0, 8))] : []), v.focus.length ? "focus: " + v.focus.reduce((a, s) => a + s.minutes, 0) + " min in " + v.focus.length + " sessions" : ""].filter(Boolean).join("\n"));
    case "tasks": return print(await call("list_tasks", { view: args.view || "today", list: args.list, query: args.query, limit: Number(args.limit) || 200 }), (v) => listOf(v).map(line).join("\n") || "Nothing here.");
    case "show": return print(await call("get_task", { id: await resolveId(rest[0]) }));
    case "add": {
      if (!rest.length) fail("Give the task a title.");
      const t = { title: rest.join(" ") };
      if (args.due) t.due_date = args.due; if (args.start) t.start_date = args.start; if (args.time) t.time = args.time; if (args.list) t.list = args.list; if (args.priority) t.priority = args.priority; if (args.tag) t.tags = args.tag; if (args.notes) t.notes = args.notes;
      return print(await call("create_task", t), (v) => "Added: " + t.title + (v && v.created && v.created.id ? "  #" + String(v.created.id).slice(0, 8) : ""));
    }
    case "done": case "undone": return print(await call("complete_task", { id: await resolveId(rest[0]), done: command === "done" }), () => command === "done" ? "Done." : "Opened again.");
    case "status": return print(await call("set_status", { id: await resolveId(rest[0]), status: rest[1] }), () => "Status set to " + rest[1] + ".");
    case "comment": return print(await call("add_comment", { task_id: await resolveId(rest[0]), text: rest.slice(1).join(" ") }), () => "Comment added.");
    case "lists": return print(await call("list_lists"), (v) => (Array.isArray(v) ? v : v.lists || []).map((l) => l.name.padEnd(24) + (l.open_tasks !== undefined ? l.open_tasks + " open" : "")).join("\n"));
    case "focus": return print(await call("start_focus", { task_id: args.task ? await resolveId(args.task) : undefined, minutes: args.minutes ? Number(args.minutes) : undefined }), () => "Focus started.");
    case "pause": return print(await call("pause_focus"), () => "Paused.");
    case "note": return print(await call("add_to_scratchbook", { text: rest.join(" ") }), () => "Added to the Scratchbook.");
    case "pages": return print(await call("list_scratch_pages"), (v) => v.map((pg) => pg.name + (pg.group ? "  [" + pg.group + "]" : "") + "  " + pg.words + " words").join("\n"));
    case "page": return print(await call("read_scratch_page", { page: rest.join(" ") }), (v) => v.text);
    case "stats": return print(await call("get_stats", { range: rest[0] || "Week" }));
    case "tools": { const r = await rpc("tools/list"); return print(r, (v) => v.tools.map((t) => t.name.padEnd(22) + t.description.split(". ")[0]).join("\n")); }
    case "call": return print(await call(rest[0], rest[1] ? JSON.parse(rest[1]) : {}));
    default: fail("Unknown command " + command + ". Try prodi help.");
  }
}
main().catch((error) => fail(error.message));
