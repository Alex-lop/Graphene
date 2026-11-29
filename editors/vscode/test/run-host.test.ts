// Runs in the editor (src/runs/host.ts) against a stand-in for the vscode module, a stand-in hub and a kept run in a
// scratch folder: what a run's page's messages make the host do.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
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
  showInformationMessage: say, showWarningMessage: say, showErrorMessage: say };
export const Uri = { joinPath(...p) { return { fsPath: p.join("/") }; }, file(f) { return { fsPath: f }; } };
export const ViewColumn = { Active: -1, Beside: -2 };
export const env = { appName: "Visual Studio Code" };
export const workspace = { workspaceFolders: [], onDidSaveTextDocument() { return { dispose() {} }; }, getConfiguration() { return { get: (k, d) => d }; } };
`;
register(`data:text/javascript,${encodeURIComponent(`const STUB = ${JSON.stringify(`data:text/javascript,${encodeURIComponent(stub)}`)};
export async function resolve(spec, ctx, next) { return spec === "vscode" ? { url: STUB, shortCircuit: true } : next(spec, ctx); }`)}`);

type Panel = { webview: { h: (m: unknown) => void; sent: { type: string }[] }; dispose(): void };
const vscode = await import("vscode") as unknown as { said: string[]; panels: Panel[]; workspace: { workspaceFolders: unknown[] } };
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
