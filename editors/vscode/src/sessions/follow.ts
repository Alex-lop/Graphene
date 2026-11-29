// One session followed as it grows: its file, and beside it the transcripts of the subagents it launched: a Claude
// Code session's in <session id>/subagents/agent-<id>.jsonl (a workflow's under workflows/<run>/), a Cursor
// session's in <id>/subagents/<subagent id>.jsonl in its own folder <id>/. Each
// file is read once and then only for what is new (tail.ts), every line into the one model (model.ts). It
// never throws: a file that cannot be read says so in the model's `error`. Node's file system only.
import { readdir, readFile, stat } from "node:fs/promises";
import * as path from "node:path";
import { obj, str, type Ev } from "./events.ts";
import { readerOf, type Found, type Reader } from "./find.ts";
import { empty, fold, reset, RUN_OVER, sideOf, type AgentMeta, type Model } from "./model.ts";
import { Tail } from "./tail.ts";

/** A subagent's transcript beside its session: its id, the workflow run it belongs to. `done`: its note need not be
 *  read again (it says the agent finished, the agent ended, or there is none). */
interface SideFile { id: string; file: string; run: string; tail: Tail; done: boolean; tries: number; line: Reader["line"] }

/** An agent's note (agent-<id>.meta.json), as written by Claude Code 2.1.332: every field optional. */
export function metaOf(raw: unknown): AgentMeta {
  const o = obj(raw);
  return { type: str(o.agentType), description: str(o.description), model: str(o.model), effort: str(o.effort), background: o.requestShape === "background",
           finished: o.finished === true, parent: str(o.parentAgentId), call: str(o.toolUseId) };
}

export class Follow {
  readonly found: Found;
  readonly model: Model;
  private readonly reader: Reader;
  private readonly tail: Tail;
  private readonly sides = new Map<string, SideFile>();
  /** A workflow run's own record (<session>/workflows/<run>.json), read again only when it is written again. */
  private readonly runs = new Map<string, { mtime: number; status: string }>();
  private reading: Promise<boolean> | null = null;

  constructor(found: Found) {
    this.found = found;
    this.reader = readerOf(found.agent);
    this.model = empty(found.agent, found.file, found.id);
    this.model.cwd = found.cwd;
    this.tail = new Tail(found.file);
  }

  /** Read what is new. True when something was: the page is drawn again only then. One read at a time. */
  read(): Promise<boolean> {
    return this.reading ??= this.next().finally(() => { this.reading = null; });
  }

  private async next(): Promise<boolean> {
    const m = this.model;
    let changed = await this.take(this.tail, "");
    try { m.touched = (await stat(this.found.file)).mtimeMs; } catch { /* gone: its read says so */ }
    if (this.found.agent === "codex") return changed; // Codex writes no subagent a file of its own
    for (const s of await this.subagents()) {
      if (await this.take(s.tail, s.id, s)) changed = true;
      const side = sideOf(m, s.id); // after the read: a file read again from its start has a thread made anew
      if (!side.file) { side.run = s.run; side.file = s.file; changed = true; }
      if (s.done) continue;
      // while it may still be at work: when its file was last written, and its own note beside it, which says the
      // call that launched it and, once it is over, that it finished
      try { const t = (await stat(s.file)).mtimeMs; if (t !== side.touched) { side.touched = t; changed = true; } } catch { /* gone */ }
      if (this.found.agent === "cursor") continue; // Cursor writes no note beside it: its file's last write is its only clock
      try {
        const meta = metaOf(JSON.parse(await readFile(s.file.replace(/\.jsonl$/, ".meta.json"), "utf8")));
        if (JSON.stringify(meta) !== JSON.stringify(side.meta)) { side.meta = meta; side.call ||= meta.call; changed = true; }
      } catch { s.tries++; } // not written yet, or an older version that writes none
      // ponytail: an agent that never ends nor finishes (killed) has its note read each time; cheap, it is a few hundred bytes
      s.done = side.meta?.finished === true || side.ended || (!side.meta && s.tries >= 5);
    }
    // a workflow's run, until its record says it is over: completed, or killed or failed with an agent cut off
    for (const w of m.subs) {
      const run = str(w.call.more.runId);
      if (w.kind !== "workflow" || !/^[\w-]+$/.test(run) || RUN_OVER.includes(w.status)) continue;
      const file = path.join(this.found.file.replace(/\.jsonl$/, ""), "workflows", `${run}.json`);
      try {
        const t = (await stat(file)).mtimeMs;
        // ponytail: the record is 120 to 150 KB and parsed whole for its status, once a write while the run is on
        if (t !== this.runs.get(run)?.mtime) this.runs.set(run, { mtime: t, status: str(obj(JSON.parse(await readFile(file, "utf8"))).status) });
      } catch { continue; } // not written yet, or caught mid-write: read again next time
      const status = this.runs.get(run)?.status ?? "";
      if (status !== w.status) { w.status = status; changed = true; }
    }
    return changed;
  }

  /** A file's new lines into the model. A subagent's lines are its thread's whatever they say of themselves. */
  private async take(tail: Tail, side: string, file?: SideFile): Promise<boolean> {
    const m = this.model;
    let resets = tail.resets;
    // a file that was rewritten is read from its start: what was read of it before is forgotten first, or its
    // requests would be drawn twice. The session's own file takes its subagents' with it: they are read again too
    const again = () => {
      resets = tail.resets;
      if (side) {
        // its thread, its calls and its counted replies go, and its note is read again
        m.sides.delete(side);
        for (const [id, c] of m.calls) if (c.side === side) m.calls.delete(id);
        for (const k of m.counted.keys()) if (k.startsWith(`${side}:`)) m.counted.delete(k);
        if (file) { file.done = false; file.tries = 0; }
        return;
      }
      reset(m);
      this.sides.clear();
    };
    const r = await tail.read((line) => {
      if (tail.resets !== resets) again();
      let evs: Ev[];
      try { evs = (file?.line ?? this.reader.line)(line); } catch { return; } // a line it does not understand takes nothing down
      for (const ev of evs) {
        if (side && ev.k !== "meta" && ev.k !== "result") ev.side = side;
        if (side && ev.k === "meta") continue; // the session is its own file's, not a subagent's
        try { fold(m, ev); } catch { /* as above */ }
      }
    });
    if (tail.resets !== resets) again(); // rewritten to nothing: no line came to say so
    const said = !side && r.error !== m.error; // the session's own file: said, and unsaid once it reads again
    if (said) m.error = r.error;
    return r.n > 0 || r.reset || said;
  }

  /** The subagent transcripts beside the session, the ones seen before and any new. */
  private async subagents(): Promise<SideFile[]> {
    const cursor = this.found.agent === "cursor";
    const dir = cursor ? path.join(path.dirname(this.found.file), "subagents") : path.join(this.found.file.replace(/\.jsonl$/, ""), "subagents");
    const found: { id: string; file: string; run: string }[] = [];
    const add = (file: string, run: string) => {
      const id = (cursor ? /^(.+)\.jsonl$/ : /^agent-(.+)\.jsonl$/).exec(path.basename(file))?.[1];
      if (id && !this.sides.has(id)) found.push({ id, file, run });
    };
    try {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        if (e.isFile()) add(path.join(dir, e.name), "");
        if (!e.isDirectory() || e.name !== "workflows") continue;
        for (const run of await readdir(path.join(dir, e.name), { withFileTypes: true })) {
          if (!run.isDirectory()) continue;
          for (const f of await readdir(path.join(dir, e.name, run.name))) add(path.join(dir, e.name, run.name, f), run.name);
        }
      }
    } catch { /* no subagents yet */ }
    // new files in the order they were made, not readdir's (their names): two agents sent the same words in the same
    // minute (Cursor stamps no finer) are matched to their calls in this order (model.ts `sidesOf`)
    const born = new Map(await Promise.all(found.map(async (f) => [f.id, (await stat(f.file).catch(() => null))?.birthtimeMs ?? 0] as const)));
    for (const { id, file, run } of found.sort((a, b) => born.get(a.id)! - born.get(b.id)!)) // each file its own reader: Cursor's keeps a question open until the same file's next line
      this.sides.set(id, { id, file, run, tail: new Tail(file), done: false, tries: 0, line: readerOf(this.found.agent).line });
    return [...this.sides.values()];
  }
}
