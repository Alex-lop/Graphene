// A session as the snapshot the graph already draws (state.ts `State`): a handful of cards at the level a
// person thinks at. A card a request the person made, titled from their words, and after it what the agent
// wrote for itself while answering it, the first of these that it has: its own task list, or the plan it put
// to the person; else the subagents and workflows it launched, fanning out from the request. A tool call is
// never a card: it is the activity inside one.
// Pure: sessions in, a snapshot out.
import * as path from "node:path";
import { cutWhole } from "../graph/marks.ts";
import { agentName } from "../graph/words.ts";
import { parseState, tokensOf, type Card, type GitFacts, type Receipt, type Sent, type SessionInfo, type State, type Totals, type Word } from "../state.ts";
import { COMMAND, str, SUBAGENT, WORKFLOW, WRITES, type Raw } from "./events.ts";
import { addSpend, sidesOf, spent, subOver, type Call, type Model, type Side, type Spend, type Todo, type Turn } from "./model.ts";
import { commitsOf, pushes, saidMade } from "./commits.ts";
import { receipt, shared } from "./receipt.ts";

export type Status = SessionInfo["status"];
/** What the agent's own record of its process says while it runs (find.ts `procs`): `busy` or `idle`; `gone` once
 *  a process that was seen has ended (the hub says so). */
export interface Live { status: string }

/** A request under way that wrote nothing for this long is no longer called working, unless a tool call is
 *  still out (a test run, a subagent), which may be quiet for longer. With no record of its process to ask,
 *  this is all there is to go by. */
export const QUIET = 120_000, OUT = 30 * 60_000;
/** The tools that stop and wait for the person: a call of one with no answer yet is proof the session needs them. */
const ASKS: readonly string[] = ["AskUserQuestion", "ExitPlanMode"];
/** The requests drawn as cards, the newest: the ones before them are one card, `12 earlier requests`. */
export const SHOWN = 8;
/** The agents drawn under one card: past these, the rest are one card that says how many and names them. */
export const FAN = 8;

/** The groups of commits drawn as cards, the newest: the older ones of a request are one card that folds them. */
export const GROUPS = 6;

/** One commit of the session's, from a `git commit` in its own thread or an agent's. `call`: the command that made
 *  it; `amended`: how many amends and fixups it took after. */
export interface Commit { subject: string; at: string; call: Call | null; amended: number; gone: boolean }
/** Commits that went out together: a review closes a group (an agent sent a commit's hash, which reads what just
 *  landed), in a request that has none a push does, and so does the end of the request they were made in. */
export interface Group { turn: number; commits: Commit[]; pushed: boolean; from: string; to: string }

/** A word that looks like a commit's hash: hex, with a digit and a letter in it. */
// ponytail: a prompt that names any other such word (a uuid's part) counts as a review; read the shas git printed if that misleads
const HASH = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/;

/** A session's commits as groups, oldest first. A command that failed made none, unless git's own words say it did;
 *  an amend or a fixup is the commit before it, said again; a commit in another folder is not the session's. `log`:
 *  git's log since the session was first seen, where it was read: a commit in it that no call made (a script's, an
 *  agent's in a shell) joins in its time, and a call's commit made after `since` (when the session was first seen,
 *  where the log begins) that is not in it was reset or rebased away since: of one made before, the log says nothing. */
export function groups(m: Model, log?: readonly { sha: string; at: string; subject: string }[], since = ""): Group[] {
  const calls = [...m.calls.values()].filter((c) => c.name === COMMAND && c.done).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const turnAt = (at: string) => m.turns.filter((t) => t.at <= at).at(-1)?.n ?? m.turns[0]?.n ?? 0;
  const runs = calls.map((c) => {
    const said = saidMade(c.out), made = c.exit === 0 || said.length ? commitsOf(str(c.input.command), m.cwd) : [];
    return { c, made: made.map((x, i) => ({ ...x, subject: x.subject || said[i]?.subject || "" })), push: c.exit === 0 && pushes(str(c.input.command)) };
  });
  const mine = new Set(runs.flatMap((r) => r.made.map((x) => x.subject))), logged = new Set(log?.map((x) => x.subject));
  const theirs = (log ?? []).filter((x) => x.at && !mine.has(x.subject));
  // a request that sends its commits to an agent to review is cut by those launches, the pieces it reviews them by;
  // its pushes then go out with more than one piece (a piece's fixes and the next one's landing) and cut nothing
  const reviews = m.subs.filter((x) => HASH.test(str(x.call.input.prompt))).map((x) => ({ turn: x.turn, at: x.call.at }));
  const reviewed = new Set(reviews.map((x) => x.turn));
  const out: Group[] = [], state = { open: null as Group | null };
  const add = (n: number, c: Commit) => {
    let g = state.open;
    if (g && reviews.some((x) => x.turn === g!.turn && x.at > g!.to && x.at <= c.at)) { out.push(g); g = state.open = null; }
    if (!g || g.turn !== n) { if (g) out.push(g); g = state.open = { turn: n, commits: [], pushed: false, from: "", to: "" }; }
    g.commits.push(c);
    g.to = c.at;
  };
  const upTo = (when: string) => { while (theirs.length && theirs[0]!.at <= when) { const x = theirs.shift()!; add(turnAt(x.at), { subject: x.subject, at: x.at, call: null, amended: 0, gone: false }); } };
  for (const { c, made, push } of runs) {
    const when = c.endAt || c.at, gone = (subject: string) => Boolean(log) && Boolean(subject) && when > since && !logged.has(subject);
    upTo(when);
    for (const x of made) {
      const last = state.open?.commits.at(-1) ?? out.at(-1)?.commits.at(-1); // an amend after a push (then a force-push) changes the pushed one
      if (x.amend) { if (last) { last.amended++; if (x.subject && !/^(fixup|squash|amend)!/.test(x.subject)) Object.assign(last, { subject: x.subject, gone: gone(x.subject) }); } continue; }
      add(turnAt(c.at), { subject: x.subject || "a commit", at: when, call: c, amended: 0, gone: gone(x.subject) });
    }
    if (push && state.open) { state.open.pushed = true; if (!reviewed.has(state.open.turn)) { out.push(state.open); state.open = null; } }
  }
  upTo("\uffff");
  if (state.open) out.push(state.open);
  // what the session ran for a group: from the group before it to its last commit
  out.forEach((g, i) => { g.from = i ? out[i - 1]!.to : ""; });
  return out;
}

/** Commits this close to the one before them are one landing, however many commands made them. */
export const LANDING = 5 * 60_000;

/** The commit a group is titled by, as the work it went out for: of its largest landing (commits made `LANDING`
 *  apart or less), the first of the command that made the most of them, the earlier on a tie; a fix made alone
 *  before or after it is not what the group is. */
export function lead(cs: readonly Commit[]): Commit {
  const landings: Commit[][] = [];
  for (const c of cs) { const l = landings.at(-1); if (l && ms(c.at) - ms(l.at(-1)!.at) <= LANDING) l.push(c); else landings.push([c]); }
  const largest = (ls: Commit[][]) => ls.reduce((a, b) => (b.length > a.length ? b : a));
  const by = new Map<Call | null, Commit[]>();
  for (const c of largest(landings)) { const l = by.get(c.call); if (l) l.push(c); else by.set(c.call, [c]); } // git's own, with no call: one command
  return largest([...by.values()])[0]!;
}

const ms = (iso: string): number => { const t = Date.parse(iso); return Number.isFinite(t) ? t : 0; };

/** What the session is doing: `needs you` only when its file proves it (a question or a plan it put to the
 *  person, unanswered), `working` while a request is under way and something says it still runs, else `idle`. */
export function status(m: Model, now: number, live?: Live | null): Status {
  const t = m.turns.at(-1);
  if (!t) return "idle";
  const quiet = now - Math.max(ms(m.last), m.touched); // its last line read, or its file's last write of any line
  // a subagent or a workflow the request left running behind it: the request is over, the work is not
  const behind = m.subs.some((s) => s.turn === t.n && !subOver(m, s));
  if (t.ended) return behind && quiet < OUT ? "working" : "idle";
  // its process was seen running and is gone (killed, its terminal closed): whatever it left open, nobody is there
  if (live?.status === "gone") return "idle";
  // it asked, and something says it is still there to be answered: its process, or a line written not long ago
  if (t.calls.some((c) => !c.done && ASKS.includes(c.name))) return live || quiet < OUT ? "needs you" : "idle";
  if (live) return live.status === "idle" ? "idle" : "working";
  return quiet < QUIET || (quiet < OUT && (behind || t.calls.some((c) => !c.done))) ? "working" : "idle";
}

/** A path as a person reads it: from the session's folder when it is inside it. */
export function rel(file: string, cwd: string): string {
  if (!file || !cwd || !path.isAbsolute(file)) return file;
  const r = path.relative(cwd, file);
  return r && !r.startsWith("..") && !path.isAbsolute(r) ? r.split(path.sep).join("/") : file;
}

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

/** A tool call in a line, as a terminal would say it: the command, the file, what was searched for. */
export function doing(c: Call, cwd: string): string {
  const i = c.input, file = rel(str(i.file_path) || str(i.notebook_path), cwd);
  if (c.name === COMMAND) return `$ ${oneLine(str(i.command))}`;
  if (WRITES.includes(c.name)) return `${c.name === "Write" ? "write" : "edit"} ${file}`;
  if (c.name === "Read") return `read ${file}`;
  if (c.name === "Grep" || c.name === "Glob") return `search ${oneLine(str(i.pattern))}`;
  if (SUBAGENT.includes(c.name)) return `subagent: ${oneLine(str(i.description))}`;
  if (c.name === WORKFLOW) return "workflow";
  if (c.name.startsWith("mcp__")) return c.name.split("__").slice(1).join(" ");
  return c.name;
}

/** A card's title, from the person's words: their first line that says something, without its markup, cut at
 *  a word. */
export function titleOf(text: string, n = 72): string {
  // a heading's, a quote's or a list's mark goes; a code fence's line is not words
  const line = text.split(/\r?\n/).filter((l) => !/^\s*```/.test(l)).map((l) => l.replace(/^[#>*\-\s]+/, "").trim()).find((l) => /\p{L}|\p{N}/u.test(l)) ?? "";
  return cutWhole(oneLine(line), n);
}

/** A plan's steps, out of the text ExitPlanMode carried: its numbered items, else its second-level headings.
 *  Fewer than two is no plan to draw. */
export function planSteps(plan: string): string[] {
  const lines = plan.split(/\r?\n/);
  const numbered = lines.map((l) => /^\s{0,3}\d+[.)]\s+(.+)/.exec(l)?.[1] ?? "").filter(Boolean);
  const heads = lines.map((l) => /^#{2,3}\s+(.+)/.exec(l)?.[1] ?? "").filter(Boolean);
  const steps = numbered.length >= 2 ? numbered : heads;
  return steps.length >= 2 ? steps.slice(0, 12).map((s) => titleOf(s)) : [];
}

type RawTask = Raw & { id: string };
type Drawn = { tasks: RawTask[]; edges: [string, string, string][] };

/** The last few things a card's calls did, oldest first, for its Activity. */
const tailOf = (calls: readonly Call[], cwd: string, n = 8): string[] => calls.slice(-n).map((c) => `${doing(c, cwd)}${c.done && c.error ? "  (failed)" : ""}`);

/** What a card is doing now, in one line: the call still out, else its last one; over, the agent's last words. */
function line(calls: readonly Call[], said: readonly string[], over: boolean, cwd: string): string {
  const last = over ? undefined : calls.filter((c) => !c.done).at(-1) ?? calls.at(-1);
  if (last) return doing(last, cwd);
  return titleOf(said.at(-1) ?? "", 160) || (calls.length ? doing(calls.at(-1)!, cwd) : "");
}

/** One session's cards and the lines between them. `band`: the sub-goal they stand under, when the page draws
 *  more than one session. */
export function cards(m: Model, st: Status, now: number, band: string | null, git: GitFacts | null = null): Drawn {
  // the end of a session's id, not its start: Codex's begins with the time, which two sessions a minute apart share
  const key = m.id.slice(-12) || "session", id = (k: string) => `${key}/${k}`;
  const who = agentName(m.agent);
  // Cursor's lines have no time but a request's minute: its file's last write is when it was last heard from
  const heard = m.agent === "cursor" ? m.touched : ms(m.last), idle = heard ? Math.max(0, Math.round((now - heard) / 1000)) : null;
  // a card still under way says what the session says: working, needs you (a diamond, as a task that asks), or idle
  const under = (): { state: Word; needs_you: boolean; says: string } =>
    st === "working" ? { state: "running", needs_you: false, says: "working" }
      : st === "needs you" ? { state: "running", needs_you: true, says: "needs you" } : { state: "waiting", needs_you: false, says: "idle" };
  const base = (k: string, title: string, full: string, kind: Card["kind"], side = ""): RawTask => ({
    id: id(k), title, full, parent: band, agent: who, model: m.model, scope: [], needs: [], check: null,
    card: { session: m.id, kind, says: "", side, receipt: null, sent: null, usage: null, usd: null, began: "", ended: "" },
  });
  /** Its tokens, its cost and when it ran, from the thread that spent them. */
  const spend = (t: RawTask, x: Spend, began: string, ended: string) => {
    Object.assign(t.card as Card, { usage: x.n ? { ...x.usage } : null, usd: x.n ? x.usd : null, began, ended });
    return t;
  };
  /** What a card did, after the fact: its receipt, and the files of it for the card's chip. */
  const did = (t: RawTask, calls: readonly Call[]) => {
    const r = receipt(calls, m.cwd);
    (t.card as Card).receipt = r;
    t.changed = r.changed.map((c) => c.file);
    return t;
  };
  const say = (t: RawTask, s: { state: Word; needs_you?: boolean; says: string }) => {
    Object.assign(t, { state: s.state, needs_you: s.needs_you === true, idle: s.state === "running" ? idle : null });
    (t.card as Card).says = s.says;
    return t;
  };
  const tasks: RawTask[] = [], edges: Drawn["edges"] = [];
  // the session's commits, a card a group: the newest `GROUPS`, the older ones of a request folded into one card
  const all = groups(m, git?.compared ? git.log : undefined, git?.since), newest = new Set(all.slice(-GROUPS));
  const ran = [...m.calls.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  /** A card for commits that went together: titled by its lead (`lead`), its files and checks what was run for them
   *  since the group before it, its commits listed whole in its `full` and the last of them in its Activity. */
  const commitCard = (k: string, gs: readonly Group[], folded: boolean): RawTask => {
    const cs = gs.flatMap((g) => g.commits), from = gs[0]!.from, to = gs.at(-1)!.to, n = cs.length;
    const title = folded ? `${gs.length} earlier ${gs.every((g) => g.pushed) ? "pushes" : "groups"} · ${n} commits` : titleOf(lead(cs).subject); // two or more
    const full = cs.map((c) => `${c.subject}${c.amended ? `  (amended ${c.amended > 1 ? `${c.amended} times` : "once"})` : ""}${c.gone ? "  (no longer in git's log: reset or rebased away)" : ""}${c.call ? "" : "  (in git's log, by no command of the session's)"}`).join("\n");
    const t = did(base(k, title, full, "commit"), ran.filter((c) => c.at > from && c.at <= to));
    const pushed = gs.every((g) => g.pushed);
    Object.assign(t, { agent: "commit", tail: cs.slice(-8).map((c) => c.subject), note: folded ? titleOf(cs.at(-1)!.subject, 160) : `${n} commit${n > 1 ? "s" : ""}` });
    spend(t, spent(), cs[0]!.call?.at ?? cs[0]!.at, to);
    return say(t, { state: "done", says: pushed ? "pushed" : "committed" });
  };

  // every agent the session launched is a card under the card that launched it: the task in progress then, else
  // the request; a workflow's agents under the workflow's. An agent whose launch is not in the file (an agent of an
  // agent, a call cut off by a compaction) goes under its parent agent, else the request it ran in. More than `FAN`
  // under one card and the rest fold into one: folded, never lost
  interface Kid { task: RawTask; over: boolean; kids: Kid[] }
  const turns = m.turns.filter((t) => t.text || t.calls.length), shown = turns.slice(-SHOWN), before = turns.slice(0, -SHOWN);
  const claimed = new Set(m.subs.flatMap((s) => sidesOf(m, s)).map((x) => x.id));
  const nested = new Map<string, Side[]>(), loose = new Map<number, Side[]>();
  const push = <K, V>(map: Map<K, V[]>, k: K, v: V) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };
  // an agent's parent, where its note names one that is here and the line of parents ends (notes that name each
  // other would draw nothing, and never end)
  const parentOf = (x: Side): string => {
    const p = x.meta?.parent ?? "";
    if (!p || !m.sides.has(p)) return "";
    for (let y = m.sides.get(p), n = 0; y; y = m.sides.get(y.meta?.parent ?? ""), n++) if (y === x || n > 16) return "";
    return p;
  };
  for (const x of [...m.sides.values()].filter((x) => !claimed.has(x.id)).sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0))) {
    const parent = parentOf(x);
    if (parent) push(nested, parent, x);
    else push(loose, (turns.filter((t) => !x.first || t.at <= x.first).at(-1) ?? turns[0])?.n ?? 0, x);
  }
  const writing = (x: Side) => { const q = now - Math.max(ms(x.last), x.touched); return q < QUIET || (q < OUT && x.calls.some((c) => !c.done)); };
  // an agent is done by its own file: its handback, its note, its call's answer. Not over, its own file being written
  // says it works whatever the session says; neither says so plainly
  const agentSays = (sides: readonly Side[], over: boolean, failed: string): { state: Word; needs_you?: boolean; says: string } =>
    failed ? { state: "came back", says: failed } : over ? { state: "done", says: "done" }
      : sides.length ? (sides.some(writing) ? { state: "running", says: "working" } : { state: "waiting", says: "not finished, quiet" }) : under();
  const modelOf = (x: Side | undefined, call: Call | null) => str(call?.more.resolvedModel) || x?.model || x?.meta?.model || str(call?.input.model);
  /** One agent's card. `call`: the call that launched it, where the file has it. `failed`: what it says when it did
   *  not end well ("failed", "stopped"), else "". */
  const agent = (k: string, title: string, x: Side | undefined, call: Call | null, by: string, over: boolean, failed: string, type: string): Kid => {
    if (over && x?.stopped) failed ||= "stopped"; // cut off: its end was not its own
    const calls = x?.calls ?? [], returned = x?.returned || x?.said.at(-1) || (call?.done && call.more.isAsync !== true ? call.out : "");
    const sent: Sent = { prompt: str(call?.input.prompt) || x?.prompt || "", type, model: modelOf(x, call), effort: x?.meta?.effort || str(call?.input.effort),
                         background: x?.meta?.background === true || call?.more.isAsync === true, by, at: call?.at || x?.first || "", returned: over ? returned : "", file: x?.file ?? "" };
    const t = did(base(k, titleOf(title) || "subagent", sent.prompt || title, "subagent", x?.id ?? ""), calls);
    Object.assign(t, { agent: type || "subagent", model: sent.model, tail: tailOf(calls, m.cwd), note: (over && titleOf(returned, 160)) || line(calls, x?.said ?? [], over, m.cwd) });
    (t.card as Card).sent = sent;
    spend(t, x?.spend ?? spent(), sent.at, over && m.agent !== "cursor" ? x?.last || call?.endAt || "" : ""); // Cursor says no agent's end
    say(t, agentSays(x ? [x] : [], over, failed));
    const kids = (x && nested.get(x.id)) ?? [];
    return { task: t, over, kids: kids.map((y, i) => loner(`${k}a${i + 1}`, y, t.id as string)) };
  };
  /** An agent whose launch is not in the file: what its own file and note say. */
  const loner = (k: string, x: Side, by: string): Kid =>
    agent(k, x.meta?.description || x.prompt, x, x.call ? m.calls.get(x.call) ?? null : null, by, x.ended || x.meta?.finished === true, "", x.meta?.type || "subagent");
  /** What a request (or a task of its) launched, as cards. */
  const launched = (t: Turn, card: string, todos: ReadonlyMap<Todo, string>, over: boolean): [string, Kid][] => {
    const out: [string, Kid][] = [];
    m.subs.filter((s) => s.turn === t.n).forEach((s, i) => {
      const by = (s.todo && todos.get(s.todo)) || card, k = `r${t.n}s${i + 1}`, sides = sidesOf(m, s);
      // a workflow's run that was killed or failed says so, and so does each of its agents it cut off
      const done = subOver(m, s, over), failed = (s.call.done && s.call.error) || s.status === "failed" ? "failed" : s.status === "killed" ? "stopped" : "";
      if (s.kind === "subagent") {
        const x = sides[0];
        return void out.push([by, agent(k, s.title || x?.meta?.description || "", x, s.call, by, done, failed, s.type || x?.meta?.type || "")]);
      }
      // a workflow: its card, and its agents fanning out from it, each titled by its label
      const w = did(base(k, titleOf(s.title) || "workflow", s.title, "workflow"), sides.flatMap((x) => x.calls));
      Object.assign(w, { agent: "workflow", model: "", tail: tailOf(sides.flatMap((x) => x.calls), m.cwd), note: line(sides.flatMap((x) => x.calls), sides.at(-1)?.said ?? [], done, m.cwd) });
      // its tokens are its agents', on their cards; it ends with the last of them, not with its launch's answer
      spend(w, spent(), s.call.at, done ? sides.map((x) => x.last).sort().at(-1) || s.call.endAt : "");
      say(w, agentSays(sides, done, failed));
      const kids = sides.map((x, j) => {
        const ended = x.ended || x.meta?.finished === true;
        return agent(`${k}a${j + 1}`, x.meta?.description || x.prompt, x, null, w.id as string, done || ended, failed && !ended ? "stopped" : "", x.meta?.type || "workflow agent");
      });
      out.push([by, { task: w, over: done, kids }]);
    });
    (loose.get(t.n) ?? []).forEach((x, i) => out.push([card, loner(`r${t.n}o${i + 1}`, x, card)]));
    return out;
  };
  /** Cards under a card, in order; past `FAN`, the ones with no agents of their own fold into one. */
  const emit = (parent: string, list: readonly Kid[]) => {
    const leaves = list.filter((k) => !k.kids.length), room = Math.max(0, FAN - (list.length - leaves.length));
    const folded = list.length > FAN ? leaves.slice(room) : [];
    for (const k of list) {
      if (folded.includes(k)) continue;
      tasks.push(k.task);
      edges.push([parent, k.task.id, "needs"]);
      emit(k.task.id, k.kids);
    }
    if (!folded.length) return;
    const f = base(`${parent.slice(key.length + 1)}m`, `${folded.length} more agent${folded.length > 1 ? "s" : ""}`, folded.map((k) => k.task.title as string).join("\n"), "subagent");
    const all = folded.map((k) => k.task.card as Card), sum = spent();
    for (const c of all) if (c.usage) addSpend(sum, { n: 1, usage: c.usage, usd: c.usd });
    did(f, []);
    Object.assign(f, { agent: "subagent", tail: [], note: "" });
    spend(f, sum, "", "");
    const states = folded.map((k) => k.task.state);
    say(f, states.includes("running") ? { state: "running", says: "working" } : states.every((x) => x === "done") ? { state: "done", says: "done" } : { state: "waiting", says: "not finished" });
    tasks.push(f);
    edges.push([parent, f.id, "needs"]);
  };
  const group = (pairs: readonly [string, Kid][]) => {
    const by = new Map<string, Kid[]>();
    for (const [p, k] of pairs) push(by, p, k);
    for (const [p, l] of by) emit(p, l);
  };

  // a card a request, the newest `SHOWN`. What the agent wrote for itself in a request is drawn after it: its task
  // list, a card a task in the list's order; else the plan it put to the person, a card a step. Its agents fan out
  // from the card that launched them
  let prev: string[] = [];
  if (before.length) {
    const calls = before.flatMap((t) => t.calls);
    const c = base("earlier", `${before.length} earlier request${before.length > 1 ? "s" : ""}`, before.map((t) => titleOf(t.text)).filter(Boolean).join("\n"), "earlier");
    Object.assign(did(c, calls), { tail: [], note: titleOf(before[0]!.text, 160) });
    spend(c, before.reduce((sum, t) => addSpend(sum, t.spend), spent()), before[0]!.at, before.at(-1)!.endAt);
    tasks.push(say(c, { state: "done", says: "done" }));
    group(before.flatMap((t) => launched(t, c.id, new Map(), true)));
    prev = [c.id];
  }
  const last = turns.at(-1);
  for (const t of shown) {
    const over = t !== last || t.ended;
    const c = base(`r${t.n}`, titleOf(t.text) || "continued", t.text, "request");
    Object.assign(did(c, t.calls), { tail: tailOf(t.calls, m.cwd), note: line(t.calls, t.said, over, m.cwd) });
    (c.card as Card).sent = { prompt: t.text, type: "", model: m.model, effort: "", background: false, by: "", at: t.at, returned: over ? t.said.at(-1) ?? "" : "", file: m.file };
    spend(c, t.spend, t.at, over ? t.endAt || (m.agent === "cursor" ? "" : m.last) : ""); // Cursor says no request's end: no time for how long it took
    tasks.push(say(c, over ? { state: "done", says: t.stopped ? "interrupted" : "done" } : under()));
    for (const p of prev) edges.push([p, c.id, "needs"]);
    prev = [c.id];
    const steps = t.todos.length ? [] : planSteps(t.plan), todos = new Map<Todo, string>();
    for (const todo of t.todos) {
      const d = base(`r${t.n}t${todo.id}`, titleOf(todo.title), todo.title, "task"), now_ = todo.state === "in_progress";
      todos.set(todo, d.id);
      Object.assign(did(d, todo.calls), { tail: tailOf(todo.calls, m.cwd), note: now_ ? line(todo.calls, [todo.doing], over, m.cwd) : "" });
      if (todo.state === "pending" && !todo.calls.length) (d.card as Card).receipt = null; // not started: nothing happened to give a receipt of
      // a task left in progress by a request that is over was not finished: the list says so, and so does its card
      tasks.push(say(d, todo.state === "completed" ? { state: "done", says: "done" } : now_ ? (over ? { state: "waiting", says: "left in progress" } : under()) : { state: "waiting", says: "not started" }));
      edges.push([prev[0]!, d.id, "needs"]);
      prev = [d.id];
    }
    // a plan's steps: the file says the plan, never which step is under way
    steps.forEach((step, i) => {
      const d = say(base(`r${t.n}p${i + 1}`, step, step, "step"), { state: "waiting", says: "planned" });
      tasks.push(d);
      edges.push([prev[0]!, d.id, "needs"]);
      prev = [d.id];
    });
    // with no list or plan of its own, a request's commits fan out from it, a card a group, older ones folded: a
    // column, as its agents are, so that a long session reads down a narrow page and not off its side
    if (!t.todos.length && !steps.length) {
      // one older group is drawn as itself: folded, it would be a card all the same, saying less
      const mine = all.filter((g) => g.turn === t.n), old = mine.filter((g) => !newest.has(g)), folds = old.length > 1 ? old : [];
      const cardsOf: [string, Group[], boolean][] = [...(folds.length ? [[`r${t.n}cm`, folds, true] as [string, Group[], boolean]] : []),
        // numbered among all of the request's groups, so that a card keeps its id when an older one folds
        ...mine.filter((g) => !folds.includes(g)).map((g): [string, Group[], boolean] => [`r${t.n}c${mine.indexOf(g) + 1}`, [g], false])];
      for (const [k, gs, folded] of cardsOf) {
        const d = commitCard(k, gs, folded);
        tasks.push(d);
        edges.push([c.id, d.id, "needs"]);
      }
    }
    const kids = launched(t, c.id, todos, over);
    group(kids);
    // the next request follows what was over before it: the request's own agents that ended, else the request itself
    const after = t.todos.length || steps.length ? [] : kids.filter(([p, k]) => p === c.id && k.over && tasks.includes(k.task)).map(([, k]) => k.task.id as string);
    if (after.length) prev = after;
  }
  return { tasks, edges };
}

/** What Home and a page's band say of a session. */
export function info(m: Model, st: Status, open = false, git: GitFacts | null = null): SessionInfo {
  const first = m.turns.find((t) => t.text)?.text ?? "";
  return { id: m.id, agent: m.agent, title: m.title || titleOf(first) || "a session with no request yet", status: st, cwd: m.cwd, branch: m.branch, file: m.file,
           // Cursor stamps only a request: when it was last heard of is its file's last write
           last: m.agent === "cursor" && m.touched ? new Date(m.touched).toISOString() : m.last,
           requests: m.turns.filter((t) => t.text).length, error: m.error, open,
           // the session as a whole: every call of its own thread and of its subagents', in the order they were made
           receipt: receipt([...m.calls.values()], m.cwd), git };
}

/** The sessions of one page as one snapshot: a session alone fills the page; two or more are a band each, under
 *  its title. `live`: each session's own process record, by its id, where there is one. */
export function snapshot(models: readonly Model[], now: number, live: ReadonlyMap<string, Live> = new Map(), git: ReadonlyMap<string, GitFacts> = new Map()): State {
  const many = models.length > 1;
  const sessions: SessionInfo[] = [], tasks: RawTask[] = [], edges: Drawn["edges"] = [], goals: Raw[] = [];
  for (const m of models) {
    const st = status(m, now, live.get(m.id)), s = info(m, st, live.has(m.id) && live.get(m.id)!.status !== "gone", git.get(m.id) ?? null), band = many ? `session ${m.id}` : null;
    sessions.push(s);
    if (band) goals.push({ id: band, title: s.title, parent: null, state: "open", check: null });
    const d = cards(m, st, now, band, git.get(m.id) ?? null);
    tasks.push(...d.tasks);
    edges.push(...d.edges);
  }
  // a file two of the page's sessions wrote is said on both, and on each card of theirs that wrote it
  const folder = new Map(models.map((m) => [m.id, m.cwd]));
  const wrote = sessions.map((s) => ({ id: s.id, title: s.title, cwd: folder.get(s.id) ?? "", files: s.receipt?.changed.map((c) => c.file) ?? [] }));
  const others = (id: string) => wrote.filter((w) => w.id !== id);
  for (const s of sessions) if (s.receipt) s.receipt.flags.push(...shared(s.receipt, folder.get(s.id) ?? "", others(s.id)));
  for (const t of tasks) { const c = t.card as Card; if (c.receipt) c.receipt.flags.push(...shared(c.receipt, folder.get(c.session) ?? "", others(c.session))); }
  const running = tasks.filter((t) => t.state === "running" && !t.needs_you).length, need = tasks.filter((t) => t.needs_you).length;
  return parseState(JSON.stringify({
    schema: 1, graphene: "", repo: models[0]?.cwd ?? "", goal: "", asked: sessions.length === 1 ? sessions[0]!.title : "", goals, tasks, edges, sessions,
    news: [], run: { going: sessions.some((s) => s.status === "working"), pid: null },
    scoreboard: { need_you: need, running, proven: tasks.filter((t) => t.state === "done").length, total: tasks.length },
    totals: totals(models, tasks, running, need),
  }));
}

/** A page's totals: its cards by what they say, and every token its sessions and their agents spent, each reply
 *  once, whether or not its card is drawn on its own (a folded one is counted all the same). */
function totals(models: readonly Model[], tasks: readonly RawTask[], working: number, needsYou: number): Totals {
  const sum = spent();
  for (const m of models) for (const x of [...m.turns, ...m.sides.values()]) addSpend(sum, x.spend);
  return { done: tasks.filter((t) => t.state === "done").length, working, waiting: tasks.filter((t) => t.state === "waiting").length, needsYou,
           tokens: tokensOf(sum.usage), usd: sum.n ? sum.usd : null };
}

