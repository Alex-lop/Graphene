// What starts when, and a run's state as a pure fold of the run as it was planned and the lines of its events
// file read from its start (hooks.ts). Nothing here depends on memory, so a reload of the window gets the same run
// back. Nothing refuses or holds: the only wait is the one a step that leaves the machine has for its click.
import type { Ev } from "./hooks.ts";
import { ready, type Run, type Step, type StepState } from "./types.ts";

const OVER: ReadonlySet<StepState> = new Set(["done", "failed", "stopped"]);
const ANSWERED = new Set(["UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure"]);

/** A step's one line when its Claude Code ended before its turn did, and when it has said nothing at all. */
export const EXITED = "Claude Code exited before its turn ended";
/** The same, when it had said nothing in a folder it was not told to trust: most likely No (or Esc) at that question,
 *  a guess, as a missing `claude`, a sign-in or a crash end the same way; its terminal says which (2.1.332 prints
 *  "Claude Code didn't start because this folder isn't trusted."). */
export const EXITED_AT_TRUST = "Claude Code exited before it wrote a line, most likely at its question whether to trust this folder (its terminal says why): if so, Retry, then in its terminal arrow down to Yes, then Enter";
export const SILENT = "Claude Code has written nothing since it was started: look at its terminal";

/** What a step whose session has said nothing yet waits on, in a folder Claude Code was not told to trust: its own
 *  question, whose highlighted answer is "No, exit" (2.1.332), asked before any hook runs. */
export const TRUST_ASK = "Claude Code asks whether to trust this folder: in its terminal, arrow down to Yes, then Enter";

/** Whether an event says a session waits on the person: a permission prompt on screen, or a question it asked. */
const asks = (e: Extract<Ev, { hook: string }>) =>
  e.hook === "PermissionRequest" || (e.hook === "Notification" && (e.type === "permission_prompt" || e.type === "elicitation_dialog"));

/** A run as its events say it is. Every step's run-time fields are worked out again from the events; the plan's
 *  fields (title, prompt, waits_for, check, questions, leaves) are the run's own. */
export function fold(run: Run, events: Ev[]): Run {
  const steps = new Map<string, Step>(run.steps.map(({ left: _, began: __, ...s }) => [s.id, {
    ...s, state: "drafted", session: "", attempts: [], worktree: "", branch: "", started: "", ended: "", checked: "", checkLine: "", merged: false, conflict: "", why: "",
  } as Step]));
  const bySession = new Map<string, Step>();
  const approved = new Set<string>();
  const turnEnded = new Set<string>();
  const said = new Set<string>(); // the sessions that have written a line: past the trust question, if it asked
  const silent = new Set<string>();
  let checked: Run["checked"] = "", checkLine = "", last = "";
  const end = (s: Step, state: StepState, at: string, why = "") => { s.state = state; s.ended = at; s.why = why; };
  for (const e of events) {
    last = e.at || last;
    if (e.hook !== undefined) {
      said.add(e.session);
      const s = bySession.get(e.session);
      if (!s || s.session !== e.session) continue;
      // A step whose check failed, told more in its own terminal, is at work again, and checked again at its turn's end.
      if (s.state === "failed" && s.checked === "failed" && e.hook === "UserPromptSubmit") Object.assign(s, { state: "working", checked: "", ended: "", why: "" });
      if (OVER.has(s.state)) continue;
      if (asks(e)) s.state = "needs you";
      else if (ANSWERED.has(e.hook)) s.state = "working";
      // a turn that ends with an agent still at work in the background is not the step's end: the session takes the
      // agent's report up when it comes (2.1.332), and stops again then
      else if (e.hook === "Stop" && e.busy) s.state = "working";
      else if (e.hook === "Stop") {
        turnEnded.add(s.session);
        if (s.check) { s.state = "working"; s.checked = "running"; } else end(s, "done", e.at);
      } else if (e.hook === "SessionEnd" && !turnEnded.has(s.session)) end(s, "stopped", e.at, "its session ended before its turn did");
      continue;
    }
    const s = "step" in e ? steps.get(e.step) : bySession.get((e as { session: string }).session);
    switch (e.kind) {
      case "start":
        if (!s) break;
        if (!e.resume) s.attempts = [...s.attempts, { session: e.session, at: e.at }];
        Object.assign(s, { session: e.session, worktree: e.worktree, branch: e.branch, state: "working", started: e.at, ended: "", checked: "", checkLine: "", why: "" });
        bySession.set(e.session, s);
        turnEnded.delete(e.session);
        break;
      case "failed": if (s) end(s, "failed", e.at, e.line); break;
      case "stopped": if (s && !OVER.has(s.state)) end(s, "stopped", e.at, "stopped"); break;
      case "closed":
        if (s && s.session === e.session && !OVER.has(s.state) && !turnEnded.has(e.session)) end(s, "stopped", e.at, "its terminal closed before its turn ended");
        break;
      case "exited":
        if (s && s.session === e.session && !OVER.has(s.state) && !turnEnded.has(e.session)) end(s, "stopped", e.at, run.untrusted && !said.has(e.session) ? EXITED_AT_TRUST : EXITED);
        break;
      case "record": // the prompt answered (its command may run for minutes before a hook says so), or another behind it
        if (s && s.session === e.session && s.checked !== "running" && (s.state === "working" || s.state === "needs you")) s.state = e.waiting ? "needs you" : "working";
        break;
      case "silent": if (s && s.session === e.session) silent.add(e.session); break;
      case "check":
        if (s && s.session === e.session && !OVER.has(s.state)) {
          s.checked = e.ok ? "passed" : "failed"; s.checkLine = e.line;
          end(s, e.ok ? "done" : "failed", e.at, e.ok ? "" : e.line);
        }
        break;
      case "approve": approved.add(e.step); break;
      case "merged":
        if (!s) break;
        s.merged = e.ok; s.conflict = e.ok ? "" : e.line;
        if (e.left) s.left = e.left; else delete s.left;
        // a step whose check failed, merged on the person's click: taken as it is, so done, its check still failed
        if (e.ok && s.state === "failed" && s.checked === "failed") Object.assign(s, { state: "done", why: MERGED_ANYWAY });
        break;
      case "goal": checked = e.ok === null ? "running" : e.ok ? "passed" : "failed"; checkLine = e.line; break;
    }
  }
  const out: Run = { ...run, stage: run.stage === "plan" ? "plan" : "run", steps: run.steps.map((p) => steps.get(p.id)!), checked, checkLine };
  if (run.stage === "plan") return out;
  for (const s of out.steps) {
    if (s.session) s.began = said.has(s.session);
    if (s.state !== "working" || said.has(s.session)) continue;
    if (run.untrusted) Object.assign(s, { state: "needs you", why: TRUST_ASK });
    else if (silent.has(s.session)) Object.assign(s, { state: "needs you", why: SILENT });
  }
  const done = new Set(out.steps.filter((s) => s.state === "done").map((s) => s.id));
  for (const s of out.steps) {
    if (s.session || OVER.has(s.state)) continue;
    s.state = s.leaves && !approved.has(s.id) && s.waits_for.every((id) => done.has(id)) ? "asks" : "waiting";
  }
  // Review once every step is done or waits only for its click: a step that leaves is reviewed there with the rest,
  // as the canvas has it, and the run is at Run again while it goes. A step stopped or failed keeps the run at Run,
  // its Retry the way on, so a goal whose steps did not finish is never offered for review.
  const going = out.steps.some((s) => s.state === "working" || s.state === "needs you" || s.state === "failed" || s.state === "stopped");
  out.stage = going || next(out).length ? "run" : "review";
  out.ended = out.stage === "review" ? last || run.ended : "";
  return out;
}

/** What Claude Code's records of its running sessions say that the hooks have not: no hook comes when a permission
 *  prompt is answered, only once the command it let run has ended. A record counts once it is newer than the session's
 *  last line; a hook's time is to the second, so a second newer. A Notification only says a prompt again. Waiting is as new
 *  as `now`, the moment before the records were read: of two commands asked for at once, the first one's end leaves the
 *  second waiting, and its record as it was. */
export function recorded(run: Run, events: Ev[], records: ReadonlyMap<string, { status: string; updated: number }>, now: number): { at: string; session: string; waiting: boolean }[] {
  const out: { at: string; session: string; waiting: boolean }[] = [];
  for (const s of run.steps) {
    const r = s.session ? records.get(s.session) : undefined;
    const waiting = r?.status === "waiting" && s.state === "working" && s.checked !== "running";
    if (!r || !(waiting || (r.status === "busy" && s.state === "needs you"))) continue;
    const last = events.filter((e) => "session" in e && e.session === s.session && e.hook !== "Notification").at(-1);
    const told = waiting ? now : r.updated;
    if (last && last.hook !== undefined ? told >= Date.parse(last.at) + 1000 : last?.kind === "record" && told > Date.parse(last.at))
      out.push({ at: new Date(told).toISOString(), session: s.session, waiting });
  }
  return out;
}

/** A run's steps at work, for the status bar: working or needing you, at Run. Its planner and a step whose turn
 *  ended are not at work, however recently their files moved. */
export const workingSteps = (r: Pick<Run, "steps" | "stage">): number =>
  r.stage === "run" ? r.steps.filter((s) => s.state === "working" || s.state === "needs you").length : 0;

/** The steps to start now. In a folder that is not a git repository (no base) steps share the folder, so one at a
 *  time; in a repository, every ready step, each in its own worktree. */
export function next(run: Run): Step[] {
  const can = ready(run);
  if (run.base) return can;
  return run.steps.some((s) => s.state === "working" || s.state === "needs you") ? [] : can.slice(0, 1);
}

/** The line under a step merged though its check failed: done, and not passed. */
export const MERGED_ANYWAY = "merged though its check failed";

/** What a step's session is sent: its plan prompt, the answer to each of its questions (the default unless the
 *  person chose), for a retry the last words of the try before, the check it will be held to, and a line asking it
 *  to commit. */
export function promptOf(step: Step, opts: { git: boolean; lastWords?: string; cut?: string } = { git: true }): string {
  const parts = [step.prompt.trim()];
  if (step.questions.length) parts.push(step.questions.map((q) => `${q.text}: ${q.answer || q.default}`).join("\n"));
  if (opts.lastWords?.trim()) parts.push(`An earlier try at this step ended with these words:\n${opts.lastWords.trim()}`);
  // a try cut off before its turn ended (Stop, its terminal closed) said no last words; what it changed is kept
  else if (opts.cut?.trim()) parts.push(`An earlier try at this step was cut off before its turn ended (${opts.cut.trim()}): what it changed so far is still where you work.`);
  // its check as the run has it, which the person may have changed in its pane since the planner wrote the prompt
  if (step.check?.trim()) parts.push(`Once your turn ends, this step is checked with this command, run where you work: ${step.check.trim()}\nIt is done when that passes.`);
  // a planner writes the folder's own path into a prompt; a step that followed it would write in the person's folder
  if (opts.git) parts.push("This step works in a git worktree of the folder made for it: the current directory. Read and change files here, by paths from it, and nowhere else, even where the words above name the folder by its own path. When you are done, commit your work here with git.");
  else parts.push("This folder is not a git repository: change its files in place. Do not run git init and do not commit.");
  return parts.join("\n\n");
}

/** The last words a session said at the end of a turn, from its Stop line; "" when it never ended one. */
export function lastWords(events: Ev[], session: string): string {
  let words = "";
  for (const e of events) if (e.hook === "Stop" && e.session === session && e.last) words = e.last;
  return words;
}

/** The steps whose turn has ended and whose check has not run yet: the ones to check now (again after a reload). */
export const toCheck = (run: Run): Step[] => run.steps.filter((s) => s.checked === "running" && s.state === "working");
