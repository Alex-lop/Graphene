// A card's terminal, in the editor. If the session runs in one of the editor's own terminals, that one (the
// running agent's record of itself names its process, and the process tree says which terminal is above it).
// Otherwise a view of its transcript's tail that reads like a terminal, followed as the file grows: a
// pseudoterminal that only prints. And for a session nothing has open, a new terminal that takes it up again.
// Nothing typed in the view reaches an agent, and nothing here writes to a session's file.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, readlink } from "node:fs";
import { open, rm, type FileHandle } from "node:fs/promises";
import * as path from "node:path";
import { createInterface } from "node:readline";
import * as vscode from "vscode";
import type { Ev } from "./events.ts";
import { forkLine } from "./fork.ts";
import { readerOf, type Found } from "./find.ts";
import { Tail } from "./tail.ts";
import { ancestors, commandsOf, dim, parents, resumeLine, runs, safe, Term, trim } from "./term.ts";
import { claudeSetting } from "../runs/planner.ts";

/** Claude Code as a run starts it: `graphene.runs.claude`, else `command claude`. */
const claudeLine = (): string => claudeSetting(vscode.workspace.getConfiguration("graphene").get<string>("runs.claude", "claude")).line;

/** Every process, its parent and its command line, as `ps` lists them; none where there is no `ps` (Windows), or
 *  it fails. */
export function processes(): Promise<{ parent: Map<number, number>; command: Map<number, string> }> {
  return new Promise((resolve) => {
    execFile("ps", ["-axo", "pid=,ppid=,command="], { maxBuffer: 16 << 20, timeout: 5000 }, (err, out) =>
      resolve(err ? { parent: new Map(), command: new Map() } : { parent: parents(String(out)), command: commandsOf(String(out)) }));
  });
}

/** The editor's own terminal a process runs in: the one whose shell is above it. A terminal that never says its
 *  process (one that failed to start) is passed over after a second, not waited on. */
export async function terminalOf(pid: number): Promise<vscode.Terminal | undefined> {
  const above = new Set(ancestors(pid, (await processes()).parent));
  for (const t of vscode.window.terminals) {
    const shell = await Promise.race([t.processId, new Promise<undefined>((r) => setTimeout(() => r(undefined), 1000))]);
    if (shell && above.has(shell)) return t;
  }
  return undefined;
}

/** Where a process is working: /proc on Linux, `lsof` on macOS; "" where neither says. */
function cwdOf(pid: number): Promise<string> {
  return new Promise((resolve) => {
    readlink(`/proc/${pid}/cwd`, (err, link) => {
      if (!err) return resolve(link);
      execFile("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { timeout: 3000 }, (e, out) => resolve(e ? "" : /^n(.+)$/m.exec(String(out))?.[1] ?? ""));
    });
  });
}

/** Whether a Codex that is running may have this session open: one whose command line names its id, or one that
 *  works in its folder (or will not say where). Codex keeps no record of which session a process has, so this is
 *  what there is to go by, and it errs toward yes. */
export async function codexMayHave(id: string, cwd: string): Promise<boolean> {
  const { command } = await processes();
  for (const [pid, line] of command) {
    if (pid === process.pid || !runs(line, "codex")) continue;
    if (line.includes(id)) return true;
    const at = await cwdOf(pid);
    if (!at || at === cwd) return true;
  }
  return false;
}

/** The lines kept of a transcript read for the first time: its tail. */
const KEPT = 400;

/** A transcript's tail, printed as its terminal would have shown it and followed as it grows. It takes no input
 *  but `q` and Ctrl+C, which close it. An agent's view (`side` null: its own file, every line of which is its
 *  thread's) keeps its prompt whole at the top, and waits for a file that is not there yet: `where` names it once
 *  it is (an agent's transcript is written after its card is drawn). */
class TailView implements vscode.Pseudoterminal {
  private readonly writer = new vscode.EventEmitter<string>();
  private readonly closer = new vscode.EventEmitter<void>();
  readonly onDidWrite = this.writer.event;
  readonly onDidClose = this.closer.event;
  private timer: NodeJS.Timeout | undefined;
  private first = true;
  private resets = 0;
  private tail: Tail | null = null;
  private term: Term;
  private readonly cwd: string;
  private readonly side: string | null;
  private readonly line: (line: string) => Ev[];
  private readonly what: string;
  private readonly where: () => string;

  constructor(where: () => string, found: Found, what: string, side: string | null) {
    this.where = where;
    this.cwd = found.cwd;
    this.side = side;
    this.term = this.fresh();
    this.line = readerOf(found.agent).line;
    this.what = what;
  }

  private fresh() { return new Term(this.cwd, this.side, this.side === null); }

  open() {
    this.print([dim(`Graphene: ${this.what}, read from its file as it grows. Nothing typed here reaches the agent; q closes this view.`), ""]);
    void this.read();
    this.timer = setInterval(() => void this.read(), 1000);
  }

  close() { clearInterval(this.timer); }

  handleInput(data: string) { if (data === "q" || data === "\x03") { this.close(); this.closer.fire(); } }

  private print(lines: string[]) { if (lines.length) this.writer.fire(`${lines.join("\r\n")}\r\n`); }

  private async read() {
    if (!this.tail) {
      const file = this.where();
      if (!file) { if (this.first) this.print([dim("— its transcript is not written yet: it shows here once it is —"), ""]); this.first = false; return; }
      this.tail = new Tail(file);
      this.first = true;
    }
    let lines: string[] = [], cut = 0, at = 0; // `at`: the lines kept at the top on a first read, an agent's prompt
    const r = await this.tail.read((line) => {
      // rewritten under the view: read from its start, as a transcript opened for the first time
      if (this.tail!.resets !== this.resets) { this.resets = this.tail!.resets; this.first = true; this.term = this.fresh(); lines = [dim("— the transcript was rewritten: from its start —"), ""]; cut = 0; at = 0; }
      let evs: Ev[];
      try { evs = this.line(line); } catch { return; }
      for (const ev of evs) {
        const was = this.term.pinned;
        try { lines.push(...this.term.feed(ev)); } catch { /* a line it does not understand */ }
        if (!was && this.term.pinned && this.first) at = lines.length;
      }
      // read for the first time, only its tail is kept: a long session is megabytes of lines nobody scrolls through
      if (this.first && lines.length > at + 2 * KEPT) { const t = trim(lines, at, KEPT); lines = t.lines; cut += t.cut; }
    });
    if (this.first) { const t = trim(lines, at, KEPT); lines = t.lines; cut += t.cut; }
    if (r.error && this.first) lines.push(dim(safe(r.error)));
    if (cut) lines.splice(at, 0, dim(`… ${cut} earlier lines are in ${safe(this.tail.file)}`), "");
    this.first = false;
    this.print(lines);
  }
}

export class Terminals {
  private readonly views = new Map<string, vscode.Terminal>(); // a transcript's file (or a card's, before it has one) -> its view

  /** The view of a transcript's tail, the one that is there already where there is one. `side`: "" for the
   *  session's own file, null for a subagent's own. `key`: what the view is kept under; `where`: its file, "" while
   *  it is not written yet. */
  tailOf(key: string, where: () => string, found: Found, title: string, what: string, side: string | null): vscode.Terminal {
    const have = this.views.get(key);
    if (have && have.exitStatus === undefined && vscode.window.terminals.includes(have)) return have;
    const name = `◆ ${safe(title.length > 24 ? `${title.slice(0, 23)}…` : title)}`;
    const term = vscode.window.createTerminal({ name, pty: new TailView(where, found, what, side), iconPath: new vscode.ThemeIcon("type-hierarchy-sub") });
    this.views.set(key, term);
    return term;
  }

  /** A session's own terminal, where Graphene started it there (a run's step): what its card opens. */
  private readonly steps = new Map<string, vscode.Terminal>(); // a session's id -> its terminal
  step(session: string, term: vscode.Terminal) { this.steps.set(session, term); }
  stepOf(session: string): vscode.Terminal | undefined {
    const t = this.steps.get(session);
    return t && t.exitStatus === undefined && vscode.window.terminals.includes(t) ? t : undefined;
  }

  /** A new terminal in the session's folder that takes it up again: `claude --resume <id>`, `codex resume <id>`.
   *  The caller has made sure nothing has the session open. */
  resume(found: Found): vscode.Terminal | undefined {
    // resumed here already, and that terminal is still there: shown, never a second writer beside it
    const was = this.resumed.get(found.file);
    if (was && was.exitStatus === undefined && vscode.window.terminals.includes(was)) { was.show(); return was; }
    const line = resumeLine(found.agent, found.id, claudeLine());
    if (!line) return undefined;
    const term = vscode.window.createTerminal({ name: found.agent === "codex" ? "codex resume" : "claude --resume", cwd: found.cwd });
    this.resumed.set(found.file, term);
    term.show();
    term.sendText(line, true);
    return term;
  }
  private readonly resumed = new Map<string, vscode.Terminal>(); // a session's file -> the terminal it was resumed in

  /** Talk to this agent: its transcript copied into a new session beside its own (a fresh id, a file that was not
   *  there: never one written over), taken up by `claude --resume` in a terminal in the session's folder. The
   *  terminal that is there already for that agent, if any, is shown instead. `file`: the new session's, "" for none;
   *  `no`: what stopped it. */
  async talk(agent: string, found: Found, title: string): Promise<{ file: string; no: string }> {
    const was = this.talks.get(agent);
    if (was && was.exitStatus === undefined && vscode.window.terminals.includes(was)) { was.show(); return { file: "", no: "" }; }
    const id = randomUUID(), file = path.join(path.dirname(found.file), `${id}.jsonl`);
    // a line at a time, read and written: an agent's transcript can be tens of megabytes. The file is made by its
    // first line (a transcript with none makes none), and a copy that stopped half way is taken away
    let out: FileHandle | null = null, chunk = "";
    try {
      for await (const line of createInterface({ input: createReadStream(agent, "utf8"), crlfDelay: Infinity })) {
        const copy = forkLine(line, id);
        if (copy === null) continue;
        out ??= await open(file, "wx", 0o600); // never over a file; only its owner reads it, as Claude Code's own
        chunk += `${copy}\n`;
        if (chunk.length > 1 << 20) { await out.write(chunk); chunk = ""; }
      }
      if (out) await out.write(chunk);
    } catch (e) {
      if (out) { await out.close(); out = null; await rm(file, { force: true }); }
      throw e;
    } finally { await out?.close(); }
    if (!out) return { file: "", no: "This agent's transcript has nothing to talk to yet." };
    const term = vscode.window.createTerminal({ name: `Talk: ${safe(title.length > 24 ? `${title.slice(0, 23)}…` : title)}`, cwd: found.cwd, iconPath: new vscode.ThemeIcon("comment-discussion") });
    this.talks.set(agent, term);
    term.show();
    term.sendText(resumeLine("claude", id, claudeLine()), true);
    return { file, no: "" };
  }
  private readonly talks = new Map<string, vscode.Terminal>(); // an agent's transcript -> the terminal it is talked to in
}
