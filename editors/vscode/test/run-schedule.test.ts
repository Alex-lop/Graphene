// What starts when, and a run's state as a fold of its events (src/runs/schedule.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ev, Own } from "../src/runs/hooks.ts";
import { fold, lastWords, next, promptOf, recorded, toCheck, workingSteps } from "../src/runs/schedule.ts";
import { drafted, type PlanStep, type Run } from "../src/runs/types.ts";

const plan = (id: string, waits_for: string[] = [], more: Partial<PlanStep> = {}): PlanStep =>
  ({ id, title: `Step ${id}`, prompt: `Do ${id}.`, files: [], waits_for, check: null, questions: [], leaves: false, ...more });

/** A fan-out (s1, s2), a join (s3 waits for both) and a push that leaves (s4). */
const run = (base = "main"): Run => ({
  schema: 1, id: "r1", goal: "g", folder: "/work", created: "t0", stage: "run", planner: { session: "", started: "", ended: "", error: "" },
  stopAfterPlan: true, steps: [plan("s1"), plan("s2", [], { check: "pytest -q" }), plan("s3", ["s1", "s2"]), plan("s4", ["s3"], { leaves: true })].map(drafted),
  check: "pytest", checked: "", checkLine: "", base, started: "t0", ended: "",
});
let n = 0;
const own = (g: Own): Ev => ({ at: `t${++n}`, ...g });
const hook = (hook: string, session: string, type = "", last = ""): Ev => ({ at: `t${++n}`, hook, session, type, last });
const start = (step: string, session: string): Ev => own({ kind: "start", step, session, worktree: `/wt/${step}`, branch: `graphene/r1/${step}` });
const states = (r: Run) => Object.fromEntries(r.steps.map((s) => [s.id, s.state]));

test("a fan-out starts at once; the join waits for both; the step that leaves asks for its click", () => {
  let r = fold(run(), []);
  assert.deepEqual(next(r).map((s) => s.id), ["s1", "s2"]);
  const evs = [start("s1", "a"), start("s2", "b"), hook("Stop", "a")];
  r = fold(run(), evs);
  assert.deepEqual(states(r), { s1: "done", s2: "working", s3: "waiting", s4: "waiting" });
  assert.deepEqual(next(r), []);
  evs.push(hook("Stop", "b"));
  r = fold(run(), evs);
  assert.equal(r.steps[1]!.checked, "running"); // its turn is over, its check not yet
  assert.deepEqual(toCheck(r).map((s) => s.id), ["s2"]);
  evs.push(own({ kind: "check", session: "b", ok: true, line: "3 passed" }));
  r = fold(run(), evs);
  assert.deepEqual([r.steps[1]!.state, r.steps[1]!.checkLine], ["done", "3 passed"]);
  assert.deepEqual(next(r).map((s) => s.id), ["s3"]);
  evs.push(start("s3", "c"), hook("Stop", "c"));
  r = fold(run(), evs);
  assert.deepEqual([r.steps[3]!.state, next(r), r.stage], ["asks", [], "review"]); // nothing leaves without a click: it waits for it at Review
  evs.push(own({ kind: "approve", step: "s4" }));
  assert.deepEqual(next(fold(run(), evs)).map((s) => s.id), ["s4"]);
  evs.push(start("s4", "d"));
  assert.equal(fold(run(), evs).stage, "run"); // let go, it is at work: Run again
  evs.push(hook("Stop", "d"));
  r = fold(run(), evs);
  assert.equal(r.stage, "review");
  assert.equal(r.ended, evs.at(-1)!.at);
});

test("a folder that is not a git repository runs its steps one at a time", () => {
  assert.deepEqual(next(fold(run(""), [])).map((s) => s.id), ["s1"]);
  assert.deepEqual(next(fold(run(""), [start("s1", "a")])), []);
  assert.deepEqual(next(fold(run(""), [start("s1", "a"), hook("Stop", "a")])).map((s) => s.id), ["s2"]);
});

test("a permission prompt is needs you at once, its answer is working again, and a denial stays needs you", () => {
  const evs = [start("s1", "a"), hook("PreToolUse", "a"), hook("PermissionRequest", "a")];
  assert.equal(fold(run(), evs).steps[0]!.state, "needs you");
  evs.push(hook("Notification", "a", "permission_prompt"));
  assert.equal(fold(run(), evs).steps[0]!.state, "needs you");
  evs.push(hook("PostToolUse", "a"));
  assert.equal(fold(run(), evs).steps[0]!.state, "working");
  evs.push(hook("Notification", "a", "idle_prompt")); // idle is not a question
  assert.equal(fold(run(), evs).steps[0]!.state, "working");
  evs.push(hook("PermissionRequest", "a")); // answered "No": Claude Code waits for words, with no line of its own
  assert.equal(fold(run(), evs).steps[0]!.state, "needs you");
  evs.push(hook("UserPromptSubmit", "a"));
  assert.equal(fold(run(), evs).steps[0]!.state, "working");
});

test("an approved command still running is working, not needs you: Claude Code's own record says so before any hook does", () => {
  const T = Date.parse("2026-12-28T06:30:40Z"), at = (s: number) => new Date(T + s * 1000).toISOString();
  const line = (s: number, hook: string, type = ""): Ev => ({ at: at(s).replace(/\.\d+Z/, "Z"), hook, session: "a", type, last: "" });
  const rec = (status: string, s: number) => new Map([["a", { status, updated: T + s * 1000 }]]);
  const evs: Ev[] = [{ ...start("s1", "a"), at: at(0) }, line(2, "PreToolUse"), line(2, "PermissionRequest")];
  const now = () => fold(run(), evs), says = (r: ReturnType<typeof rec>, read = [...r.values()][0]!.updated) => recorded(now(), evs, r, read);
  assert.equal(now().steps[0]!.state, "needs you");
  assert.deepEqual(says(rec("waiting", 2.4)), []); // it waits, as the hook said
  assert.deepEqual(says(rec("busy", 2.4)), []); // a hook's time is to the second: this busy may be from before the prompt
  evs.push(line(8, "Notification", "permission_prompt")); // the same prompt, said again: no newer than its request
  const [answered] = says(rec("busy", 8.2));
  assert.deepEqual(answered, { at: at(8.2), session: "a", waiting: false });
  evs.push({ at: answered!.at, kind: "record", session: "a", waiting: false });
  assert.equal(now().steps[0]!.state, "working"); // the command runs, for as long as it takes
  assert.deepEqual(says(rec("busy", 8.2)), []); // said once
  assert.deepEqual(says(rec("waiting", 8.6)), [{ at: at(8.6), session: "a", waiting: true }]); // a second prompt was queued behind it
  evs.push({ at: at(8.6), kind: "record", session: "a", waiting: true });
  assert.equal(now().steps[0]!.state, "needs you");
  evs.push(line(20, "PostToolUse")); // of the first of two commands asked for at once: the second still waits, its record unchanged
  assert.equal(now().steps[0]!.state, "working");
  assert.deepEqual(says(rec("waiting", 8.6), T + 20_500), []); // read too soon after the line to tell
  assert.deepEqual(says(rec("waiting", 8.6), T + 21_200), [{ at: at(21.2), session: "a", waiting: true }]);
  assert.deepEqual(says(rec("idle", 30)), []); // idle says nothing: a denial stays needs you, a turn's end is its Stop's to say
  evs.push(line(31, "Stop"));
  assert.deepEqual(says(rec("waiting", 40)), []); // over
  evs.push({ at: at(41), kind: "record", session: "a", waiting: true });
  assert.equal(now().steps[0]!.state, "done");
});

test("a closed terminal or a session's end before the turn ended is stopped; after it, nothing changes", () => {
  let r = fold(run(), [start("s1", "a"), own({ kind: "closed", session: "a" }), start("s2", "b"), hook("SessionEnd", "b", "other")]);
  assert.deepEqual([r.steps[0]!.state, r.steps[0]!.why, r.steps[1]!.state], ["stopped", "its terminal closed before its turn ended", "stopped"]);
  r = fold(run(), [start("s1", "a"), hook("Stop", "a"), own({ kind: "closed", session: "a" }), hook("SessionEnd", "a", "prompt_input_exit")]);
  assert.equal(r.steps[0]!.state, "done");
  r = fold(run(), [start("s1", "a"), own({ kind: "failed", step: "s2", line: "conflict merging graphene/r1/s0: app.py" })]);
  assert.deepEqual([r.steps[1]!.state, r.steps[1]!.why], ["failed", "conflict merging graphene/r1/s0: app.py"]);
});

test("a step whose check failed is at work again when told more in its terminal; a done one stays done", () => {
  const evs = [start("s2", "b"), hook("Stop", "b"), own({ kind: "check", session: "b", ok: false, line: "1 failed" }), hook("UserPromptSubmit", "b")];
  let r = fold(run(), evs);
  assert.deepEqual([r.steps[1]!.state, r.steps[1]!.checked, r.steps[1]!.why], ["working", "", ""]);
  evs.push(hook("Stop", "b"));
  assert.equal(fold(run(), evs).steps[1]!.checked, "running");
  r = fold(run(), [start("s1", "a"), hook("Stop", "a"), hook("UserPromptSubmit", "a")]);
  assert.equal(r.steps[0]!.state, "done");
});

test("a retry is a new attempt with a new session; a resume keeps the session; old sessions' lines are passed over", () => {
  const evs = [start("s1", "a"), own({ kind: "closed", session: "a" }), start("s1", "b"), hook("Stop", "a")];
  let r = fold(run(), evs);
  assert.deepEqual([r.steps[0]!.session, r.steps[0]!.attempts.map((a) => a.session), r.steps[0]!.state], ["b", ["a", "b"], "working"]);
  evs.push(own({ kind: "closed", session: "b" }), own({ kind: "start", step: "s1", session: "b", worktree: "/wt/s1", branch: "x", resume: true }));
  r = fold(run(), evs);
  assert.deepEqual([r.steps[0]!.attempts.length, r.steps[0]!.state], [2, "working"]);
});

test("a reload in the middle: the stored run, whatever it says, and the same lines fold to the same run", () => {
  const evs = [start("s1", "a"), start("s2", "b"), hook("PermissionRequest", "b")];
  const once = fold(run(), evs);
  const stale = { ...once, stage: "review" as const, steps: once.steps.map((s) => ({ ...s, state: "done" as const })) };
  assert.deepEqual(fold(stale, evs), once);
  assert.deepEqual(states(once), { s1: "working", s2: "needs you", s3: "waiting", s4: "waiting" });
});

test("a merge and the goal's check fold onto the run", () => {
  const r = fold(run(), [start("s1", "a"), hook("Stop", "a"), own({ kind: "merged", step: "s1", ok: false, line: "conflicts in app.py" }), own({ kind: "goal", ok: null, line: "" })]);
  assert.deepEqual([r.steps[0]!.merged, r.steps[0]!.conflict, r.checked], [false, "conflicts in app.py", "running"]);
});

test("a step is sent its prompt, its answers (the default unless chosen), a retry's last words, and to commit", () => {
  const s = drafted(plan("s1", [], { questions: [{ text: "CSV or Excel", options: ["CSV", "Excel"], default: "CSV" }, { text: "Tabs", options: ["2", "4"], default: "2", answer: "4" }] }));
  assert.equal(promptOf(s, { git: true }), "Do s1.\n\nCSV or Excel: CSV\nTabs: 4\n\nThis step works in a git worktree of the folder made for it: the current directory. Read and change files here, by paths from it, and nowhere else, even where the words above name the folder by its own path. When you are done, commit your work here with git.");
  assert.equal(promptOf(s, { git: false, lastWords: "2 tests fail." }), "Do s1.\n\nCSV or Excel: CSV\nTabs: 4\n\nAn earlier try at this step ended with these words:\n2 tests fail.\n\nThis folder is not a git repository: change its files in place. Do not run git init and do not commit.");
  assert.equal(lastWords([hook("Stop", "a", "", "first"), hook("Stop", "b", "", "other"), hook("Stop", "a", "", "second")], "a"), "second");
  // a check the person set in the pane is one the prompt never named: a retry told it had failed called it no part of its request
  assert.match(promptOf({ ...s, check: "npm test && test -f CHANGELOG.md" }, { git: true }),
               /\n\nOnce your turn ends, this step is checked with this command, run where you work: npm test && test -f CHANGELOG\.md\nIt is done when that passes\.\n\nThis step works in a git worktree/);
});

test("a turn that ends with an agent still at work in the background is not the step's end, and its check waits for the next", () => {
  const evs = [start("s2", "b"), { ...hook("Stop", "b", "", "The subagent is writing the tests."), busy: true }];
  let r = fold(run(), evs);
  assert.deepEqual([r.steps[1]!.state, r.steps[1]!.checked, toCheck(r)], ["working", "", []]);
  evs.push(hook("PermissionRequest", "b")); // the agent's own prompt comes on its session
  assert.equal(fold(run(), evs).steps[1]!.state, "needs you");
  evs.push(hook("PostToolUse", "b"), hook("Stop", "b"));
  r = fold(run(), evs);
  assert.deepEqual([r.steps[1]!.checked, toCheck(r).map((s) => s.id)], ["running", ["s2"]]);
});

test("a run with a step stopped or failed stays at Run, never Review, until each is retried and done", () => {
  const evs = [start("s1", "a"), start("s2", "b"), hook("Stop", "a"), own({ kind: "stopped", step: "s2" })];
  const r = fold({ ...run(), steps: [plan("s1"), plan("s2")].map(drafted), stage: "run" }, evs);
  assert.deepEqual([states(r), r.stage, r.ended], [{ s1: "done", s2: "stopped" }, "run", ""]);
  const again = fold({ ...run(), steps: [plan("s1"), plan("s2")].map(drafted), stage: "run" }, [...evs, start("s2", "c"), hook("Stop", "c")]);
  assert.equal(again.stage, "review");
});

test("the status bar counts a run's steps at work, never its planner or a step whose turn ended", () => {
  const r = fold({ ...run(), steps: [plan("s1"), plan("s2"), plan("s3")].map(drafted), stage: "run" }, [start("s1", "a"), start("s2", "b"), start("s3", "c"), hook("Stop", "a"), hook("PermissionRequest", "b")]);
  assert.deepEqual([states(r), workingSteps(r)], [{ s1: "done", s2: "needs you", s3: "working" }, 2]);
  assert.equal(workingSteps({ ...r, stage: "review" }), 0);
});

test("a merged step whose worktree git would not remove says so in one line with its path; a later merge that cleared it says nothing", () => {
  const left = "its worktree stays at /wt/s1, with files nobody committed: git worktree remove /wt/s1 once they can go";
  const r = fold({ ...run(), steps: [plan("s1"), plan("s2")].map(drafted), stage: "run" }, [start("s1", "a"), hook("Stop", "a"), own({ kind: "merged", step: "s1", ok: true, line: "", left })]);
  assert.deepEqual([r.steps[0]!.merged, r.steps[0]!.left], [true, left]);
  assert.equal(fold(r, []).steps[0]!.left, undefined, "folded again from no events: nothing kept from the stored copy");
});
