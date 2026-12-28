// Runs in the editor (src/runs/host.ts) against a stand-in for the vscode module, a stand-in hub and a kept run in a
// scratch folder: what a run's page's messages make the host do.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, test } from "node:test";

const stub = `
export const said = [];
export class EventEmitter { constructor() { this.ls = []; this.event = (l) => { this.ls.push(l); return { dispose() {} }; }; }
  fire(v) { for (const l of this.ls) l(v); } dispose() {} }
class Webview { constructor() { this.html = ""; this.cspSource = "vscode-webview:"; this.sent = []; }
  asWebviewUri(u) { return u; } postMessage(m) { this.sent.push(m); return Promise.resolve(true); }
  onDidReceiveMessage(h) { this.h = h; return { dispose() {} }; } }
export const panels = [];
class Panel { constructor(type, title) { this.type = type; this.title = title; this.visible = true; this.webview = new Webview(); this.handlers = []; }
  onDidDispose(h) { this.handlers.push(h); return { dispose() {} }; } onDidChangeViewState() { return { dispose() {} }; }
  reveal() {} dispose() { for (const h of this.handlers) h(); } }
const say = (m) => { said.push(m); return Promise.resolve(undefined); };
export const window = { createWebviewPanel(type, title) { const p = new Panel(type, title); panels.push(p); return p; },
  showInformationMessage: say, showWarningMessage: say, showErrorMessage: say,
  showInputBox: async (o) => { window.boxes.push(o.value ?? ""); return window.goals.shift(); }, boxes: [], goals: [], showQuickPick: async (items) => items.find((i) => i.label === window.pick) };
export const Uri = { joinPath(...p) { return { fsPath: p.join("/") }; }, file(f) { return { fsPath: f }; } };
export const ViewColumn = { Active: -1, Beside: -2 };
export const env = { appName: "Visual Studio Code" };
export const workspace = { workspaceFolders: [], onDidSaveTextDocument() { return { dispose() {} }; }, settings: {}, getConfiguration() { return { get: (k, d) => workspace.settings[k] ?? d }; } };
`;
register(`data:text/javascript,${encodeURIComponent(`const STUB = ${JSON.stringify(`data:text/javascript,${encodeURIComponent(stub)}`)};
export async function resolve(spec, ctx, next) { return spec === "vscode" ? { url: STUB, shortCircuit: true } : next(spec, ctx); }`)}`);

type Panel = { webview: { h: (m: unknown) => void; sent: { type: string }[] }; dispose(): void };
const vscode = await import("vscode") as unknown as { said: string[]; panels: Panel[]; window: { boxes: string[]; goals: string[]; pick?: string }; workspace: { workspaceFolders: unknown[]; settings: Record<string, string> } };
const { Runs } = await import("../src/runs/host.ts");
const { drafted } = await import("../src/runs/types.ts");
type Run = import("../src/runs/types.ts").Run;

const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), "graphene-runs-host-"))), folder = path.join(home, "app");
vscode.workspace.workspaceFolders = [{ uri: { fsPath: folder } }];
const memory = new Map<string, unknown>();
const context = { extensionUri: "ext", storageUri: { fsPath: home }, subscriptions: [],
                  workspaceState: { get: (k: string, d: unknown) => memory.get(k) ?? d, update: async (k: string, v: unknown) => { memory.set(k, v); } } } as never;
const hub = { theirs: new Set<string>(), found: [], scan: async () => {}, terminals: { stepOf: () => undefined }, act: async () => {} } as never;
const settle = () => new Promise((r) => setTimeout(r, 30));
const runs = new Runs(context, hub);
after(() => { for (const p of vscode.panels) p.dispose(); runs.dispose(); rmSync(home, { recursive: true }); });

const run: Run = {
  schema: 1, id: "r1", goal: "export the inventory", folder, created: "", stage: "plan", planner: { session: "", started: "", ended: "x", error: "" },
  stopAfterPlan: true, steps: [{ id: "s1", title: "Add the export", prompt: "do it", files: ["a.py"], waits_for: [], check: null, questions: [], leaves: false }].map(drafted),
  check: null, checked: "", checkLine: "", base: "main", started: "", ended: "",
};

test("a click on a step not started opens its pane and says nothing: no toast for each click while the plan is edited", async () => {
  await runs.save(run);
  await runs.show(run.id);
  const page = vscode.panels.at(-1)!;
  page.webview.h({ type: "ready" });
  await settle();
  assert.ok(page.webview.sent.some((m) => m.type === "state"), "the page is drawn, so its cards can be clicked");
  page.webview.h({ type: "act", act: "terminal", id: "r1/s1" });
  await settle();
  assert.deepEqual(vscode.said, []);
});

test("Run says the run's note once, as the steps start: a folder Claude Code does not trust yet asks in each terminal first", async () => {
  const note = "Claude Code has not been told to trust this folder: each step's terminal asks first";
  runs.launcher = { start: async (r: Run) => ({ ...r, stage: "run", note }) } as never;
  await runs.save({ ...run, id: "r2" });
  await runs.show("r2");
  const page = vscode.panels.at(-1)!;
  vscode.said.length = 0;
  page.webview.h({ type: "run", act: "run", id: "", value: null });
  await settle();
  assert.deepEqual(vscode.said, [`Graphene: ${note}.`]);
  runs.launcher = null;
});

test("New run… asks which model after the goal: the run keeps it and its planner is started with it; Default adds nothing, and Esc goes back to the goal as it was typed", async () => {
  mkdirSync(folder, { recursive: true });
  const argv = path.join(home, "argv.json"), claude = path.join(home, "claude");
  writeFileSync(claude, `#!/usr/bin/env node\nrequire("node:fs").writeFileSync(${JSON.stringify(argv)}, JSON.stringify(process.argv.slice(2)));\n`, { mode: 0o755 });
  vscode.workspace.settings["runs.claude"] = claude;
  vscode.window.goals = ["add a csv export", "add a csv export", "add a csv exprot"];
  const planner = async () => { for (let i = 0; i < 200 && !existsSync(argv); i++) await settle(); await settle(); const a = JSON.parse(readFileSync(argv, "utf8")) as string[]; rmSync(argv); return a; };
  vscode.window.pick = "Haiku";
  const small = await runs.newRun();
  assert.equal((await runs.store.load(small!.id))!.model, "haiku", "kept, for its steps");
  assert.deepEqual((await planner()).slice(0, 2), ["--model", "haiku"]);
  vscode.window.pick = "Default";
  assert.equal((await runs.newRun())!.model, undefined);
  assert.ok(!(await planner()).includes("--model"));
  const kept = (await runs.list()).length;
  vscode.window.pick = undefined; // Esc on the model, then on the goal's box
  vscode.window.boxes.length = 0;
  assert.equal(await runs.newRun(), undefined);
  assert.deepEqual(vscode.window.boxes, ["", "add a csv exprot"], "the goal's box again, with what was typed");
  assert.equal((await runs.list()).length, kept);
});
