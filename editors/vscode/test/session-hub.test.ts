// The sessions' host (src/sessions/hub.ts) against a stand-in for the vscode module and session files in a scratch
// home: which sessions get a page by themselves, where it opens, what a reload brings back.
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { execFileSync } from "node:child_process";
import * as os from "node:os";
import * as path from "node:path";
import { after, test } from "node:test";

const stub = `
export const panels = [];
export class EventEmitter { constructor() { this.ls = []; this.event = (l) => { this.ls.push(l); return { dispose() {} }; }; }
  fire(v) { for (const l of this.ls) l(v); } dispose() {} }
class Webview { constructor() { this.html = ""; this.cspSource = "vscode-webview:"; this.sent = []; }
  asWebviewUri(u) { return u; } postMessage(m) { this.sent.push(m); return Promise.resolve(true); }
  onDidReceiveMessage(h) { this.h = h; return { dispose() {} }; } }
export class Panel { constructor(type, title, show) { this.type = type; this.title = title; this.show = show; this.viewColumn = show.viewColumn < 0 ? (show.viewColumn === -2 ? 2 : 1) : show.viewColumn;
    this.visible = true; this.webview = new Webview(); this.handlers = []; }
  onDidDispose(h) { this.handlers.push(h); return { dispose() {} }; } onDidChangeViewState() { return { dispose() {} }; }
  reveal() { this.revealed = true; } dispose() { for (const h of this.handlers) h(); } }
export class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
export const tabs = { front: undefined, active: 1, all: [] };
export const window = { createWebviewPanel(type, title, show) { const p = new Panel(type, title, show); panels.push(p); return p; },
  showTextDocument: async (u) => { did.push(["open", u]); }, showInformationMessage() { return Promise.resolve(undefined); }, showErrorMessage() { return Promise.resolve(undefined); }, terminals: [],
  createTerminal(o) { const t = { ...o, typed: [], show() {}, sendText(s) { t.typed.push(s); } }; window.terminals.push(t); return t; },
  tabGroups: { get activeTabGroup() { return { activeTab: tabs.front, viewColumn: tabs.active }; }, get all() { return [{ tabs: tabs.all }]; } } };
const uri = (o) => ({ ...o, with: (c) => uri({ ...o, ...c }) });
export const Uri = { joinPath(...p) { return { fsPath: p.join("/") }; }, file: (f) => uri({ scheme: "file", fsPath: f, query: "" }) };
export const did = [];
export const commands = { executeCommand: async (...a) => { did.push(a); } };
export class ThemeIcon {}
export const env = { appName: "Visual Studio Code" };
export const ViewColumn = { Active: -1, Beside: -2 };
export const workspace = { workspaceFolders: [], settings: {}, getConfiguration() { return { get: (k, d) => (k in workspace.settings ? workspace.settings[k] : d) }; } };
`;
register(`data:text/javascript,${encodeURIComponent(`const STUB = ${JSON.stringify(`data:text/javascript,${encodeURIComponent(stub)}`)};
export async function resolve(spec, ctx, next) { return spec === "vscode" ? { url: STUB, shortCircuit: true } : next(spec, ctx); }`)}`);

type Panel = { title: string; show: { viewColumn: number; preserveFocus: boolean }; viewColumn: number; webview: { sent: { type: string; state?: { sessions: { id: string }[] } }[] }; dispose(): void };
const vscode = await import("vscode") as unknown as {
  panels: Panel[]; Panel: new (type: string, title: string, show: object) => Panel; TabInputWebview: new (viewType: string) => object;
  tabs: { front: unknown; active: number; all: { input: unknown }[] }; workspace: { workspaceFolders: unknown[]; settings: Record<string, unknown> } };
const { Hub, PAGE } = await import("../src/sessions/hub.ts");
const { encoded } = await import("../src/sessions/find.ts");
const { forkLines } = await import("../src/sessions/fork.ts");

const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), "graphene-hub-"))), folder = path.join(home, "work", "app");
process.env.CLAUDE_CONFIG_DIR = path.join(home, "claude");
process.env.CODEX_HOME = path.join(home, "codex");
const dir = path.join(home, "claude", "projects", encoded(folder));
mkdirSync(dir, { recursive: true });
mkdirSync(folder, { recursive: true });
vscode.workspace.workspaceFolders = [{ uri: { fsPath: folder } }];
const line = (text: string) => `${JSON.stringify({ type: "user", cwd: folder, sessionId: "s", timestamp: new Date().toISOString(), message: { content: text } })}\n`;
const file = (name: string) => path.join(dir, `${name}.jsonl`);
const memory = new Map<string, unknown>();
const context = { extensionUri: "ext", subscriptions: [], workspaceState: { get: (k: string, d: unknown) => memory.get(k) ?? d, update: async (k: string, v: unknown) => { memory.set(k, v); } } } as never;
const settle = () => new Promise((r) => setTimeout(r, 30));
// one host at a time, as a window has: each test lets its own go, with its pages
let live: InstanceType<typeof Hub> | null = null;
const hub = () => { live?.dispose(); for (const p of [...vscode.panels]) close(p); live = new Hub(context); return live; };
const close = (p: Panel) => { vscode.panels.splice(vscode.panels.indexOf(p), 1); p.dispose(); };
after(() => { live?.dispose(); rmSync(home, { recursive: true }); });

test("a session that begins or writes gets a page once, beside the file in front, without the keyboard; never the ones that were there", async () => {
  writeFileSync(file("old"), line("an old session"));
  const h = hub();
  h.start();
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 0, "no page for a session that was there before the window");
  vscode.tabs.front = { input: { uri: "notes.md" } }; // a file is in front, and typed in
  writeFileSync(file("new"), line("a new session"));
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 1);
  assert.deepEqual(vscode.panels[0]!.show, { viewColumn: -2, preserveFocus: true }); // beside it, and the keyboard stays
  appendFileSync(file("new"), line("more"));
  appendFileSync(file("old"), line("the old one writes too"));
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 2, "an old session that writes gets its page now");
  assert.equal(vscode.panels[1]!.show.viewColumn, 2, "in the group the first page stands in: pages gather there");
  // closed by the person, a session is not chased by its next line
  close(vscode.panels[0]!);
  appendFileSync(file("new"), line("and more"));
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 1);
  // the setting turns it off
  vscode.workspace.settings["graph.openOnStart"] = false;
  writeFileSync(file("third"), line("a third session"));
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 1);
  delete vscode.workspace.settings["graph.openOnStart"];
  for (const p of [...vscode.panels]) close(p);
});

test("a page asked for with a file in its own group is not where the next one opens over that file", async () => {
  const h = hub();
  h.start();
  await h.scan(); await settle();
  vscode.tabs.front = { input: { uri: "notes.md" } };
  vscode.tabs.active = 1;
  await h.show(file("old")); // asked for (Home, the palette): in the active group, the file's own
  assert.equal(vscode.panels[0]!.viewColumn, 1);
  writeFileSync(file("fourth"), line("a fourth session"));
  await h.scan(); await settle();
  assert.deepEqual(vscode.panels[1]!.show, { viewColumn: -2, preserveFocus: true }, "beside the file, not over it in the group the first page shares with it");
  assert.equal(await h.show(file("gone")), undefined, "a session the folder does not have opens no page");
  for (const p of [...vscode.panels]) close(p);
});

test("leaving strict mode is a first look again: no burst of pages for what was written meanwhile", async () => {
  const h = hub();
  h.start();
  await h.scan(); await settle();
  h.stop(); // the folder gained a plan
  for (const n of ["a", "b", "c"]) writeFileSync(file(`meanwhile-${n}`), line("written in strict mode"));
  h.start(); // and lost it
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 0);
});

test("a reload: a page behind another keeps its session until it is shown, and that session gets no second page", async () => {
  const before = hub();
  before.start();
  await before.scan(); await settle();
  await before.show(file("old"));
  await before.show(file("new"));
  assert.equal(vscode.panels.length, 2);
  assert.deepEqual(new Set(memory.get("graphene.sessions.paged") as string[]), new Set([file("old"), file("new")])); // the workspace remembers which sessions a page draws
  // the window reloads: both tabs are there, and the editor brings back only the one in front
  vscode.panels.length = 0; // gone with the window, not closed by the person
  vscode.tabs.all = [{ input: new vscode.TabInputWebview(`mainThreadWebview-${PAGE}`) }, { input: new vscode.TabInputWebview(`mainThreadWebview-${PAGE}`) }];
  const h = hub();
  h.start();
  const front = new vscode.Panel(PAGE, "", { viewColumn: 2 });
  await h.deserializeWebviewPanel(front as never, { page: [file("old")] });
  assert.equal(h.pages.length, 1);
  appendFileSync(file("new"), line("the session of the page behind writes"));
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 0, "no second page for a session whose page is a tab not shown yet");
  // its tab is shown: it comes back with its session, and still there is one page for it
  const behind = new vscode.Panel(PAGE, "", { viewColumn: 2 });
  await h.deserializeWebviewPanel(behind as never, { page: [file("new"), file("old"), 7, "/no/such.jsonl"] });
  // each page comes back with the sessions it drew (one may be on two pages: Add to page…); what is not a session of the folder's is left out
  assert.deepEqual(h.pages.map((p) => p.follows.map((f) => path.basename(f.found.file))), [["old.jsonl"], ["new.jsonl", "old.jsonl"]]);
  assert.equal(vscode.panels.length, 0, "and no page was opened beside the ones that came back");
  vscode.tabs.all = [];
});

test("in a folder with a plan a page a reload brought back is still read, and no session gets a page by itself", async () => {
  const h = hub(); // never started: strict mode
  const panel = new vscode.Panel(PAGE, "", { viewColumn: 1 });
  await h.deserializeWebviewPanel(panel as never, { page: [file("old")] });
  const page = h.pages[0]!;
  await page.refresh(new Map(), true);
  const sent = () => panel.webview.sent.filter((m) => m.type === "state").length;
  assert.equal(sent(), 1);
  appendFileSync(file("old"), line("it goes on"));
  await new Promise((r) => setTimeout(r, 1300)); // its files are read every second while the page is there
  assert.ok(sent() >= 2, "the page was drawn again from what its session wrote");
  writeFileSync(file("in-strict"), line("a session begins in strict mode"));
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 0);
  panel.dispose();
});

test("the status bar's count of sessions at work goes by what their files say: a turn that ended is over, whatever is still running", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true }); // the sessions the tests above left asked and unanswered
  const h = hub();
  h.start();
  await h.scan(); await settle();
  assert.equal(await h.working(), 0);
  const said = (id: string, more: Record<string, unknown>) => `${JSON.stringify({ cwd: folder, sessionId: id, timestamp: new Date().toISOString(), ...more })}\n`;
  // one session asked and at work, one whose turn ended a moment ago: both written just now
  writeFileSync(file("at-work"), said("at-work", { type: "user", message: { content: "fix it" } }));
  writeFileSync(file("ended"), said("ended", { type: "user", message: { content: "say hello" } })
    + said("ended", { type: "assistant", message: { stop_reason: "end_turn", content: [{ type: "text", text: "hello" }] } }));
  await h.scan(); await settle();
  assert.equal(await h.working(), 1);
  // with its page behind another, or closed, the count is the same: read at a glance
  for (const p of [...vscode.panels]) close(p);
  assert.equal(await h.working(), 1);
  h.stop();
});

test("Home's glance at a long session proves nothing from a question its start left open: the answer is in what was not read", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const h = hub();
  h.start();
  const said = (more: Record<string, unknown>) => `${JSON.stringify({ cwd: folder, sessionId: "long", timestamp: new Date().toISOString(), ...more })}\n`;
  const filler = said({ type: "assistant", message: { content: [{ type: "text", text: "x".repeat(2000) }] } });
  writeFileSync(file("long"),
    said({ type: "user", message: { content: "plan it, then do it" } })
    + said({ type: "assistant", message: { stop_reason: "tool_use", content: [{ type: "tool_use", id: "q1", name: "ExitPlanMode", input: { plan: "1. do it" } }] } })
    + filler.repeat(120) // 240 KB of work past the file's first 64 KB: the plan's approval is in here, unread at a glance
    + said({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "q1", content: "approved" }] } })
    + filler.repeat(200)); // and 400 KB more, of which the glance reads the last 256
  await h.scan(); await settle();
  for (const p of [...vscode.panels]) close(p); // no page follows it: Home reads it at a glance
  const [row] = await h.list();
  assert.equal(row!.status, "working");
  h.stop();
});

test("Home's glance at a session hears it by its file's last write too: a request typed long ago, its file written now, is working", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const h = hub();
  h.start();
  // as Cursor's are: the request is the only line with a time
  writeFileSync(file("quiet"), `${JSON.stringify({ type: "user", cwd: folder, sessionId: "quiet", timestamp: new Date(Date.now() - 10 * 60_000).toISOString(), message: { content: "rename the counter" } })}\n`);
  await h.scan(); await settle();
  for (const p of [...vscode.panels]) close(p); // no page follows it: Home reads it at a glance
  const [row] = await h.list();
  assert.equal(row!.status, "working");
  h.stop();
});

test("Talk to this agent opens its conversation in a terminal and no page for the copy it is taken up from", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const fixture = (name: string, to: string) => writeFileSync(to, readFileSync(new URL(`./fixtures/sessions/${name}`, import.meta.url), "utf8").replaceAll('"/work/app"', JSON.stringify(folder)));
  fixture("subagents.jsonl", file("talk")); // a session with an agent whose note names its call, in this folder
  mkdirSync(path.join(dir, "talk", "subagents"), { recursive: true });
  fixture("subagents/subagents/agent-aaa111.meta.json", path.join(dir, "talk", "subagents", "agent-aaa111.meta.json"));
  fixture("agent-talk.jsonl", path.join(dir, "talk", "subagents", "agent-aaa111.jsonl")); // its conversation, with the uuids a fork keeps
  // and long: megabytes more of it, more than one write's worth
  appendFileSync(path.join(dir, "talk", "subagents", "agent-aaa111.jsonl"), Array.from({ length: 3000 }, (_, i) => JSON.stringify({ parentUuid: `f-${i}`, uuid: `f-${i + 1}`, isSidechain: true, agentId: "ddd444", type: "assistant", cwd: folder, message: { role: "assistant", content: [{ type: "text", text: "x".repeat(800) }] } })).join("\n") + "\n");
  const h = hub();
  h.start();
  await h.scan(); await settle();
  await h.show(file("talk"));
  const page = h.pages[0]!;
  await page.refresh(new Map(), true);
  const agent = page.drawn!.tasks.find((t) => t.title === "Review the parser")!;
  (vscode.panels[0]!.webview as unknown as { h: (m: unknown) => void }).h({ type: "act", act: "talk", id: agent.id });
  const terminals = (vscode as unknown as { window: { terminals: { typed: string[] }[] } }).window.terminals, before = terminals.length;
  for (let i = 0; i < 200 && terminals.length === before; i++) await settle(); // its terminal opens once the copy is written
  const forks = readdirSync(dir).filter((f) => f.endsWith(".jsonl") && f !== "talk.jsonl");
  assert.equal(forks.length, 1, "its conversation, copied into a new session");
  const id = forks[0]!.replace(/\.jsonl$/, ""), agentFile = path.join(dir, "talk", "subagents", "agent-aaa111.jsonl");
  assert.equal(readFileSync(path.join(dir, forks[0]!), "utf8"), `${forkLines(readFileSync(agentFile, "utf8").split("\n"), id).join("\n")}\n`, "read and written a line at a time, the same lines");
  assert.equal(statSync(path.join(dir, forks[0]!)).mode & 0o777, 0o600, "readable by its owner only, as Claude Code's own session files");
  const term = terminals.at(-1)!;
  assert.deepEqual(term.typed, [`command claude --resume ${id}`]); // as a run starts it: past a shell function called claude
  await h.scan(); await settle();
  assert.equal(vscode.panels.length, 1, "no page of its own for the copy: the person has it in the terminal");
  h.stop();
});

test("Home lists a session whose page has just opened by its request, not as one with no request yet: that page has read nothing", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const h = hub();
  h.start();
  await h.scan(); await settle();
  vscode.tabs.front = { input: { uri: "notes.md" } };
  writeFileSync(file("fresh"), line("count the words"));
  await h.scan(); // its page opens by itself, and its lines are read after
  assert.equal(vscode.panels.length, 1);
  const [row] = await h.list();
  assert.equal(row!.title, "count the words");
  h.stop();
});

test("Home and the status bar say what a page says of a session whose last request left an agent at work in the background: read in its agent's own file", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const was = process.env.HOME;
  process.env.HOME = home; // Cursor's sessions under <home>/.cursor/projects, as Cursor writes them
  try {
    const { cursorNames } = await import("../src/sessions/find.ts");
    const id = "c0ffee00-0000-4000-8000-000000000001", sub = "c0ffee00-0000-4000-8000-000000000002";
    const at = path.join(home, ".cursor", "projects", cursorNames(folder)[0]!, "agent-transcripts", id);
    mkdirSync(path.join(at, "subagents"), { recursive: true });
    const j = (o: object) => `${JSON.stringify(o)}\n`, ended = j({ type: "turn_ended", status: "success" });
    const ask = (words: string) => j({ role: "user", message: { content: [{ type: "text", text: `<user_query>\n${words}\n</user_query>` }] } });
    const prompt = "Write the edge-case tests and run them.";
    writeFileSync(path.join(at, "subagents", `${sub}.jsonl`), ask(prompt) + j({ role: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { path: "count.py" } }] } }));
    writeFileSync(path.join(at, `${id}.jsonl`), ask("have an agent write edge-case tests in the background")
      + j({ role: "assistant", message: { content: [{ type: "tool_use", name: "Subagent", input: { description: "Edge-case tests", subagent_type: "generalPurpose", run_in_background: true, prompt } }] } })
      + j({ role: "assistant", message: { content: [{ type: "text", text: "It is writing them in the background." }] } }) + ended);
    const h = hub();
    h.start();
    await h.scan(); await settle();
    for (const p of [...vscode.panels]) close(p); // no page follows it: Home reads it at a glance
    assert.deepEqual([(await h.list()).map((r) => r.status), await h.working()], [["working"], 1], "its agent works: a glance alone said idle");
    appendFileSync(path.join(at, "subagents", `${sub}.jsonl`), j({ role: "assistant", message: { content: [{ type: "text", text: "Four cases, all passed." }] } }) + ended);
    assert.deepEqual([(await h.list()).map((r) => r.status), await h.working()], [["idle"], 0], "its agent's file said turn_ended");
    h.stop();
  } finally { process.env.HOME = was; }
});

test("Home and the status bar hear a turn's end as its page does: a look at the folder that comes before the page's own read is not the last word", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const h = hub();
  h.start();
  await h.scan(); await settle();
  const said = (more: Record<string, unknown>) => `${JSON.stringify({ cwd: folder, sessionId: "turn", timestamp: new Date().toISOString(), ...more })}\n`;
  const end = said({ type: "assistant", message: { stop_reason: "end_turn", content: [{ type: "text", text: "hello" }] } });
  writeFileSync(file("turn"), said({ type: "user", message: { content: "say hello" } }));
  await h.scan(); await settle();
  const page = h.pages[0]!;
  await page.refresh(new Map());
  // what Home's row and the status bar show: each listens to the hub, and asks it again only then
  let row = "", working = -1;
  h.onDidChange(() => { void h.list().then(([s]) => { row = s!.status; }); void h.working().then((n) => { working = n; }); });
  appendFileSync(file("turn"), end);
  await h.scan(); await settle(); // the folder is looked at first: the page has not read the turn's end yet
  await page.refresh(new Map()); await settle(); // and now it has
  assert.equal(page.drawn!.sessions![0]!.status, "idle");
  assert.deepEqual([row, working], ["idle", 0]);
  h.stop();
});

test("Home's row of a session whose page is behind another tab is read from its file: a page not shown is not read", async () => {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true });
  const h = hub();
  h.start();
  await h.scan(); await settle();
  const said = (more: Record<string, unknown>) => `${JSON.stringify({ cwd: folder, sessionId: "hidden", timestamp: new Date().toISOString(), ...more })}\n`;
  writeFileSync(file("hidden"), said({ type: "user", message: { content: "say hello" } }));
  await h.scan(); await settle();
  await h.pages[0]!.refresh(new Map());
  (h.pages[0]!.panel as unknown as { visible: boolean }).visible = false; // another tab in front of it
  appendFileSync(file("hidden"), said({ type: "assistant", message: { stop_reason: "end_turn", content: [{ type: "text", text: "hello" }] } }));
  await h.scan(); await settle();
  assert.equal((await h.list())[0]!.status, "idle");
  h.stop();
});

test("a file on a step's card opens as what the step changed, before its merge and after it, when its worktree is gone", async () => {
  const { worktreeFor, removeWorktree } = await import("../src/runs/worktree.ts"), { mergeBranch } = await import("../src/runs/merge.ts");
  const top = path.join(home, "repo"), git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd });
  mkdirSync(top);
  git(top, "init", "-q", "-b", "main"); git(top, "config", "user.name", "t"); git(top, "config", "user.email", "t@example.com");
  writeFileSync(path.join(top, "a.py"), "old\n");
  git(top, "add", "-A"); git(top, "commit", "-qm", "a");
  const wt = await worktreeFor(top, "r1", "s1", "main", []), h = hub();
  const page = { drawn: { tasks: [{ id: "c", card: { session: "s" } }] }, follows: [{ model: { id: "s", cwd: wt.path }, found: { file: "s.jsonl" } }] };
  type Side = { scheme: string; fsPath: string; query: string };
  const { did } = vscode as unknown as { did: [string, Side, Side][] };
  const click = async () => {
    did.length = 0;
    await h.act(page as never, { type: "act", act: "openFile", id: "c", file: "a.py" } as never);
    const [[what, l, r]] = did as [[string, Side, Side]];
    return what === "vscode.diff" ? [await h.before(l as never), r.scheme === "file" ? readFileSync(r.fsPath, "utf8") : await h.before(r as never)] : [what, l.fsPath];
  };
  const { note } = await import("../src/sessions/git.ts");
  (h as unknown as { notes: Map<string, unknown> }).notes.set("s.jsonl", await note(wt.path)); // as when the session is first seen
  writeFileSync(path.join(wt.path, "a.py"), "new\n");
  git(wt.path, "commit", "-qam", "b");
  assert.deepEqual(await click(), ["old\n", "new\n"]);
  assert.equal(await mergeBranch(top, "main", wt.branch), "");
  assert.equal(await removeWorktree(top, wt.path, wt.branch), "");
  assert.deepEqual(await click(), ["old\n", "new\n"]);
  (h as unknown as { notes: Map<string, unknown> }).notes.clear(); // the window reloaded since: the file itself, in the folder
  assert.deepEqual(await click(), ["open", path.join(top, "a.py")]);
});
