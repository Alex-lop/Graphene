// Runs in the editor: New run… takes a goal, the run exists at once (stage Plan, planning) and its page opens with one
// card that says so; the planner's plan draws its steps drafted; the person edits it on the page or as text; Run
// hands it to the launcher (piece 5). A run is kept in the extension's own storage and comes back after a reload,
// its page too. The page is a session's page (hub.ts Page, graph.ts), sent the State runs/snapshot.ts makes.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";
import { check } from "../graph/check.ts";
import { claudeHome, encoded, type Found } from "../sessions/find.ts";
import { checkPage } from "../sessions/acts.ts";
import { Follow } from "../sessions/follow.ts";
import { Page, type Hub } from "../sessions/hub.ts";
import type { Model } from "../sessions/model.ts";
import { checkRun, goalOnItsOwn, goesUnchecked, launchAct, runOfPage, type FromRunPage, pageEdit, planFromText, planText, runEdit, stepOf, withPlan } from "./edit.ts";
import { terminalOf, type Host, type Launcher } from "./launch.ts";
import type { StepDiff } from "./merge.ts";
import { claudeSetting, startPlanner, type Planning } from "./planner.ts";
import { besideLine, runSnapshot } from "./snapshot.ts";
import { workingSteps } from "./schedule.ts";
import { FileStore } from "./store.ts";
import { drafted, type Run } from "./types.ts";


export const RUN_PAGE = "graphene.runPage";
const PAGED = "graphene.runs.paged"; // the runs whose page is open, for a reload to bring back
const READ_MS = 1000;
const WENT = "the window closed while it planned";

/** The acts of the drawing that change a drafted plan. */
const EDITS = ["link", "unlink", "drop", "add-after", "answer", "set"];

const now = () => new Date().toISOString();
const tabTitle = (goal: string) => (goal.length > 28 ? `${goal.slice(0, 27)}…` : goal) || "Run";
const branchOf = (folder: string) => new Promise<string>((resolve) =>
  execFile("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: folder, timeout: 5000 }, (err, out) => resolve(err ? "" : String(out).trim())));

export class Runs implements vscode.Disposable, vscode.WebviewPanelSerializer {
  /** Run and what comes after it (launch.ts), with the editor's terminals it starts steps in. */
  launcher: Launcher | null = null;
  host: Host | null = null;
  private readonly context: vscode.ExtensionContext;
  private readonly hub: Hub;
  readonly store: FileStore;
  private readonly runs = new Map<string, Run>();
  private readonly pages = new Map<string, Page>();
  private readonly planning = new Map<string, Planning>();
  private readonly follows = new Map<string, Follow>();
  private readonly texts = new Map<string, string>(); // a plan opened as text: its file -> the run's id
  private readonly subs: vscode.Disposable[] = [];
  private timer: NodeJS.Timeout | undefined;
  private closing = false; // the window is going: a planner cancelled now was not cancelled by the person
  private readonly goalAsked = new Set<string>(); // the runs whose whole goal's check ran on its own in this window
  private readonly changed = new vscode.EventEmitter<void>();
  /** A run was kept: Home lists the folder's runs again. */
  readonly onDidChange = this.changed.event;

  constructor(context: vscode.ExtensionContext, hub: Hub) {
    this.context = context;
    this.hub = hub;
    this.store = new FileStore(path.join((context.storageUri ?? context.globalStorageUri).fsPath, "runs"));
    this.subs.push(vscode.workspace.onDidSaveTextDocument((d) => void this.fromText(d)));
    // every session a kept run started is the run's, its page open or not: Home and the hub leave them to it
    void this.store.list().then(async (rs) => {
      for (const r of rs) {
        for (const id of [r.planner.session, ...r.steps.flatMap((s) => [s.session, ...s.attempts.map((a) => a.session)])]) if (id) hub.theirs.add(id);
        // a plan being made when the window last went, its page closed or not: its planner went with the window
        if (!r.planner.ended && !this.planning.has(r.id) && !this.runs.has(r.id)) await this.save({ ...r, planner: { ...r.planner, ended: now(), error: WENT } });
      }
      this.changed.fire();
    });
  }

  get folder(): string | undefined { return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath; }

  /** How many of the folder's runs' steps are at work (working, or needs you), as each run was last folded: a run's
   *  own sessions are counted by its steps, never by how long since their files moved. */
  working(): number {
    return [...this.runs.values()].filter((r) => !this.folder || r.folder === this.folder).reduce((n, r) => n + workingSteps(r), 0);
  }

  /** The folder's runs, newest first. */
  async list(): Promise<Run[]> { return (await this.store.list()).filter((r) => !this.folder || r.folder === this.folder); }

  /** New run…: one box for the goal, then its model. The run is kept at once, its page opens, and the planner starts. */
  async newRun(goal?: string): Promise<Run | undefined> {
    const folder = this.folder;
    if (!folder) return void vscode.window.showInformationMessage("Open a folder first: a run plans its work in the folder you open.");
    const ask = (value = "") => vscode.window.showInputBox({ title: "New run", prompt: "The goal: Claude Code plans it into steps here, and nothing starts until you press Run.",
                                                             placeHolder: "Add a CSV export to the report, with tests", value, ignoreFocusOut: true });
    goal ??= await ask();
    let model: string | undefined;
    while (goal?.trim() && (model = await this.pickModel()) === undefined) goal = await ask(goal); // Esc: back to the goal, as it was typed
    if (!goal?.trim()) return undefined;
    const at = now();
    const run: Run = { schema: 1, id: `r${Date.now().toString(36)}${randomUUID().slice(0, 4)}`, goal: goal.trim(), folder, created: at, stage: "plan",
                       planner: { session: randomUUID(), started: at, ended: "", error: "" }, stopAfterPlan: true, steps: [], check: null,
                       checked: "", checkLine: "", base: await branchOf(folder), started: "", ended: "", ...(model ? { model } : {}) };
    await this.save(run);
    await this.show(run.id);
    this.plan(run);
    return run;
  }

  /** The model of a new run, by the names Claude Code takes for the latest of each; "" for Default, which is first,
   *  so Enter goes by the person's own settings as before. */
  private async pickModel(): Promise<string | undefined> {
    const own = vscode.workspace.getConfiguration("graphene").get<string>("runs.claude", "claude").trim() || "claude";
    const pick = await vscode.window.showQuickPick([
      { label: "Default", description: own === "claude" ? "the model your Claude Code uses" : `as graphene.runs.claude says: ${own}`, model: "" },
      ...["Opus", "Sonnet", "Haiku"].map((label) => ({ label, description: `claude --model ${label.toLowerCase()}`, model: label.toLowerCase() })),
    ], { title: "New run: the model", placeHolder: "The model that plans the goal and works every step", ignoreFocusOut: true });
    return pick?.model;
  }

  /** A run kept, and drawn again where its page is open. For the launcher too. */
  async save(run: Run): Promise<void> {
    this.runs.set(run.id, run);
    await this.store.save(run);
    this.changed.fire();
    await this.draw(run.id);
  }

  /** A run the launcher folded again (it has kept it already): drawn, and Home told; its work landed, the whole
   *  goal's check, once. */
  changedRun(run: Run) {
    this.runs.set(run.id, run);
    this.changed.fire();
    void this.draw(run.id);
    if (this.launcher) void goalOnItsOwn(this.launcher, run, this.goalAsked)?.catch((e: Error) => void vscode.window.showErrorMessage(`Graphene: ${e.message}`));
  }

  /** Every kept run of this folder that is at Run, taken up again by the launcher: a reload mid-run brings it back. */
  async restore(): Promise<void> {
    for (const r of await this.list()) if (r.stage === "run" && this.launcher) await this.launcher.restore(r.id).catch(() => undefined);
  }

  async get(id: string): Promise<Run | null> { return this.runs.get(id) ?? await this.store.load(id).then((r) => { if (r) this.runs.set(r.id, r); return r; }); }

  /** The run's page, opened if it is not. */
  async show(id: string): Promise<void> {
    const have = this.pages.get(id);
    if (have) return have.panel.reveal(undefined, false);
    if (!await this.get(id)) return;
    this.adopt(vscode.window.createWebviewPanel(RUN_PAGE, "Run", vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true }), id);
  }

  private adopt(panel: vscode.WebviewPanel, id: string) {
    const page = new Page(panel, this.context);
    this.pages.set(id, page);
    this.remember();
    panel.webview.onDidReceiveMessage((m: unknown) => void this.act(id, page, m));
    panel.onDidDispose(() => { if (this.pages.get(id) === page) this.pages.delete(id); this.remember(); });
    this.timer ??= setInterval(() => { for (const id of this.pages.keys()) void this.draw(id); }, READ_MS);
  }

  private remember() {
    void this.context.workspaceState.update(PAGED, [...this.pages.keys()]);
    if (!this.pages.size) { clearInterval(this.timer); this.timer = undefined; }
  }

  /** A run's page a reload brings back: the page's own state names its run (`page: ["run:<id>"]`, graph/main.ts);
   *  a page saved before it did, by its tab's title among the runs whose page was open, else the first of them. */
  async deserializeWebviewPanel(panel: vscode.WebviewPanel, saved?: unknown) {
    const open = this.context.workspaceState.get<string[]>(PAGED, []).filter((id) => !this.pages.has(id));
    const runs = (await Promise.all(open.map((id) => this.get(id)))).filter((r): r is Run => r !== null);
    const named = runOfPage(saved);
    const run = (named ? runs.find((r) => r.id === named) ?? await this.get(named) : null) ?? runs.find((r) => tabTitle(r.goal) === panel.title) ?? runs[0];
    if (!run) return panel.dispose();
    // a plan that was being made when the window went: its planner went with it
    const lost = !run.planner.ended || run.planner.error === WENT;
    if (!run.planner.ended && !this.planning.has(run.id)) await this.store.save(Object.assign(run, { planner: { ...run.planner, ended: now(), error: WENT } }));
    this.adopt(panel, run.id);
    if (lost && run.stage === "plan" && !run.steps.length) this.offerAgain(run.id, WENT);
  }

  private plan(run: Run) {
    const session = run.planner.session;
    this.hub.theirs.add(session);
    const c = claudeSetting(vscode.workspace.getConfiguration("graphene").get<string>("runs.claude", "claude"), run.model);
    const p = startPlanner(run.folder, run.goal, session, c.bin, c.args);
    this.planning.set(run.id, p);
    void p.done.then(async (r) => {
      this.planning.delete(run.id);
      const was = this.runs.get(run.id);
      if (!was || was.planner.session !== session) return; // planned again since
      const planner = { ...was.planner, ended: now(), error: typeof r === "string" ? (r === "cancelled" && this.closing ? WENT : r) : "" };
      await this.save(typeof r === "string" ? { ...was, planner } : { ...was, planner, steps: r.steps.map(drafted), check: r.check });
      if (typeof r === "string" && r !== "cancelled") this.offerAgain(run.id, r);
      // the switch off: the plan runs as soon as it is drawn
      const drawn = this.runs.get(run.id);
      if (typeof r !== "string" && drawn && !drawn.stopAfterPlan && this.launcher) await this.own(drawn, { type: "run", act: "run", id: "", value: null }, this.pages.get(run.id));
    });
  }

  /** A plan that did not come, said in one line, with Try Again. */
  private offerAgain(id: string, why: string) {
    void vscode.window.showWarningMessage(`No plan: ${why}`, "Try Again").then((pick) => { if (pick) void this.replan(id); });
  }

  private async replan(id: string) {
    const run = await this.get(id);
    if (!run || run.stage !== "plan") return;
    this.planning.get(id)?.cancel();
    const next = { ...run, steps: [], check: null, planner: { session: randomUUID(), started: now(), ended: "", error: "" } };
    await this.save(next);
    this.plan(next);
  }

  /** The sessions a run started, followed as their files grow: the planner's, each step's. */
  private async models(run: Run): Promise<Map<string, Model>> {
    const out = new Map<string, Model>();
    const ids = [{ id: run.planner.session, cwd: run.folder }, ...run.steps.filter((s) => s.session).map((s) => ({ id: s.session, cwd: s.worktree || run.folder }))];
    for (const { id, cwd } of ids) {
      if (!id) continue;
      this.hub.theirs.add(id);
      // the file as the hub found it (a folder under a link, /tmp on a Mac, is kept under its real path), else where it will be
      const known = this.hub.found.find((x) => x.id === id);
      if (!known && !this.follows.get(id)?.model.last) void this.hub.scan(); // a new session: the hub's next look finds its file
      let f = this.follows.get(id);
      if (!f || (known && f.found.file !== known.file)) {
        const found: Found = known ?? { agent: "claude", file: path.join(claudeHome(), "projects", encoded(cwd), `${id}.jsonl`), id, cwd, mtime: 0, size: 0 };
        this.follows.set(id, f = new Follow(found));
      }
      await f.read().catch(() => false);
      if (f.model.last) out.set(id, f.model);
    }
    return out;
  }

  /** Each step's branch diff, for its Changed: read once a step's turn is over (or after its merge), and again
   *  only when that moves. */
  private async diffs(run: Run): Promise<Map<string, StepDiff>> {
    const out = new Map<string, StepDiff>();
    if (!run.base || !this.launcher) return out;
    for (const s of run.steps) {
      if (!s.branch || !["done", "failed", "stopped"].includes(s.state)) continue;
      const key = `${s.session}:${s.ended}:${s.merged}`, was = this.diffed.get(`${run.id}/${s.id}`);
      if (was?.key === key) { out.set(s.id, was.diff); continue; }
      const diff = await this.launcher.diff(run, s).catch(() => null);
      if (!diff) continue;
      this.diffed.set(`${run.id}/${s.id}`, { key, diff });
      out.set(s.id, diff);
    }
    return out;
  }
  private readonly diffed = new Map<string, { key: string; diff: StepDiff }>();

  private async draw(id: string) {
    const run = this.runs.get(id), page = this.pages.get(id);
    if (!run || !page || !page.panel.visible) return;
    const state = runSnapshot(run, await this.models(run), Date.now(), await this.diffs(run), besideLine(run, [...this.runs.values()]));
    page.follows.splice(0, page.follows.length, ...this.follows.values()); // the hub's acts on a card (its terminal, Talk) find its session here
    page.drawn = state;
    page.panel.title = tabTitle(run.goal);
    page.post({ type: "state", state, seen: [] });
  }

  private async act(id: string, page: Page, m: unknown) {
    const run = await this.get(id);
    if (!run) return;
    const r = (m ?? {}) as { type?: unknown };
    if (r.type === "ready") return this.draw(id);
    const own = checkRun(m, run);
    if (own) return this.own(run, own, page);
    // the switch as the header posts it for any page
    if ((r as { act?: unknown }).act === "stopAfterPlan") return this.own(run, checkRun({ ...(m as object), type: "run", id: "" }, run), page);
    const c = checkPage(m, page.drawn);
    if (c?.type === "act" && (c.act === "terminal" || c.act === "talk" || c.act === "openFile")) return this.card(run, page, c.act, c.id, c.file);
    const a = check(m, { state: page.drawn });
    if (!a || a.type !== "act") return;
    if (a.act === "run" || a.act === "start") return this.own(run, { type: "run", act: "run", id: "", value: null }, page);
    if (!EDITS.includes(a.act)) return;
    if (run.stage !== "plan") return void vscode.window.showInformationMessage("The run has started: its plan is as it was sent.");
    const next = pageEdit(run, { act: a.act, id: a.id, target: a.target, field: a.field, value: a.value, sentence: a.sentence });
    if (next !== run) return this.save(next);
    if (a.act === "link") void vscode.window.showInformationMessage("Not linked: the steps would wait for each other in a ring.");
  }

  private async own(run: Run, m: FromRunPage | null, page?: Page) {
    if (!m) return;
    const edited = runEdit(run, m);
    if (edited) {
      if (run.stage !== "plan") return void vscode.window.showInformationMessage("The run has started: its plan is as it was sent.");
      if (edited !== run) return this.save(edited);
      if (m.act === "wait") void vscode.window.showInformationMessage("Not linked: the steps would wait for each other in a ring.");
      return page && this.draw(run.id); // the pane's box shows the plan's words again
    }
    switch (m.act) {
      case "stopAfterPlan": return this.save({ ...run, stopAfterPlan: m.value === true });
      case "cancel": return this.planning.get(run.id)?.cancel();
      case "replan": return this.replan(run.id);
      case "text": return this.asText(run);
    }
    if (m.act === "run" && (this.planning.has(run.id) || !run.steps.length)) return void vscode.window.showInformationMessage("There is no plan to run yet.");
    if (m.act === "run" && run.stage !== "plan") return;
    if (!this.launcher) return void vscode.window.showInformationMessage("Runs start in the editor's terminals: this window has no launcher.");
    try {
      const next = await launchAct(this.launcher, run, m);
      if (next) this.changedRun(next);
      const refused = (m.act === "merge" || m.act === "mergeAll") && next ? next.steps.filter((s) => s.conflict && (m.act === "mergeAll" || stepOf(run, m.id) === s.id)) : [];
      for (const s of refused) void vscode.window.showWarningMessage(`Graphene: ${s.title}: ${s.conflict}.`);
      // what the steps will meet first (a folder Claude Code does not trust yet, changes not committed): said once, on Run
      if (m.act === "run" && next?.note) void vscode.window.showInformationMessage(`Graphene: ${next.note}.`);
      const unchecked = m.act === "approve" ? goesUnchecked(run) : "";
      if (unchecked) void vscode.window.showWarningMessage(`Graphene: ${run.steps.find((s) => s.id === stepOf(run, m.id))?.title ?? "the step"}: ${unchecked}.`);
    } catch (e) { void vscode.window.showErrorMessage(`Graphene: ${(e as Error).message}`); }
  }

  /** A card's own acts: a step's card opens the terminal its session runs in, never a view of it; any other card
   *  (the planner's, an agent's) is the hub's, as on a page of sessions: its terminal or transcript, Talk, a file. */
  private async card(run: Run, page: Page, act: "terminal" | "talk" | "openFile", id: string, file?: string) {
    const step = run.steps.find((s) => s.id === stepOf(run, id));
    if (act === "terminal" && step) {
      const own = step.session ? this.hub.terminals.stepOf(step.session) : undefined; // a look, not a move: the keyboard stays
      if (own) return own.show(true);
      const t = this.host && terminalOf(this.host, step); // after a reload: found by its name
      if (t) return t.show();
      if (!step.session) return; // a click on a step not started (to edit it, to see it wait) opens its pane, and nothing more
      return void vscode.window.showInformationMessage(`The terminal of “${step.title}” is closed: Resume takes its session up again.`);
    }
    return this.hub.act(page, act === "openFile" ? { type: "act", act, id, file: file ?? "" } : { type: "act", act, id });
  }

  /** Edit as text: the plan as a file of the extension's own storage, opened in an editor; each save of it is the
   *  plan, or one line that says what is wrong with it. */
  private async asText(run: Run) {
    if (run.stage !== "plan" || !run.steps.length) return void vscode.window.showInformationMessage("Only a drafted plan is edited as text.");
    const file = path.join(this.store.dir, `${run.id}.plan.md`);
    await writeFile(file, planText(run));
    this.texts.set(file, run.id);
    await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
  }

  private async fromText(doc: vscode.TextDocument) {
    const id = this.texts.get(doc.uri.fsPath), run = id ? await this.get(id) : null;
    if (!run) return;
    if (run.stage !== "plan") return void vscode.window.showInformationMessage("The run has started: its plan is as it was sent.");
    const plan = planFromText(doc.getText());
    if (typeof plan === "string") return void vscode.window.showWarningMessage(`The plan is as it was: ${plan}.`);
    await this.save(withPlan(run, plan));
  }

  dispose() {
    this.closing = true;
    for (const p of this.planning.values()) p.cancel(); // our own children, by their pids
    clearInterval(this.timer);
    for (const s of this.subs) s.dispose();
    this.changed.dispose();
  }
}
