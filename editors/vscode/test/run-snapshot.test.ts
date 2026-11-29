import assert from "node:assert/strict";
import { test } from "node:test";
import { besideLine, clock, runLine, runSnapshot } from "../src/runs/snapshot.ts";
import { headerFor, planAgain, runMain } from "../src/graph/words.ts";
import { MERGED_ANYWAY } from "../src/runs/schedule.ts";
import { drafted, type PlanStep, type Run } from "../src/runs/types.ts";
import { checkLines, checkMark, cornerMark, ownChip, receiptSays, stateMark } from "../src/graph/marks.ts";
import { snapshot } from "../src/sessions/snapshot.ts";
import { read } from "./sessions.ts";

const step = (id: string, waits: string[], over: Partial<PlanStep> = {}): PlanStep =>
  ({ id, title: `step ${id}`, prompt: `do ${id}, whole`, files: [`${id}.py`], waits_for: waits, check: null, questions: [], leaves: false, ...over });
// a fan-out from s1 to s2 and s3, and a join of both in s4, with a question on s2
const run = (over: Partial<Run> = {}): Run => ({
  schema: 1, id: "r1", goal: "export the inventory", folder: "/work/app", created: "2026-11-28T23:00:00.000Z", stage: "plan",
  planner: { session: "p-1", started: "2026-11-28T23:00:00.000Z", ended: "2026-11-28T23:00:42.000Z", error: "" }, stopAfterPlan: true,
  steps: [step("s1", []), step("s2", ["s1"], { questions: [{ text: "CSV or Excel", options: ["CSV", "Excel"], default: "CSV", answer: null }] }), step("s3", ["s1"]), step("s4", ["s2", "s3"], { check: "pytest -q" })].map(drafted),
  check: "python -m pytest -q", checked: "", checkLine: "", base: "main", started: "", ended: "", ...over,
});
const NOW = Date.parse("2026-11-28T23:01:00.000Z");

test("a drafted plan: the planning card, a drafted card a step, the fan-out and the join, and the goal's check last", () => {
  const s = runSnapshot(run(), new Map(), NOW);
  assert.deepEqual(s.tasks.map((t) => [t.id, t.card?.kind, t.state]), [
    ["r1/plan", "plan", "done"], ["r1/s1", "step", "proposed"], ["r1/s2", "step", "proposed"], ["r1/s3", "step", "proposed"], ["r1/s4", "step", "proposed"], ["r1/check", "check", "proposed"],
  ]);
  assert.deepEqual(s.edges.map(([a, b]) => `${a}>${b}`).sort(), ["r1/plan>r1/s1", "r1/s1>r1/s2", "r1/s1>r1/s3", "r1/s2>r1/s4", "r1/s3>r1/s4", "r1/s4>r1/check"].sort());
  const s4 = s.tasks.find((t) => t.id === "r1/s4")!;
  assert.deepEqual(s4.needs, ["r1/s2", "r1/s3"]);
  assert.equal(s4.full, "do s4, whole");
  assert.equal(s4.card?.sent?.prompt, "do s4, whole");
  assert.deepEqual(s4.scope, ["s4.py"]);
  assert.equal(s4.check, "pytest -q");
  assert.equal(s4.card?.says, "drafted");
  assert.deepEqual(s.tasks.slice(1, 5).map((t) => t.note), ["", "waits for step s1", "waits for step s1", "waits for step s2 and step s3"], "a drafted step says what it waits for");
  assert.equal(stateMark(s4), "suggested", "the canvas's dashed ring");
  const check = s.tasks.at(-1)!;
  assert.equal(check.command, "python -m pytest -q");
  assert.deepEqual(check.needs, ["r1/s4"], "it waits for every step nothing else waits for");
  assert.deepEqual(s.questions, [{ id: "r1/s2/q1", text: "CSV or Excel", default: "CSV", options: ["CSV", "Excel"], about: "r1/s2", kind: "question" }]);
  assert.equal(s.tasks[0]!.note, "0:42 · 4 steps · 1 question");
  assert.equal(s.goal, "export the inventory");
  assert.deepEqual(s.runInfo, { id: "r1", stage: "plan", planning: false, plan: { seconds: 42, steps: 4, questions: 1, error: "", unasked: "" }, stopAfterPlan: true,
    started: "", ended: "", base: "main", worktrees: 0, merged: [], check: { command: "python -m pytest -q", verdict: "", line: "" }, conflict: "", conflicts: [], unbegun: [], beside: "" });
  assert.equal(s.totals?.waiting, 0, "a drafted step waits for nothing: nothing has started");
  assert.equal(s.totals?.done, 1);
});

test("an answered question is sent with its answer, so its badge and its pane say it and it can be changed back", async () => {
  const { questionOn, startAnswers } = await import("../src/graph/words.ts");
  const r = run();
  r.steps[1]!.questions[0]!.answer = "Excel";
  const s = runSnapshot(r, new Map(), NOW);
  assert.deepEqual(s.questions, [{ id: "r1/s2/q1", text: "CSV or Excel", default: "CSV", options: ["CSV", "Excel"], about: "r1/s2", kind: "question", answer: "Excel" }]);
  assert.equal(questionOn(s, "r1/s2"), undefined, "answered: no longer open, so its card does not say it asks");
  assert.equal(startAnswers(s), "", "nor does Run take its default");
  assert.equal(questionOn(runSnapshot(run(), new Map(), NOW), "r1/s2")?.id, "r1/s2/q1");
});

test("while it plans: one card that says so; a plan that did not come says why in one line", () => {
  const planning = runSnapshot(run({ steps: [], planner: { session: "p-1", started: "2026-11-28T23:00:00.000Z", ended: "", error: "" } }), new Map(), NOW);
  assert.deepEqual(planning.tasks.map((t) => [t.id, t.state, t.card?.says, t.note]), [["r1/plan", "running", "planning", "planning…"]]);
  assert.equal(planning.runInfo?.planning, true);
  assert.equal(planning.runInfo?.plan.seconds, null);
  const failed = runSnapshot(run({ steps: [], planner: { session: "p-1", started: "2026-11-28T23:00:00.000Z", ended: "2026-11-28T23:00:09.000Z", error: "step s2 has no prompt" } }), new Map(), NOW);
  assert.equal(failed.tasks[0]!.note, "step s2 has no prompt");
  assert.equal(stateMark(failed.tasks[0]!), "back");
  assert.equal(failed.runInfo?.plan.error, "step s2 has no prompt");
});

test("an answered question keeps its answer; a step's states in the drawing's words", () => {
  const r = run({ stage: "run" });
  r.steps[1]!.questions[0]!.answer = "Excel";
  Object.assign(r.steps[0]!, { state: "done" });
  Object.assign(r.steps[1]!, { state: "needs you" });
  Object.assign(r.steps[2]!, { state: "failed", why: "its check failed" });
  Object.assign(r.steps[3]!, { state: "waiting" });
  const s = runSnapshot(r, new Map(), NOW);
  assert.equal(s.questions[0]!.answer, "Excel");
  const by = (id: string) => s.tasks.find((t) => t.id === `r1/${id}`)!;
  assert.deepEqual(["s1", "s2", "s3", "s4"].map((id) => stateMark(by(id))), ["over", "you", "back", "waiting"]);
  assert.equal(by("s4").note, "waits for step s2 and step s3");
  assert.equal(by("s3").note, "its check failed");
  assert.equal(by("check").state, "waiting");
});

test("a step's session folds in: its receipt on the step's card, its agents as cards under it", async () => {
  const m = await read("subagents.jsonl");
  const r = run({ stage: "run" });
  Object.assign(r.steps[0]!, { state: "working", session: m.id });
  const s = runSnapshot(r, new Map([[m.id, m]]), NOW);
  const s1 = s.tasks.find((t) => t.id === "r1/s1")!;
  assert.equal(s1.card?.session, m.id);
  assert.ok(s1.card?.receipt, "the step's card has its session's receipt");
  assert.equal(s1.card?.sent?.prompt, "do s1, whole", "and still says what the step was sent");
  const agents = s.tasks.filter((t) => t.card?.kind === "subagent" || t.card?.kind === "workflow");
  assert.ok(agents.length > 0);
  // under the step itself, or under the card that launched it: a workflow's agents fan out from the workflow's card
  const under = (id: string, seen = new Set<string>()): boolean => s.edges.some(([x, y]) => y === id && !seen.has(x) && (x === "r1/s1" || under(x, seen.add(id))));
  for (const a of agents) assert.ok(under(a.id), `${a.id} hangs under the step`);
  assert.ok(agents.some((a) => s.edges.some(([x, y]) => x === "r1/s1" && y === a.id)), "the agents the step launched itself hang from it directly");
  assert.ok(!s.tasks.some((t) => t.id === `${m.id.slice(-12)}/r1`), "its first request card is the step's own");
  assert.ok(s.edges.every(([x, y]) => s.tasks.some((t) => t.id === x) && s.tasks.some((t) => t.id === y)), "no line to a card that is not drawn");
});

test("a step's commits are not cards on a run's page, nor the planner's: they are in its Changed tab and its diff", async () => {
  const m = await read("commits.jsonl");
  const alone = snapshot([m], NOW);
  assert.ok(alone.tasks.some((t) => t.card?.kind === "commit"), "on its own page the session's commits are cards");
  const r = run({ stage: "run", planner: { session: m.id, started: "2026-11-28T23:00:00.000Z", ended: "2026-11-28T23:00:42.000Z", error: "" } });
  Object.assign(r.steps[0]!, { state: "done", session: m.id });
  const s = runSnapshot(r, new Map([[m.id, m]]), NOW);
  assert.deepEqual(s.tasks.filter((t) => t.card?.kind === "commit").map((t) => t.id), []);
  assert.ok(s.tasks.some((t) => t.card?.kind === "subagent"), "its agents stay cards under it");
  assert.ok((s.tasks.find((t) => t.id === "r1/s1")!.card?.receipt?.changed.length ?? 0) > 0, "what it committed is in its Changed tab");
  assert.ok(s.edges.every(([x, y]) => s.tasks.some((t) => t.id === x) && s.tasks.some((t) => t.id === y)), "no line to a card that is not drawn");
});

test("clock", () => {
  assert.equal(clock(42), "0:42");
  assert.equal(clock(727), "12:07");
});

test("a run in Home's one line", () => {
  assert.equal(runLine(run()), "Plan · 4 steps · 1 question");
  assert.equal(runLine(run({ planner: { session: "", started: "x", ended: "", error: "" } })), "planning…");
  assert.equal(runLine(run({ planner: { session: "", started: "x", ended: "y", error: "the planner answered nothing" } })), "no plan: the planner answered nothing");
  const going = run({ stage: "run" });
  going.steps[0]!.state = "done";
  assert.equal(runLine(going), "Run · 1 of 4 done");
});

test("a step's own check, run once its turn ended, is its chip's tick or cross when its session ran no test to say it", () => {
  const ran = (checked: "passed" | "failed", state: "done" | "failed") =>
    runSnapshot(run({ stage: "run", steps: run().steps.map((x) => (x.id === "s4" ? { ...x, state, session: "u4", check: "grep -q Usage README.md", checked, checkLine: "" } : x)) }), new Map(), NOW)
      .tasks.find((t) => t.id === "r1/s4")!;
  assert.deepEqual([ran("passed", "done").checked.after, checkMark(ran("passed", "done")).box], ["passed", "passed"]);
  assert.deepEqual([ran("failed", "failed").checked.after, checkMark(ran("failed", "failed")).box], ["failed", "failed"]);
  assert.equal(runSnapshot(run(), new Map(), NOW).tasks.find((t) => t.id === "r1/s4")!.checked.after, null, "drafted: not run yet");
});

test("a step's chip once its own check ran: its suite and verdict in words as a receipt names the suite, else its command cut at whole words; its hover the whole command and its line", () => {
  const s4 = (check: string, checked: "passed" | "failed" | "", checkLine = "") =>
    runSnapshot(run({ stage: "run", steps: run().steps.map((x) => (x.id === "s4" ? { ...x, state: checked === "failed" ? "failed" : checked ? "done" : "working", session: "u4", check, checked, checkLine } : x)) }), new Map(), NOW)
      .tasks.find((t) => t.id === "r1/s4")!;
  assert.deepEqual(ownChip(s4("python3 -m unittest discover -s tests -v", "passed", "Ran 3 tests in 0.001s, OK"), 18),
                   { words: "unittest passed", hover: "python3 -m unittest discover -s tests -v · Ran 3 tests in 0.001s, OK" });
  assert.equal(ownChip(s4("uv run pytest -q tests/test_a.py", "failed", "1 failed in 0.20s"), 18)!.words, "pytest failed");
  assert.equal(ownChip(s4("npm ci && npm test", "passed"), 18)!.words, "npm test passed");
  assert.deepEqual(ownChip(s4("grep -q Usage README.md", "passed"), 18), { words: "grep -q Usage…", hover: "grep -q Usage README.md" }, "no suite: its command, whole words first");
  assert.equal(ownChip(s4("test -f x", "failed"), 18)!.words, "test -f x");
  assert.equal(ownChip(s4("python3 -m unittest", ""), 18), null, "not run yet: the chip it has now");
});

test("a step merged over its own check that failed wears its cross, never its session's pytest passed, and is not counted done", () => {
  const ran = (checked: "passed" | "failed") => {
    const s = runSnapshot(run({ stage: "run", steps: run().steps.map((x) => (x.id === "s4" ? { ...x, state: "done", merged: checked === "failed", session: "u4", check: "pytest -q tests/test_s4.py", checked, checkLine: "1 failed" } : x)) }), new Map(), NOW);
    const t = s.tasks.find((x) => x.id === "r1/s4")!;
    t.card!.receipt = { tests: "passed", checks: [], changed: [] } as unknown as NonNullable<NonNullable<typeof t.card>["receipt"]>; // its session saw pytest pass
    return { s, t };
  };
  const { s, t } = ran("failed");
  assert.equal(receiptSays(t), false, "the chip is the check Graphene ran, not the session's tests");
  assert.equal(checkMark(t).box, "failed");
  assert.equal(cornerMark(t), "", "no tick in its corner");
  assert.equal(s.totals?.done, 1, "the plan card alone: the step merged anyway is not done well");
  const good = ran("passed");
  assert.deepEqual([checkMark(good.t).box, cornerMark(good.t), good.s.totals?.done], ["passed", "landed", 2]);
  const t1 = runSnapshot(run({ stage: "run" }), new Map(), NOW).tasks.find((x) => x.id === "r1/s1")!;
  t1.card!.receipt = { tests: "passed", checks: [], changed: [] } as unknown as NonNullable<NonNullable<typeof t1.card>["receipt"]>;
  assert.equal(receiptSays(t1), true, "a step whose own check has not run: its session's tests stand");
});

test("a step's own check says it ran where the step worked, never in a clean copy: launch.ts runs it in the worktree or the folder", () => {
  const s4 = (checked: "passed" | "", state: "done" | "working") =>
    runSnapshot(run({ stage: "run", steps: run().steps.map((x) => (x.id === "s4" ? { ...x, state, session: "u4", check: "grep -q Usage README.md", checked, checkLine: "" } : x)) }), new Map(), NOW)
      .tasks.find((t) => t.id === "r1/s4")!;
  assert.equal(checkMark(s4("passed", "done")).words, "passed after the work, where the step worked");
  assert.equal(checkMark(s4("", "working")).words, "runs where the step worked when the agent says done");
  assert.doesNotMatch(checkLines(s4("passed", "done")).map((x) => x.line).join(" · "), /clean copy/);
});

test("a step merged though its check failed keeps that cross on its chip and says so under it, though its session's tests passed", () => {
  const s4 = runSnapshot(run({ stage: "review", steps: run().steps.map((x) => (x.id === "s4" ? { ...x, state: "done", session: "u4", check: "pytest", checked: "failed", checkLine: "1 failed", merged: true, why: MERGED_ANYWAY } : x)) }), new Map(), NOW)
    .tasks.find((t) => t.id === "r1/s4")!;
  s4.card!.receipt = { tests: "passed", checks: [] } as unknown as NonNullable<typeof s4.card>["receipt"]; // its session ran pytest tests/test_a.py, passed
  assert.equal(receiptSays(s4), false, "the chip is the step's own check, not the session's tests");
  assert.deepEqual([checkMark(s4).box, s4.note], ["failed", "merged though its check failed"], "its cross, and the line under its card");
});

test("a step merged though its check failed whose worktree stayed says both: the leftover line is not hidden by the why", () => {
  const left = "its worktree stays at /tmp/w/s4 · git worktree remove /tmp/w/s4 once they can go";
  const s4 = runSnapshot(run({ stage: "review", steps: run().steps.map((x) => (x.id === "s4" ? { ...x, state: "done", session: "u4", check: "pytest", checked: "failed", checkLine: "1 failed", merged: true, why: MERGED_ANYWAY, left } : x)) }), new Map(), NOW)
    .tasks.find((t) => t.id === "r1/s4")!;
  assert.equal(s4.why, `${MERGED_ANYWAY} · ${left}`);
});

test("the planner's session folds onto the plan card, which keeps its count and time", async () => {
  const m = await read("requests.jsonl");
  const s = runSnapshot(run({ planner: { session: m.id, started: "2026-11-28T23:00:00.000Z", ended: "2026-11-28T23:00:42.000Z", error: "" } }), new Map([[m.id, m]]), NOW);
  const p = s.tasks[0]!;
  assert.equal(p.note, "0:42 · 4 steps · 1 question");
  assert.equal(p.card?.session, m.id);
  assert.equal(p.card?.began, "2026-11-28T23:00:00.000Z");
  assert.equal(p.card?.sent?.prompt, "export the inventory", "it was sent the goal");
  assert.equal(p.card?.receipt, null, "a planner changes nothing: no receipt");
});

test("the whole goal's card: the canvas's last card, after the work on this machine and before a step that leaves it, its line as its check says", () => {
  const push = drafted(step("s5", ["s4"], { leaves: true, title: "Open a draft PR" }));
  const s = runSnapshot(run({ steps: [...run().steps, push] }), new Map(), NOW);
  const goal = s.tasks.find((t) => t.id === "r1/check")!;
  assert.equal(goal.title, "The whole goal");
  assert.deepEqual([goal.agent, goal.card!.sent?.prompt], ["the goal's check", "python -m pytest -q"], "no agent ran it: the pane says the goal's check, and its command whole");
  assert.deepEqual(goal.needs, ["r1/s4"], "not the push: it waits for nothing of the goal's check");
  assert.equal(goal.check, "python -m pytest -q");
  assert.equal(goal.note, "runs once every step has landed");
  const said = (o: Partial<Run>) => runSnapshot(run({ stage: "review", ...o }), new Map(), NOW).tasks.find((t) => t.id === "r1/check")!;
  assert.deepEqual([said({ checked: "passed", checkLine: "41 passed in 2.10s" }).note, said({ checked: "passed" }).state], ["41 passed in 2.10s", "done"]);
  assert.equal(said({ checked: "failed", checkLine: "1 failed" }).note, "1 failed", "its verdict is its card's own words, said once");
  assert.equal(said({ checked: "running" }).note, "checking the whole goal…");
  assert.deepEqual([said({ checked: "passed", checkLine: "ℹ pass 12, ℹ fail 0" }).card!.sent?.returned, said({ checked: "running" }).card!.sent?.returned],
                   ["ℹ pass 12, ℹ fail 0", ""], "Returned is the check's line once it ran, never a final message its file does not hold");
  assert.equal(runSnapshot(run({ check: null }), new Map(), NOW).tasks.find((t) => t.id === "r1/check")!.note, "the plan names no check", "at Plan, where one can be added");
  assert.equal(runSnapshot(run({ check: null, stage: "review" }), new Map(), NOW).tasks.find((t) => t.id === "r1/check"), undefined, "once it runs, no card waits for a check that never comes");
  const merge = runSnapshot(run({ stage: "review", steps: run().steps.map((x) => (x.id === "s2" ? { ...x, state: "done", conflict: "conflicts in app.py" } : x)) }), new Map(), NOW);
  const s2 = merge.tasks.find((t) => t.id === "r1/s2")!;
  assert.deepEqual([s2.state, s2.why, s2.note], ["came back", "conflicts in app.py", ""], "a merge that did not go: not landed, its own line, the step's last words not replaced");
  assert.deepEqual(merge.runInfo!.conflicts, ["s2"]);
});

test("a step's Changed has the files its branch's diff has as well as its tool calls': a file a shell command wrote, a move", async () => {
  const { withDiff } = await import("../src/runs/snapshot.ts");
  const tool = [{ file: "calc.py", how: "edited" as const, outside: false }];
  const diff = { files: [{ path: "calc.py", status: "M" }, { path: "notes.md", status: "M" }, { path: "new/place.py", status: "R" }, { path: "gone.py", status: "D" }], stat: "" };
  assert.deepEqual(withDiff(tool, diff).map((c) => [c.file, c.how]), [["calc.py", "edited"], ["notes.md", "edited"], ["new/place.py", "created"], ["gone.py", "deleted"]]);
  assert.deepEqual(withDiff(tool, undefined), tool, "outside git: tool calls alone");
});

test("a run started where another is at work says so in one calm line, and with no git that both change the folder itself; nothing holds it", () => {
  const going = run({ id: "r0", goal: "add a CSV export to the inventory report, with tests for every column", stage: "run",
                      steps: run().steps.map((x) => (x.id === "s1" ? { ...x, state: "working", session: "u1" } : x)) });
  const fresh = run({ id: "r2", goal: "rename the counter" });
  assert.equal(besideLine(fresh, [going, fresh]), "another run is at work in this folder: add a CSV export to the inventory report, with…");
  assert.equal(besideLine({ ...fresh, base: "" }, [{ ...going, base: "" }]), "another run is at work in this folder: add a CSV export to the inventory report, with…, and with no git here both change this folder itself");
  assert.equal(besideLine(fresh, [{ ...going, folder: "/work/other" }]), "", "another folder's run is not this one's business");
  assert.equal(besideLine(fresh, [{ ...going, stage: "review" }]), "", "a run that is over works no more");
  assert.equal(besideLine(fresh, [run({ id: "r0" })]), "", "a run still at Plan changes nothing");
  assert.equal(besideLine({ ...fresh, stage: "review" }, [going]), "", "a run that is over has nothing left to change");
  const s = runSnapshot(fresh, new Map(), NOW, new Map(), besideLine(fresh, [going]));
  assert.equal(headerFor(s).auto, besideLine(fresh, [going]), "said under the page's goal");
  assert.equal(headerFor(runSnapshot(fresh, new Map(), NOW)).auto, "");
  assert.equal(s.runInfo?.stage, "plan", "and nothing about the run changes: Run is still there to press");
});

test("a plan without the question its goal asked for says so under the Plan stage, with Plan again beside it, and Run still the header's act", () => {
  const goal = "export the inventory; ask me whether it is CSV or Excel, CSV by default";
  const bare = run({ goal, steps: run().steps.map((x) => ({ ...x, questions: [] })) });
  const s = runSnapshot(bare, new Map(), NOW), r = s.runInfo!;
  assert.equal(r.plan.unasked, "the goal asked for a question and the plan has none");
  assert.equal(headerFor(s).stages[0]!.note, "the goal asked for a question and the plan has none");
  assert.deepEqual([planAgain(r)?.act, planAgain(r)?.label], ["replan", "Plan again"]);
  assert.deepEqual([runMain(r, s.tasks)?.act, runMain(r, s.tasks)?.main], ["run", true], "nothing holds the plan: it runs as drafted if the person likes");
  const asked = runSnapshot(run({ goal }), new Map(), NOW).runInfo!;
  assert.deepEqual([asked.plan.unasked, planAgain(asked)], ["", null], "it carries the question");
  assert.equal(runSnapshot({ ...bare, stage: "run" }, new Map(), NOW).runInfo!.plan.unasked, "", "once it runs, the plan is as it was sent");
  assert.equal(runSnapshot({ ...bare, planner: { ...bare.planner, ended: "" } }, new Map(), NOW).runInfo!.plan.unasked, "", "while it plans, nothing to say yet");
  const failed = runSnapshot({ ...bare, steps: [], planner: { ...bare.planner, error: "the planner did not answer in JSON" } }, new Map(), NOW).runInfo!;
  assert.deepEqual([failed.plan.unasked, planAgain(failed)], ["", null], "no plan came: its error says so, and the one Plan again is the header's");
});
