// A session as it stands: the requests the person made and what the agent did for each, the task list or
// plan the agent wrote for itself, and the subagents and workflows it launched. Built an event at a time
// (`fold`), so a transcript is read once and then only as it grows. Pure: no VS Code, no file system.
import type { Usage } from "../state.ts";
import { FINAL, obj, str, list, SUBAGENT, WORKFLOW, type Agent, type Ev, type Raw } from "./events.ts";
import { usd } from "./prices.ts";

/** The tokens a thread's replies used, each reply once, and what they would cost on the API (prices.ts). `n`: how
 *  many replies said their usage (none: the file says no tokens). `usd`: null once one reply's model has no price. */
export interface Spend { n: number; usage: Usage; usd: number | null }
export const spent = (): Spend => ({ n: 0, usage: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }, usd: 0 });
/** `by`: -1 takes `from` back out of `to`. */
export function addSpend(to: Spend, from: Spend, by = 1): Spend {
  to.n += by * from.n;
  for (const k of ["input", "cacheWrite", "cacheRead", "output"] as const) to.usage[k] += by * from.usage[k];
  to.usd = to.usd === null || from.usd === null ? null : to.usd + by * from.usd;
  return to;
}

/** A tool call and, once it is back, its result. Never a card: the activity inside one. */
export interface Call {
  id: string; name: string; input: Raw; at: string; side: string;
  done: boolean; error: boolean; out: string; err: string; interrupted: boolean; exit: number | null; endAt: string; more: Raw;
}

/** A task on the agent's own list (TodoWrite, or TaskCreate and TaskUpdate). `calls`: what it did while this was the
 *  one in progress. */
export interface Todo { id: string; title: string; doing: string; state: "pending" | "in_progress" | "completed"; calls: Call[]; at: string }

/** One request the person made, and what the agent did for it on the session's own thread: its calls, its last
 *  words, and the task list or the plan it wrote for itself while answering it. */
export interface Turn {
  n: number; at: string; text: string;
  calls: Call[]; said: string[];
  todos: Todo[]; plan: string;
  ended: boolean; stopped: boolean; endAt: string;
  spend: Spend;
}

/** A subagent or a workflow the agent launched: the call that launched it, in the request it was launched from.
 *  `status`: a workflow's run as its own record says it (<session>/workflows/<run>.json, follow.ts): "" until it
 *  says one, then running, completed, killed or failed. */
export interface Sub { id: string; kind: "subagent" | "workflow"; title: string; type: string; turn: number; call: Call; todo: Todo | null; status: string }

/** The statuses a workflow's run ends on. */
export const RUN_OVER: readonly string[] = ["completed", "killed", "failed"];

/** What an agent's own note beside its transcript says (agent-<id>.meta.json), as follow.ts reads it. `parent`: the
 *  agent that launched it, for an agent of an agent. `finished`: Claude Code wrote that it is over. */
export interface AgentMeta { type: string; description: string; model: string; effort: string; background: boolean; finished: boolean; parent: string; call: string }

/** A subagent's own thread, as its transcript says it. `call`: the tool call that launched it, where the
 *  transcript's own file says so; `prompt`: its first line, which is that call's prompt word for word. */
/** `returned`: what it handed back on its last call (SubagentHandback, StructuredOutput), whole. `touched`: when its
 *  file was last written, in ms (0: not known). `model`: the one its replies name. `stopped`: it ended cut off (the
 *  person interrupted it, or Codex's parent says it was), not by itself. `endAt`: when its end was said, the latest;
 *  a line of it from before then, read after (its parent's file is read before its own), does not undo it. */
export interface Side {
  id: string; call: string; run: string; prompt: string; calls: Call[]; said: string[]; ended: boolean; stopped: boolean; endAt: string; first: string; last: string; file: string;
  returned: string; model: string; touched: number; meta: AgentMeta | null; spend: Spend;
}

export interface Model {
  agent: Agent; id: string; file: string; cwd: string; branch: string; title: string; head: string; model: string;
  turns: Turn[]; subs: Sub[]; sides: Map<string, Side>;
  calls: Map<string, Call>;
  first: string; last: string;
  /** When the session's file was last written, in ms: a line this reader skips (Codex's reasoning, its token counts)
   *  is a write all the same, and says the session is not idle. 0: not known. */
  touched: number;
  /** The task in progress now: what a call is counted under. */
  doing: Todo | null;
  /** A line this could not read, the last one: said on the page in one line. */
  error: string;
  /** The replies whose tokens are counted, by thread and id: what was counted for each, and on which thread's spend.
   *  A reply is several lines; 2.1.332 repeats its usage on each, an older Claude Code (2.1.282) says its final
   *  output only on the last, so the last line read stands for the reply. */
  counted: Map<string, { spend: Spend; on: Spend }>;
}

export const empty = (agent: Agent, file: string, id = ""): Model => ({
  agent, id, file, cwd: "", branch: "", title: "", head: "", model: "",
  turns: [], subs: [], sides: new Map(), calls: new Map(), first: "", last: "", touched: 0, doing: null, error: "", counted: new Map(),
});

/** The session as it was before a line was read: for a file that was rewritten, and is read from its start again.
 *  In place, as a page holds the model itself. */
export function reset(m: Model): void {
  Object.assign(m, empty(m.agent, m.file, m.id), { cwd: m.cwd, touched: m.touched });
}

const SAID = 40; // the agent's last words kept for a card: the terminal view reads the file itself

/** The thread a subagent's lines belong to, made when its first line is read. */
export function sideOf(m: Model, id: string): Side {
  let s = m.sides.get(id);
  if (!s) {
    s = { id, call: "", run: "", prompt: "", calls: [], said: [], ended: false, stopped: false, endAt: "", first: "", last: "", file: "", returned: "", model: "", touched: 0, meta: null, spend: spent() };
    m.sides.set(id, s);
  }
  return s;
}

/** The request under way; a session that begins with no request of its own (a resumed one, a compacted one)
 *  has one made for it, with no words. */
function turn(m: Model, at: string): Turn {
  let t = m.turns.at(-1);
  if (!t) { t = newTurn(1, at, ""); m.turns.push(t); }
  return t;
}

const newTurn = (n: number, at: string, text: string): Turn => ({ n, at, text, calls: [], said: [], todos: [], plan: "", ended: false, stopped: false, endAt: "", spend: spent() });

/** Every task the agent listed, in any request: TaskUpdate names one by its id long after the request that made it. */
const todos = (m: Model): Todo[] => m.turns.flatMap((t) => t.todos);
const inProgress = (m: Model): Todo | null => todos(m).filter((t) => t.state === "in_progress").at(-1) ?? null;

const keep = (said: string[], text: string) => { said.push(text); if (said.length > SAID) said.shift(); };

/** A workflow's name, out of its script's first lines (`export const meta = { name: '…' }`). */
const workflowName = (script: string): string => /\bname:\s*['"`]([^'"`]{1,80})['"`]/.exec(script.slice(0, 2000))?.[1] ?? "";

/** The agent's own list, as TodoWrite rewrites it whole, for the request it is rewritten in: a task is the same one
 *  while its words stay the same, with its calls and the agents launched under it. */
function rewrite(m: Model, turn: Turn, items: unknown, at: string) {
  const was = new Map(turn.todos.map((t) => [t.title, t]));
  turn.todos = list(items).map(obj).filter((t) => str(t.content)).map((t, i) => {
    const s = str(t.status), title = str(t.content), old = was.get(title);
    was.delete(title); // two tasks of the same words are two
    const now = { id: String(i + 1), doing: str(t.activeForm), state: s === "in_progress" || s === "completed" ? s : "pending" } as const;
    return old ? Object.assign(old, now) : { ...now, title, calls: [], at };
  });
  m.doing = inProgress(m);
}

/** Whether a line of an agent's comes from before the end said of it (`strictly`: an end said at the same time stands
 *  in its stead). A line with no time (Cursor's) is never before. */
const before = (side: Side, at: string, strictly = false): boolean => !!at && !!side.endAt && (strictly ? at < side.endAt : at <= side.endAt);

/** One event into the session. */
export function fold(m: Model, ev: Ev): void {
  if (ev.k === "meta") {
    m.id ||= ev.id ?? "";
    m.cwd ||= ev.cwd ?? ""; // where it started: an agent that changes directory is still that folder's session
    m.head ||= ev.head ?? "";
    if (ev.branch) m.branch = ev.branch;
    if (ev.title) m.title = ev.title;
    if (ev.model) m.model = ev.model; // Codex says its model apart from its replies, at each turn's start
    return;
  }
  if (ev.at) { m.first ||= ev.at; if (ev.at > m.last) m.last = ev.at; }
  const side = ev.k !== "result" && ev.side ? sideOf(m, ev.side) : null;
  if (side && "at" in ev && ev.at) { side.first ||= ev.at; if (ev.at > side.last) side.last = ev.at; }
  switch (ev.k) {
    case "ask":
      if (side) { side.prompt ||= ev.text; return; }
      m.turns.push(newTurn(m.turns.length + 1, ev.at, ev.text));
      m.doing = null; // a task an earlier request left in progress does not take this one's work
      return;
    case "use": {
      const key = `${ev.side}:${ev.msg}`, was = m.counted.get(key), on = was?.on ?? (side ? side.spend : turn(m, ev.at).spend);
      if (was) addSpend(on, was.spend, -1); // another line of a reply already counted: this one stands for it
      if (side && ev.model) side.model = ev.model;
      const spend: Spend = { n: 1, usage: { ...ev.usage }, usd: usd(ev.model, ev.usage, ev.hour, ev.fast) };
      m.counted.set(key, { spend, on });
      return void addSpend(on, spend);
    }
    case "say": {
      if (side) { if (ev.model) side.model = ev.model; if (!before(side, ev.at)) side.ended = side.stopped = false; return keep(side.said, ev.text); }
      if (ev.model) m.model = ev.model; // the session's own model: an agent's replies name theirs
      const t = turn(m, ev.at);
      t.ended = t.stopped = false; // it went on (a background task's notice woke it): the request is under way again
      return keep(t.said, ev.text);
    }
    case "tool": {
      if (m.calls.has(ev.id)) return; // a line read twice
      const c: Call = { id: ev.id, name: ev.name, input: ev.input, at: ev.at, side: ev.side, done: false, error: false, out: "", err: "", interrupted: false, exit: null, endAt: "", more: {} };
      m.calls.set(c.id, c);
      m.doing?.calls.push(c);
      if (side) {
        side.calls.push(c);
        // its last call: what it hands back is its final message, and it is over
        if (FINAL.includes(c.name)) { side.returned = c.name === "SubagentHandback" ? str(c.input.message) : JSON.stringify(c.input, null, 2); side.ended = true; side.stopped = false; } else if (!before(side, ev.at)) side.ended = side.stopped = false;
        return;
      }
      const t = turn(m, ev.at);
      t.ended = t.stopped = false;
      t.calls.push(c);
      if (c.name === "TodoWrite") rewrite(m, t, c.input.todos, ev.at);
      if (c.name === "ExitPlanMode" && str(c.input.plan)) t.plan = str(c.input.plan);
      if (SUBAGENT.includes(c.name)) m.subs.push({ id: c.id, kind: "subagent", title: str(c.input.description) || str(c.input.prompt), type: str(c.input.subagent_type), turn: t.n, call: c, todo: m.doing, status: "" });
      if (c.name === WORKFLOW) m.subs.push({ id: c.id, kind: "workflow", title: str(c.input.name) || workflowName(str(c.input.script)), type: "workflow", turn: t.n, call: c, todo: m.doing, status: "" });
      return;
    }
    case "result": {
      const c = m.calls.get(ev.id);
      if (!c) return; // its call is in a part of the file not read (cut off by a compaction): nothing to say of it
      Object.assign(c, { done: true, error: ev.error, out: ev.out, err: ev.err, interrupted: ev.interrupted, exit: ev.exit, endAt: ev.at, more: ev.more });
      if (ev.error) return;
      if (c.name === "TaskCreate") {
        const id = str(obj(ev.more.task).id);
        if (id && !todos(m).some((t) => t.id === id)) turn(m, ev.at).todos.push({ id, title: str(c.input.subject) || str(obj(ev.more.task).subject), doing: str(c.input.activeForm), state: "pending", calls: [], at: ev.at });
      }
      if (c.name === "TaskUpdate") {
        const t = todos(m).filter((x) => x.id === str(c.input.taskId)).at(-1), state = str(c.input.status);
        if (t && state === "deleted") for (const x of m.turns) x.todos = x.todos.filter((y) => y !== t);
        else if (t) {
          if (state === "pending" || state === "in_progress" || state === "completed") t.state = state;
          if (str(c.input.subject)) t.title = str(c.input.subject);
          if (str(c.input.activeForm)) t.doing = str(c.input.activeForm);
        }
        m.doing = inProgress(m);
      }
      if (c.name === WORKFLOW) { const s = m.subs.find((x) => x.id === c.id); if (s && str(ev.more.workflowName)) s.title = str(ev.more.workflowName); }
      return;
    }
    case "end": case "stop": {
      if (side) { side.ended = true; if (!before(side, ev.at, true)) { side.stopped = ev.k === "stop"; side.endAt = ev.at; } return; }
      const t = m.turns.at(-1);
      if (!t) return;
      // Codex ends its turn on the question it put to the person: the request waits for them, and their answer is the next
      if (ev.k === "end" && m.agent === "codex" && t.calls.some((c) => !c.done && c.name === "AskUserQuestion")) return;
      t.ended = true; t.endAt = ev.at;
      if (ev.k === "stop") t.stopped = true;
      return;
    }
  }
}

/** The thread of a subagent or a workflow: named by the result of the call that launched it, else by its own file
 *  (the call's id, a workflow's run), else by its first line being the call's prompt. Several for a workflow. */
export function sidesOf(m: Model, s: Sub): Side[] {
  const all = [...m.sides.values()];
  if (s.kind === "workflow") {
    const run = str(s.call.more.runId);
    return run ? all.filter((x) => x.run === run) : [];
  }
  const prompt = str(s.call.input.prompt);
  // its own file, by the call's id: the result's agentId, or the note beside the file naming the call
  const own = (x: Sub) => (str(x.call.more.agentId) && m.sides.get(str(x.call.more.agentId))) || all.find((y) => y.call === x.id);
  // by its prompt: the calls of the same words with no file of their own yet each take one of the files no call has
  // taken, the calls' order matched to the files' (the minute they began, then the order they were made: follow.ts)
  // ponytail: a file's birth time is the clock for a tie; where a disk keeps none, the order readdir gives
  const byPrompt = () => {
    const rivals = m.subs.filter((x) => x.kind === "subagent" && str(x.call.input.prompt) === prompt), taken = new Set(rivals.map(own));
    const free = all.filter((x) => !x.run && !x.call && x.prompt === prompt && !taken.has(x)).sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
    return free[rivals.filter((x) => !own(x)).indexOf(s)];
  };
  const one = own(s) || (prompt ? byPrompt() : undefined);
  return one ? [one] : [];
}

/** Whether a launched subagent or workflow is over: its call answered and not left running behind the request,
 *  or its own thread at its end. A workflow launched in the background says its end nowhere in the session's
 *  own file but as a notice: its run's own record says it, else its agents' threads, all of them ended. A Cursor
 *  subagent's call is answered as it is made (no result is written): it is over at its own file's turn's end, or,
 *  launched in the foreground, with its request (`over`); with no file of its own, with its request. */
export function subOver(m: Model, s: Sub, over = true): boolean {
  // a Codex subagent: over once its parent's file or its own rollout says its end; one never heard of again, with its
  // request; one Codex refused to launch never ran
  if (m.agent === "codex") { const x = s.call.error ? undefined : sidesOf(m, s)[0]; return s.call.error || (x ? x.ended : over); }
  if (m.agent === "cursor") { const x = sidesOf(m, s)[0]; return x ? x.ended || (over && s.call.more.isAsync !== true) : over; }
  const c = s.call, behind = c.more.isAsync === true || s.kind === "workflow" || str(c.more.status) === "async_launched";
  if (c.done && (c.error || !behind)) return true;
  if (RUN_OVER.includes(s.status)) return true; // an agent cut off in it never ends: the run's record says it is over
  const sides = sidesOf(m, s);
  if (sides.length && sides.every((x) => x.meta?.finished)) return true; // Claude Code wrote that each is over
  return c.done && sides.length > 0 && sides.every((x) => x.ended);
}
