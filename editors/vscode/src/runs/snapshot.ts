// A run as the State the page draws (state.ts), the same page a session has: a card for the planning session, a
// card a step (drafted until Run, its session folded in once it has one), and a last card for the whole goal's
// check, which waits for every step nothing else waits for. Pure: a run and the sessions it started in, a State out.
import type { StepDiff } from "./merge.ts";
import { parseState, tokensOf, type Changed, type Card, type Sent, type State, type Usage, type Word } from "../state.ts";
import type { Model } from "../sessions/model.ts";
import { suiteOf } from "../sessions/receipt.ts";
import { cards, status } from "../sessions/snapshot.ts";
import { unasked } from "./plan.ts";
import { workingSteps } from "./schedule.ts";
import type { Run, Step, StepState } from "./types.ts";

type Raw = Record<string, unknown>;

/** A step's state in the drawing's words: a drafted step wears the canvas's dashed ring (`proposed`, said
 *  "drafted"); one that asks or needs you, the diamond; one that failed or was stopped, the triangle. */
const WORD: Record<StepState, { state: Word; needs_you?: boolean }> = {
  drafted: { state: "proposed" }, waiting: { state: "waiting" }, asks: { state: "ready", needs_you: true },
  working: { state: "running" }, "needs you": { state: "running", needs_you: true }, done: { state: "done" },
  failed: { state: "came back" }, stopped: { state: "came back" },
};

/** The whole goal's check, the canvas's last card: its title, and its line under it. */
export const GOAL_CARD = "The whole goal", GOAL_BY = "the goal's check";
export const goalNote = (run: Pick<Run, "check" | "checked" | "checkLine">): string =>
  !run.check ? "the plan names no check" : run.checked === "running" ? "checking the whole goal…"
    : run.checked ? run.checkLine || run.checked : "runs once every step has landed"; // its line alone: its border and its foot say the verdict

export const taskId = (run: Pick<Run, "id">, step: string): string => `${run.id}/${step}`;

/** `0:42`, `12:07`. */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;
const ms = (iso: string): number => { const t = Date.parse(iso); return Number.isFinite(t) ? t : NaN; };

const sent = (prompt: string, type: string, at: string): Sent => ({ prompt, type, model: "", effort: "", background: false, by: "", at, returned: "", file: "" });

/** The facts of a session's first request card, moved onto the card that stands for the whole session (the
 *  planner's, a step's), and the rest of its cards (its agents) hung under it. */
function fold(card: Raw, m: Model, now: number): Raw[] {
  const d = cards(m, status(m, now), now, null), first = d.tasks.find((t) => (t.card as Card | undefined)?.kind === "request");
  if (!first) return [];
  const own = card.card as Raw, theirs = first.card as Raw;
  // a planner changes nothing: its card says its tokens and time, and no receipt ("ran no tests" of a plan is noise)
  for (const k of own.kind === "plan" ? ["usage", "usd"] : ["receipt", "usage", "usd", "began", "ended"]) if (theirs[k] !== undefined) own[k] = theirs[k];
  if (own.sent && theirs.sent && typeof theirs.sent === "object") own.sent = { ...(theirs.sent as Raw), prompt: (own.sent as Sent).prompt, type: (own.sent as Sent).type };
  for (const k of ["changed", "tail", "model", "idle"]) if (first[k] !== undefined) card[k] = first[k];
  if (first.note && !card.note) card.note = first.note; // the planner's card keeps its count and time
  // the step is the unit: its commits are in its Changed tab and its diff, not cards under it
  const commits = new Set(d.tasks.filter((t) => (t.card as Card | undefined)?.kind === "commit").map((t) => t.id));
  const rest = d.tasks.filter((t) => t !== first && !commits.has(t.id));
  card.edges = d.edges.filter(([a, b]) => !commits.has(a) && !commits.has(b))
    .map(([a, b, k]) => [a === first.id ? card.id : a, b === first.id ? card.id : b, k]).filter(([a, b]) => a !== b);
  return rest;
}

/** A step's Changed: the files its tool calls wrote, then any its branch's diff has that they do not (a file a shell
 *  command wrote, both sides of a move), each as git says it. Outside git there is no diff, and tool calls alone. */
export function withDiff(changed: readonly Changed[], diff: StepDiff | undefined): Changed[] {
  const out = [...changed], have = new Set(changed.map((c) => c.file));
  for (const f of diff?.files ?? []) {
    if (have.has(f.path)) continue;
    have.add(f.path);
    out.push({ file: f.path, how: f.status === "A" || f.status === "R" || f.status === "C" ? "created" : f.status === "D" ? "deleted" : "edited", outside: false });
  }
  return out;
}

/** The run as the page's State. `models`: the sessions it started (the planner's, each step's), by session id, as
 *  sessions/model.ts reads them; a session with no model yet is drawn from the run alone. */
/** One line for a run not yet over while another run of its folder is at work (a step working or needing you):
 *  nothing refuses or holds either, so the page and Home's row say it. Where the folder is no git repository, the
 *  two change the same files at once, and the line says so. "" for none. */
export function besideLine(run: Pick<Run, "id" | "folder" | "stage" | "base">, runs: readonly Run[]): string {
  const other = run.stage === "review" ? undefined : runs.find((r) => r.id !== run.id && r.folder === run.folder && workingSteps(r) > 0);
  if (!other) return "";
  const goal = other.goal.length > 48 ? `${other.goal.slice(0, 47).replace(/\s+\S*$/, "")}…` : other.goal; // at a whole word
  return `another run is at work in this folder: ${goal}${run.base ? "" : ", and with no git here both change this folder itself"}`;
}

/** ``beside``: `besideLine`'s, said under the page's goal. */
export function runSnapshot(run: Run, models: ReadonlyMap<string, Model>, now: number, diffs: ReadonlyMap<string, StepDiff> = new Map(), beside = ""): State {
  const tasks: Raw[] = [], edges: [string, string, string][] = [];
  const add = (t: Raw) => { tasks.push(t); for (const e of (t.edges as typeof edges | undefined) ?? []) edges.push(e); delete t.edges; };
  const base = (id: string, title: string, full: string, kind: Card["kind"], session: string, w: { state: Word; needs_you?: boolean }, says: string, prompt: string, type: string): Raw => ({
    id, title, full, parent: null, agent: "Claude Code", model: "", scope: [], needs: [], check: null, state: w.state, needs_you: w.needs_you === true,
    card: { session, kind, says, side: "", receipt: null, sent: prompt ? sent(prompt, type, "") : null, usage: null, usd: null, began: "", ended: "" },
  });

  // the planning session: planning, its plan's count and time, or why there is none
  const p = run.planner, planId = taskId(run, "plan"), questions = run.steps.flatMap((s) => s.questions);
  const seconds = p.ended && p.started ? Math.max(0, (ms(p.ended) - ms(p.started)) / 1000) : null;
  const planning = !p.ended && !p.error;
  const planNote = p.error ? p.error : planning ? "planning…"
    : [seconds !== null && Number.isFinite(seconds) ? clock(seconds) : "", plural(run.steps.length, "step"), questions.length ? plural(questions.length, "question") : ""].filter(Boolean).join(" · ");
  const plan = base(planId, "Plan", run.goal, "plan", p.session, p.error ? { state: "came back" } : planning ? { state: "running" } : { state: "done" },
                    p.error ? "no plan" : planning ? "planning" : "planned", run.goal, "planner");
  plan.note = planNote;
  const pm = p.session ? models.get(p.session) : undefined;
  const planRest = pm ? fold(plan, pm, now) : [];
  Object.assign(plan.card as Raw, { began: p.started, ended: p.ended }); // its own times: the run's, whatever its file says
  add(plan);
  planRest.forEach(add);

  // what the whole goal's check waits for: the work on this machine, so not a step that leaves it (it comes after)
  const waitedFor = new Set(run.steps.filter((s) => !s.leaves).flatMap((s) => s.waits_for));
  for (const s of run.steps) {
    // a merge that did not go: not drawn as landed, the conflict its own line, and its last words kept as they were
    const id = taskId(run, s.id), w = s.conflict ? WORD.failed : WORD[s.state];
    const t = base(id, s.title, s.prompt, "step", s.session, w, s.state, s.prompt, "step");
    // its own check, run by Graphene in its worktree once its turn ended: a tick or a cross on its chip when its session
    // ran no test of its own to say it (`grep -q Usage README.md` passed, and the card read as a check never run)
    const after = s.checked === "passed" || s.checked === "failed" ? s.checked : null;
    Object.assign(t, { checked: { before: null, after }, scope: s.files, needs: s.waits_for.map((x) => taskId(run, x)), check: s.check, suite: s.check ? suiteOf(s.check) : "", checkLine: s.checkLine, leaves: s.leaves, why: [s.why || s.conflict, s.left].filter(Boolean).join(" · "),
                       note: s.why || ((s.state === "waiting" || s.state === "drafted") && s.waits_for.length ? `waits for ${titles(run, s.waits_for)}` : "") });
    Object.assign(t.card as Raw, { began: s.started, ended: s.ended });
    const m = s.session ? models.get(s.session) : undefined;
    const rest = m ? fold(t, m, now) : [];
    const receipt = (t.card as Raw).receipt as { changed: Changed[] } | null;
    if (receipt && diffs.has(s.id)) receipt.changed = withDiff(receipt.changed ?? [], diffs.get(s.id));
    add(t);
    for (const x of s.waits_for.length ? s.waits_for.map((x) => taskId(run, x)) : [planId]) edges.push([x, id, "needs"]);
    rest.forEach(add);
  }

  // the whole goal's check: after every step nothing else waits for
  const leaves = run.steps.filter((s) => !waitedFor.has(s.id) && !s.leaves).map((s) => taskId(run, s.id));
  // a plan that names no check: its card says so at Plan, where one can be added, and is gone once the run starts, so
  // no card waits for a check that will never run
  if (run.steps.length && (run.check || run.stage === "plan")) {
    const verdict = run.checked;
    const w: { state: Word } = verdict === "passed" ? { state: "done" } : verdict === "failed" ? { state: "came back" } : verdict === "running" ? { state: "running" }
      : run.stage === "plan" ? { state: "proposed" } : { state: "waiting" };
    // no agent ran it: Graphene did, in the folder, so its pane says "the goal's check · passed", the command whole
    // in its Prompt tab and the line that shows it under the card
    const c = base(taskId(run, "check"), GOAL_CARD, run.check ?? "", "check", "", w, verdict || (run.stage === "plan" ? "drafted" : "waiting"), run.check ?? "", "check");
    Object.assign(c, { agent: GOAL_BY, command: run.check, check: run.check, needs: leaves, note: goalNote(run) });
    // what came back is the line that shows its verdict: it has no file, so no final message to look for
    const card = c.card as Raw;
    if ((verdict === "passed" || verdict === "failed") && card.sent) card.sent = { ...(card.sent as Sent), returned: run.checkLine || verdict };
    add(c);
    for (const l of leaves) edges.push([l, c.id as string, "needs"]);
  }

  // every question, an answered one with its answer: its badge and its pane say it, and it can be changed back
  const qs = run.steps.flatMap((s) => s.questions.map((q, i) => ({ id: `${taskId(run, s.id)}/q${i + 1}`, text: q.text, default: q.default, options: q.options,
                                                               about: taskId(run, s.id), kind: "question", ...(q.answer ? { answer: q.answer } : {}) })));

  const said = (t: Raw) => ({ state: t.state as Word, needs_you: t.needs_you === true });
  const usage = tasks.map((t) => (t.card as Raw).usage as Usage | null), usds = tasks.map((t) => (t.card as Raw).usd).filter((u): u is number => typeof u === "number");
  const totals = {
    // a step merged over a check that failed is done, not done well: the stepper counts it as failed, and so do these
    done: tasks.filter((t) => said(t).state === "done" && !((t.card as Raw).kind === "step" && (t.checked as { after: unknown }).after === "failed")).length, working: tasks.filter((t) => said(t).state === "running" && !said(t).needs_you).length,
    waiting: tasks.filter((t) => ["waiting", "ready"].includes(said(t).state) && !said(t).needs_you).length, needsYou: tasks.filter((t) => said(t).needs_you).length,
    tokens: usage.reduce((n, u) => n + tokensOf(u), 0), usd: usds.length ? usds.reduce((a, b) => a + b, 0) : null,
  };
  const steps = run.steps;
  const runInfo = {
    id: run.id, stage: run.stage, planning, plan: { seconds, steps: steps.length, questions: questions.length, error: p.error, unasked: run.stage === "plan" && !planning ? unasked(run.goal, steps) : "" }, stopAfterPlan: run.stopAfterPlan,
    started: run.started, ended: run.ended, base: run.base, worktrees: steps.filter((s) => s.worktree).length, merged: steps.filter((s) => s.merged).map((s) => s.id),
    check: { command: run.check ?? "", verdict: run.checked, line: run.checkLine }, conflict: steps.find((s) => s.conflict)?.conflict ?? "",
    conflicts: steps.filter((s) => s.conflict).map((s) => s.id), unbegun: steps.filter((s) => s.began === false).map((s) => s.id), beside,
  };
  return parseState(JSON.stringify({
    schema: 1, graphene: "", repo: run.folder, goal: run.goal, asked: run.goal, tasks, edges, questions: qs, goals: [], news: [],
    run: { going: run.stage === "run", pid: null },
    scoreboard: { need_you: totals.needsYou, running: totals.working, proven: totals.done, total: tasks.length }, totals, runInfo,
  }));
}

const titles = (run: Run, ids: readonly string[]): string => ids.map((id) => run.steps.find((s: Step) => s.id === id)?.title ?? id).join(" and ");

/** A run in one line, as Home lists it: `planning…`, `no plan: why`, `Plan · 3 steps · 1 question`, `Run · 1 of 3
 *  done`, `Review · 3 of 3 done`. */
export function runLine(run: Run): string {
  const p = run.planner;
  if (p.error) return `no plan: ${p.error}`;
  if (!p.ended) return "planning…";
  const qs = run.steps.flatMap((s) => s.questions).filter((q) => q.answer === undefined || q.answer === null).length;
  if (run.stage === "plan") return ["Plan", plural(run.steps.length, "step"), qs ? plural(qs, "question") : ""].filter(Boolean).join(" · ");
  return `${run.stage === "run" ? "Run" : "Review"} · ${run.steps.filter((s) => s.state === "done").length} of ${run.steps.length} done`;
}
