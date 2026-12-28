// A run going: each ready step a Claude Code session in one of the editor's own terminals, named after the step,
// started with an id Graphene picks (so its file is known before its first line) and hooks of its own (hooks.ts).
// What happened goes in the run's events file, and the run is always the fold of it (schedule.ts), so a reload
// loses nothing. The editor is behind `Host`, so all of this runs in a test with a stand-in terminal.
// Nothing here refuses, delays or holds an agent: each step runs in the person's own permission mode, and they
// answer its prompts in its terminal. The one wait is a step that leaves the machine: it starts on a click.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { encoded, procs } from "../sessions/find.ts";
import { note, parseEvents, quote, writeSettings, type Ev, type Own } from "./hooks.ts";
import { diffOf, mergeBranch, runCheck, withMissing, type StepDiff } from "./merge.ts";
import { fold, lastWords, next, promptOf, recorded, toCheck, workingSteps } from "./schedule.ts";
import type { Run, Step, Store } from "./types.ts";
import { baseOf, branchOf, git, removeWorktree, uncommitted, worktreeFor } from "./worktree.ts";

/** One of the editor's terminals. `session`: the session Graphene started in it ("" for anyone else's). `stop`: its
 *  Claude Code ended (its turn interrupted, the tool it runs with it, then the session left) and the terminal closed;
 *  where it is missing, `dispose` alone. */
export interface Terminal { readonly name: string; readonly session: string; send(text: string): void; show(): void; dispose(): void; stop?(): void }

/** What the launcher needs of the editor. */
export interface Host {
  terminal(opts: { name: string; cwd: string; session: string }): Terminal;
  terminals(): readonly Terminal[];
  onClose(cb: (t: Terminal) => void): { dispose(): void };
  /** A command ended in one of its terminals, where the editor's shell integration is there to see it. */
  onExit?(cb: (t: Terminal, command: string) => void): { dispose(): void };
  watch(file: string, cb: () => void): { dispose(): void };
}

/** The command a step's terminal is sent. The prompt is read from its file, so no prompt is ever cut or mangled
 *  by the shell's quoting, and comes after `--`, so one that starts with "-" is not taken for an option (2.1.332
 *  says "unknown option" and never starts). `command claude` passes over a shell function of that name. Once it
 *  exits, however it exits, the same line notes it in the run's `events` file, so its end is known in any editor
 *  and only once it has run (no `$?`, which fish will not parse). */
export function startLine(o: { session: string; title: string; settings: string; promptFile: string; events: string; claude?: string }): string {
  const exited = quote(`{"at":"%s","g":{"kind":"exited","session":"${o.session}"}}\\n`);
  return `${o.claude ?? "command claude"} --session-id ${o.session} -n ${quote(o.title)} --settings ${quote(o.settings)} -- "$(cat ${quote(o.promptFile)})"` +
    `; printf ${exited} "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> ${quote(o.events)}`;
}

/** The command that takes a step's session up again in a terminal, with the same hooks. */
export const resumeLine = (o: { session: string; settings: string; claude?: string }): string =>
  `${o.claude ?? "command claude"} --resume ${o.session} --settings ${quote(o.settings)}`;

/** Where Claude Code writes a session started in `cwd`: its folder's real path, encoded, then the id (2.1.332:
 *  /tmp/x is written under -private-tmp-x). */
export const sessionFile = async (cwd: string, session: string, home = homedir()): Promise<string> =>
  join(home, ".claude", "projects", encoded(await realpath(cwd).catch(() => cwd)), `${session}.jsonl`);

/** Whether Claude Code was told to trust a folder (it asks once a folder, or a parent, and keeps the answer in
 *  ~/.claude.json as projects[<real path>].hasTrustDialogAccepted; read here, never written). Until then each step's
 *  terminal opens on that question, before any hook can say so. When the file cannot be read: true, nothing said. */
export async function trusted(folder: string, home = homedir()): Promise<boolean> {
  let projects: Record<string, { hasTrustDialogAccepted?: boolean } | undefined>;
  try { projects = JSON.parse(await readFile(join(home, ".claude.json"), "utf8")).projects ?? {}; } catch { return true; }
  for (let p = await realpath(folder).catch(() => folder); ; p = dirname(p)) {
    if (projects[p]?.hasTrustDialogAccepted) return true;
    if (dirname(p) === p) return false;
  }
}

export const UNTRUSTED = "Claude Code has not been told to trust this folder: each step's terminal asks first";

/** Whether a session has ended since it last started: its SessionEnd, its terminal closed, or Claude Code exited in it. */
export function ended(events: Ev[], session: string): boolean {
  let over = false;
  for (const e of events) {
    if (e.hook === "SessionEnd" && e.session === session) over = true;
    else if (e.hook === undefined && (e.kind === "closed" || e.kind === "exited") && e.session === session) over = true;
    else if (e.hook === undefined && e.kind === "start" && e.session === session) over = false;
  }
  return over;
}

/** The terminal a step's session runs in: the one Graphene made for it, else one named after it (after a reload of
 *  the window, VS Code 1.143 gives the terminals back, their names and processes, but not the environment they
 *  were made with). */
export const terminalOf = (host: Host, step: Step): Terminal | undefined =>
  (step.session && host.terminals().find((t) => t.session === step.session)) || host.terminals().find((t) => t.name === step.title);

/** Starts, watches and brings back a run's steps. `dir`: the extension's own storage, where each run's events file,
 *  hooks settings and prompts are kept (never the person's repository). `onChange` gets the run each time it is
 *  folded again; the store is written first. */
export class Launcher {
  private watching = new Map<string, { dispose(): void }>();
  private sessions = new Map<string, string>(); // session → run
  private titles = new Map<string, string>(); // a step's title → its session, for a terminal that lost its id in a reload
  private checking = new Set<string>();
  private queue = new Map<string, Promise<unknown>>();
  private looking = new Map<string, NodeJS.Timeout>(); // run → its next look at Claude Code's records
  private closing: { dispose(): void };
  private exiting: { dispose(): void } | undefined;

  private host: Host;
  private store: Store;
  private dir: string;
  private onChange: (run: Run) => void;
  /** The command line a run's steps start Claude Code with, asked each time one starts. */
  private claude: (run: Run) => string;
  private home: string;
  /** How long a started session may say nothing before its step says so. */
  silentMs = 30_000;
  /** How often Claude Code's own records are looked at while a step is at work. */
  lookMs = 1000;

  constructor(host: Host, store: Store, dir: string, onChange: (run: Run) => void, claude: (run: Run) => string = () => "command claude", home = homedir()) {
    this.host = host; this.store = store; this.dir = dir; this.onChange = onChange; this.claude = claude; this.home = home;
    this.closing = host.onClose((t) => {
      const session = t.session || this.titles.get(t.name) || "";
      const run = this.sessions.get(session);
      if (run) void this.add(run, { kind: "closed", session });
    });
    // Claude Code ending in its terminal is its session's end, though no hook said so (it never started its hooks
    // when the folder's trust was answered No); its id on the command line says it was the step's own command
    this.exiting = host.onExit?.((t, command) => {
      const session = t.session || this.titles.get(t.name) || "";
      const run = this.sessions.get(session);
      if (run && command.includes(session)) void this.add(run, { kind: "exited", session });
    });
  }

  files(run: { id: string }) {
    return { events: join(this.dir, `${run.id}.events.jsonl`), settings: join(this.dir, `${run.id}.settings.json`) };
  }

  async events(run: { id: string }): Promise<Ev[]> {
    return parseEvents(await readFile(this.files(run).events, "utf8").catch(() => ""));
  }

  /** Run: the run leaves Plan, its base is the folder's branch, and the steps that can start, start. Its note says
   *  in one line what the steps will not see (changes not committed) and a question each terminal will ask first. */
  async start(run: Run): Promise<Run> {
    await mkdir(this.dir, { recursive: true });
    const base = await baseOf(run.folder);
    const untrusted = !(await trusted(run.folder, this.home));
    const note = [base ? await uncommitted(run.folder, run.steps) : "", untrusted ? UNTRUSTED : ""].filter(Boolean).join("; ");
    await this.store.save({ ...run, stage: "run", base, started: new Date().toISOString(), ended: "", ...(note ? { note } : {}), ...(untrusted ? { untrusted } : {}) });
    return this.restore(run.id);
  }

  /** Takes up a run again (after a reload): watches its file, and folds it. A check that never ran, runs. */
  async restore(id: string): Promise<Run> {
    const files = this.files({ id });
    await writeSettings(files.settings, files.events);
    if (!this.watching.has(id)) this.watching.set(id, this.host.watch(files.events, () => void this.tick(id)));
    return this.tick(id);
  }

  /** The run as its events say, and whatever is due now: checks of turns that ended, steps that became ready. One
   *  at a time a run, so two lines that come together never start a step twice. */
  tick(id: string): Promise<Run> {
    const go = (this.queue.get(id) ?? Promise.resolve()).then(() => this.step(id));
    this.queue.set(id, go.catch(() => undefined));
    return go;
  }

  private async step(id: string): Promise<Run> {
    const stored = await this.store.load(id);
    if (!stored) throw new Error(`no run ${id}`);
    let run = fold(stored, await this.events(stored));
    for (const s of run.steps) if (s.session) { this.sessions.set(s.session, id); this.titles.set(s.title, s.session); }
    for (const s of toCheck(run)) {
      if (this.checking.has(s.session)) continue;
      this.checking.add(s.session);
      void runCheck(s.check!, s.worktree || run.folder)
        .then((r) => note(this.files({ id }).events, { kind: "check", session: s.session, ok: r.ok, line: s.worktree ? withMissing(r) : r.line })) // in place, the folder is the person's own: no copy to guess at
        .finally(() => { this.checking.delete(s.session); void this.tick(id); });
    }
    for (const s of next(run)) {
      await this.launch(run, s);
      run = fold(stored, await this.events(stored));
      if (!run.base) break;
    }
    await this.store.save(run);
    this.onChange(run);
    this.look(run);
    return run;
  }

  /** While a step is at work, whether its prompt was answered, or another waits: the run is folded again only when a
   *  record says what no hook has (`recorded`). */
  private look(run: Run): void {
    if (this.looking.has(run.id) || !workingSteps(run)) return;
    this.looking.set(run.id, setTimeout(async () => {
      const now = Date.now(); // before the reads: an answer given after them is newer
      const news = recorded(run, await this.events(run), await procs(join(this.home, ".claude")), now);
      if (!this.looking.delete(run.id)) return; // disposed meanwhile
      for (const { at, ...n } of news) await note(this.files(run).events, { kind: "record", ...n }, at);
      const then = news.length ? await this.tick(run.id) : await this.store.load(run.id);
      if (then) this.look(then);
    }, this.lookMs).unref());
  }

  private async add(id: string, own: Own): Promise<Run> {
    await note(this.files({ id }).events, own);
    return this.tick(id);
  }

  /** A step's session: its worktree (in a repository), its prompt written down, its start noted, its terminal. */
  private async launch(run: Run, step: Step, words = "", cut = ""): Promise<void> {
    const events = this.files(run).events;
    let cwd = run.folder, worktree = "", branch = "", from = "";
    if (run.base) {
      // a step it waits for that was merged is in the base already, and its branch is gone with its merge
      const waits = step.waits_for.filter((w) => !run.steps.find((s) => s.id === w)?.merged).map((w) => run.steps.find((s) => s.id === w)?.branch || branchOf(run.id, w));
      const wt = await worktreeFor(run.folder, run.id, step.id, run.base, waits);
      if (wt.error) return note(events, { kind: "failed", step: step.id, line: wt.error });
      ({ path: cwd, branch } = wt);
      from = wt.from;
      worktree = cwd;
    }
    const session = randomUUID();
    const promptFile = join(this.dir, `${session}.prompt.md`);
    await writeFile(promptFile, promptOf(step, { git: !!run.base, lastWords: words, cut }));
    this.sessions.set(session, run.id);
    await note(events, { kind: "start", step: step.id, session, worktree, branch, ...(from ? { from } : {}) });
    const t = this.host.terminal({ name: step.title, cwd, session });
    t.send(startLine({ session, title: step.title, settings: this.files(run).settings, promptFile, events, claude: this.claude(run) }));
    // a session with no line and no file a while after its start says so (its line notes its exit itself)
    setTimeout(() => void (async () => {
      if ((await this.events(run)).some((e) => e.hook !== undefined && e.session === session)) return;
      if (existsSync(await sessionFile(cwd, session, this.home))) return;
      await this.add(run.id, { kind: "silent", session });
    })().catch(() => undefined), this.silentMs).unref();
  }

  /** The run as it is now: as stored (the caller's copy may be older), folded with its events. */
  private async now(run: Run): Promise<Run> {
    return fold((await this.store.load(run.id)) ?? run, await this.events(run));
  }

  private async find(run: Run, stepId: string): Promise<{ run: Run; step: Step }> {
    const now = await this.now(run);
    const step = now.steps.find((s) => s.id === stepId);
    if (!step) throw new Error(`no step ${stepId}`);
    return { run: now, step };
  }

  /** Stops every step at work: its Claude Code ends and its terminal closes (its session can be resumed), and it is
   *  stopped. Closing the terminal alone left a tool call in flight to finish (a commit landed 5 s after Stop). */
  async stop(run: Run): Promise<Run> {
    const now = await this.now(run);
    for (const s of now.steps.filter((s) => s.state === "working" || s.state === "needs you")) {
      await note(this.files(run).events, { kind: "stopped", step: s.id });
      const t = terminalOf(this.host, s);
      if (t?.stop) t.stop(); else t?.dispose();
    }
    return this.tick(run.id);
  }

  /** A new session for a step that failed or stopped, the old one's last words in its prompt, and its check's line
   *  when that is what failed it (its last words say it was done, as a rule). Its old terminal closes. Any other
   *  step: nothing happens. */
  async retry(run: Run, stepId: string): Promise<Run> {
    const { run: now, step } = await this.find(run, stepId);
    if (step.state !== "failed" && step.state !== "stopped") return now;
    const said = step.session ? lastWords(await this.events(run), step.session) : "";
    const check = step.checked === "failed" ? `Then its check, ${step.check}, failed: ${step.checkLine || "it exited non-zero"}` : "";
    // with no words of its own, its why is the page's line, never something it said: it is told it was cut off, and
    // a session that never began, nothing
    const words = [said, check].filter(Boolean).join("\n\n");
    const cut = words || step.began === false ? "" : step.why || "stopped";
    if (step.session) terminalOf(this.host, step)?.dispose();
    await this.launch(now, step, words, cut);
    return this.tick(run.id);
  }

  /** The step's own session again. While it is still open in its terminal (a check that failed leaves it at its
   *  prompt), that terminal. Once it has ended, `claude --resume` with its hooks in a new terminal: in its worktree,
   *  or in the folder once the worktree has gone with its merge (2.1.332 finds the session from there). */
  async resume(run: Run, stepId: string): Promise<Run> {
    const { run: now, step } = await this.find(run, stepId);
    if (!step.session || step.began === false) return this.retry(run, stepId); // "No conversation found" otherwise
    const open = terminalOf(this.host, step);
    if (open && !ended(await this.events(run), step.session)) {
      open.show();
      return now;
    }
    const cwd = step.worktree && existsSync(step.worktree) ? step.worktree : now.folder;
    await note(this.files(run).events, { kind: "start", step: step.id, session: step.session, worktree: cwd, branch: step.branch, resume: true });
    open?.dispose();
    const t = this.host.terminal({ name: step.title, cwd, session: step.session });
    t.send(resumeLine({ session: step.session, settings: this.files(run).settings, claude: this.claude(now) }));
    return this.tick(run.id);
  }

  /** The click a step that leaves the machine waits for. The run is watched again (a run at Review was not taken up
   *  after a reload), so the step's session is followed once it starts. */
  async approve(run: Run, stepId: string): Promise<Run> {
    await note(this.files(run).events, { kind: "approve", step: stepId });
    return this.restore(run.id);
  }

  /** A step's work from the commit its worktree started at, so for a step that waited the work it took in from the
   *  steps before it is theirs, not its own. Once merged, up to the commit its branch was at then: the branch is
   *  gone, and the base has its work. */
  async diff(run: Run, step: Step): Promise<StepDiff> {
    let from = "", tip = "";
    for (const e of await this.events(run)) {
      if (e.hook !== undefined || !("step" in e) || e.step !== step.id) continue;
      if (e.kind === "start" && !e.resume && !from) from = e.from ?? "";
      if (e.kind === "merged" && e.ok && e.tip) tip = e.tip;
    }
    return diffOf(run.folder, run.base, tip || step.branch, from);
  }

  /** Brings a done step's branch back onto the branch the run started from. Then its worktree goes, and its branch
   *  if git agrees it is merged; a conflict leaves both, and the folder as it was. */
  async merge(run: Run, stepId: string): Promise<Run> {
    const { run: now, step } = await this.find(run, stepId);
    if (!now.base || !step.branch || step.merged) return now;
    const tip = (await git(now.folder, ["rev-parse", step.branch])).out.trim();
    const line = await mergeBranch(now.folder, now.base, step.branch);
    const left = line ? "" : await removeWorktree(now.folder, step.worktree, step.branch);
    return this.add(run.id, { kind: "merged", step: step.id, ok: !line, line, ...(tip ? { tip } : {}), ...(left ? { left } : {}) });
  }

  /** Every done step that is not merged yet, in the plan's order; a conflict does not stop the others. */
  async mergeAll(run: Run): Promise<Run> {
    let now = await this.now(run);
    for (const s of now.steps) if (s.state === "done" && !s.merged && !s.leaves && s.branch) now = await this.merge(now, s.id); // a push went where it went
    return now;
  }

  /** The whole goal's check, once, in the folder. */
  async checkGoal(run: Run): Promise<Run> {
    if (!run.check) return run;
    await this.add(run.id, { kind: "goal", ok: null, line: "" });
    const r = await runCheck(run.check, run.folder);
    return this.add(run.id, { kind: "goal", ok: r.ok, line: r.line });
  }

  dispose(): void {
    this.closing.dispose();
    this.exiting?.dispose();
    for (const t of this.looking.values()) clearTimeout(t);
    this.looking.clear();
    for (const w of this.watching.values()) w.dispose();
    this.watching.clear();
  }
}
