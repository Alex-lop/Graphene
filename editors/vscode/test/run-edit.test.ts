import assert from "node:assert/strict";
import { test } from "node:test";
import { add, answer, checkRun, drop, editPrompt, goalDue, goesUnchecked, goalOnItsOwn, launchAct, runOfPage, link, pageEdit, planFromText, planText, rename, runEdit, stepOf, unlink, withPlan, type Acts, type FromRunPage } from "../src/runs/edit.ts";
import { drafted, type Plan, type PlanStep, type Run } from "../src/runs/types.ts";

const step = (id: string, waits: string[], over: Partial<PlanStep> = {}): PlanStep =>
  ({ id, title: `step ${id}`, prompt: `do ${id}`, files: [`${id}.py`], waits_for: waits, check: null, questions: [], leaves: false, ...over });
const run = (): Run => ({
  schema: 1, id: "r1", goal: "export the inventory", folder: "/work/app", created: "", stage: "plan",
  planner: { session: "", started: "", ended: "", error: "" }, stopAfterPlan: true,
  steps: [step("s1", []), step("s2", ["s1"], { questions: [{ text: "Which format?", options: ["--format json|csv", "two flags"], default: "two flags", answer: null }] }),
          step("s3", ["s1"]), step("s4", ["s2", "s3"], { check: "pytest -q", leaves: true })].map(drafted),
  check: "python -m pytest -q", checked: "", checkLine: "", base: "main", started: "", ended: "",
});
const waits = (r: Run) => Object.fromEntries(r.steps.map((s) => [s.id, s.waits_for]));

test("rename: five words at most; an empty name changes nothing", () => {
  const r = run();
  assert.equal(rename(r, "s1", "Add the JSON export to the command line").steps[0]!.title, "Add the JSON export to");
  assert.equal(rename(r, "s1", "  "), r);
  assert.equal(rename(r, "s9", "x"), r);
});

test("edit a prompt, whole; a started step's prompt was sent and stays", () => {
  const r = run();
  assert.equal(editPrompt(r, "s2", "line one\nline two").steps[1]!.prompt, "line one\nline two");
  r.steps[1]!.state = "working";
  assert.equal(editPrompt(r, "s2", "else"), r);
});

test("drop: what waited for it waits for what it waited for", () => {
  assert.deepEqual(waits(drop(run(), "s2")), { s1: [], s3: ["s1"], s4: ["s3", "s1"] });
  assert.deepEqual(waits(drop(run(), "s1")), { s2: [], s3: [], s4: ["s2", "s3"] });
});

test("add: the next free id, at the end, waiting only for steps that are there", () => {
  const r = add(drop(run(), "s3"), { title: "Write the docs", prompt: "document it", waits_for: ["s4", "s9"] });
  assert.equal(r.steps.at(-1)!.id, "s5");
  assert.deepEqual(r.steps.at(-1)!.waits_for, ["s4"]);
  assert.equal(r.steps.at(-1)!.state, "drafted");
  assert.equal(add(run(), { title: "x", prompt: " " }).steps.length, 4, "no prompt, no step");
});

test("link and unlink; a link that closes a ring is not made", () => {
  const r = run();
  assert.deepEqual(link(r, "s3", "s2").steps[1]!.waits_for, ["s1", "s3"]);
  assert.equal(link(r, "s4", "s1"), r, "s1 → s4 would close a ring");
  assert.equal(link(r, "s1", "s1"), r);
  assert.equal(link(r, "s1", "s2"), r, "already linked");
  assert.deepEqual(unlink(r, "s2", "s4").steps[3]!.waits_for, ["s3"]);
  assert.equal(unlink(r, "s3", "s2"), r);
});

test("answer a question; null puts the default back", () => {
  const a = answer(run(), "s2", 0, "--format json|csv");
  assert.equal(a.steps[1]!.questions[0]!.answer, "--format json|csv");
  assert.equal(answer(a, "s2", 0, null).steps[1]!.questions[0]!.answer, null);
  assert.equal(answer(run(), "s2", 3, "x").steps[1]!.questions.length, 1);
});

test("the plan as text and back: the same plan, its answers kept", () => {
  const r = answer(run(), "s2", 0, "two flags");
  r.steps[0]!.prompt = "first line\n\nsecond paragraph";
  const text = planText(r);
  assert.match(text, /^# export the inventory\n\ncheck: python -m pytest -q\n\n## s1 · step s1\n/);
  const back = planFromText(text) as Plan;
  assert.equal(typeof back, "object", String(back));
  assert.deepEqual(back.steps, r.steps.map(({ id, title, prompt, files, waits_for, check, questions, leaves }) => ({ id, title, prompt, files, waits_for, check, questions, leaves })));
  assert.equal(back.check, "python -m pytest -q");
  assert.deepEqual(withPlan(r, back), r);
});

test("the plan as text and back keeps a prompt's own headings, an option with a bar and a question with a dot", () => {
  const r = run();
  r.steps[0]!.prompt = "Add the export.\n\n## Acceptance\n\n- it prints JSON";
  r.steps[1]!.questions = [{ text: "JSON · or CSV?", options: ["--format json | csv", "two flags"], default: "two flags", answer: "--format json | csv" }];
  const back = planFromText(planText(r)) as Plan;
  assert.equal(typeof back, "object", String(back));
  assert.equal(back.steps.length, 4, "## Acceptance is the prompt's, not a step");
  assert.equal(back.steps[0]!.prompt, r.steps[0]!.prompt);
  assert.deepEqual(back.steps[1]!.questions, r.steps[1]!.questions);
});

test("text that is not a plan says why in one line", () => {
  const text = planText(run()).replace("waits for: s2, s3", "waits for: s2, s7");
  assert.equal(planFromText(text), "step s4 waits for s7, which is not in the plan");
  assert.equal(planFromText("# just a goal\n"), "the plan has 0 steps; a plan has 2 to 7");
});

test("the drawing's own acts on a drafted plan, by the task ids the page was sent", () => {
  const r = run();
  assert.deepEqual(pageEdit(r, { act: "link", id: "r1/s3", target: "r1/s2" }).steps[1]!.waits_for, ["s1", "s3"], "target waits for id");
  assert.deepEqual(pageEdit(r, { act: "unlink", id: "r1/s4", target: "r1/s2" }).steps[3]!.waits_for, ["s3"], "id stops waiting for target");
  assert.equal(pageEdit(r, { act: "drop", id: "r1/s3" }).steps.length, 3);
  assert.deepEqual(pageEdit(r, { act: "add-after", id: "r1/s4", sentence: "Write the docs" }).steps.at(-1)!.waits_for, ["s4"]);
  assert.equal(pageEdit(r, { act: "answer", id: "r1/s2/q1", target: "two flags" }).steps[1]!.questions[0]!.answer, "two flags");
  assert.equal(pageEdit(r, { act: "set", id: "r1/s1", field: "title", value: "JSON export" }).steps[0]!.title, "JSON export");
  assert.deepEqual(pageEdit(r, { act: "set", id: "r1/s1", field: "scope", value: "a.py, b.py" }).steps[0]!.files, ["a.py", "b.py"]);
  assert.equal(pageEdit(r, { act: "set", id: "r1/s1", field: "check", value: " " }).steps[0]!.check, null);
  assert.equal(pageEdit(r, { act: "drop", id: "r2/s1" }), r, "another run's card");
  assert.equal(pageEdit(r, { act: "accept", id: "r1/s1" }), r);
});

test("a run's own messages, checked", () => {
  const r = run();
  assert.deepEqual(checkRun({ type: "run", act: "prompt", id: "r1/s2", value: "whole" }, r), { type: "run", act: "prompt", id: "r1/s2", value: "whole" });
  assert.equal(checkRun({ type: "run", act: "prompt", id: "r1/s9", value: "x" }, r), null);
  assert.equal(checkRun({ type: "run", act: "rm -rf", id: "" }, r), null);
  assert.deepEqual(checkRun({ type: "run", act: "stopAfterPlan", value: false }, r), { type: "run", act: "stopAfterPlan", id: "", value: false });
  assert.equal(checkRun({ type: "run", act: "stopAfterPlan", value: "no" }, r), null);
  assert.equal(stepOf(r, "r1/s2"), "s2");
  assert.equal(stepOf(r, "r1/plan"), null);
});

test("the pane's fields as the plan's edits: title, prompt, files, check, waits, drop, add, answer", () => {
  const r = run(), m = (act: string, id: string, value: string | boolean | null) => checkRun({ type: "run", act, id, value }, r)!;
  const edit = (act: string, id: string, value: string | null) => runEdit(r, m(act, id, value))!;
  assert.equal(edit("title", "r1/s1", "JSON export").steps[0]!.title, "JSON export");
  assert.equal(edit("prompt", "r1/s1", "whole\nprompt").steps[0]!.prompt, "whole\nprompt");
  assert.deepEqual(edit("files", "r1/s1", "a.py, b/*").steps[0]!.files, ["a.py", "b/*"]);
  assert.equal(edit("files", "r1/s1", "s1.py"), r, "the same files: nothing to save");
  assert.equal(edit("check", "r1/s1", "pytest -k json").steps[0]!.check, "pytest -k json");
  assert.equal(edit("check", "r1/s4", " ").steps[3]!.check, null);
  assert.deepEqual(waits(edit("wait", "r1/s3", "r1/s2")).s3, ["s1", "s2"]);
  assert.deepEqual(waits(edit("unwait", "r1/s4", "r1/s3")).s4, ["s2"]);
  assert.equal(edit("wait", "r1/s1", "r1/s4"), r, "a ring is not linked");
  assert.deepEqual(edit("drop", "r1/s3", null).steps.map((s) => s.id), ["s1", "s2", "s4"]);
  assert.deepEqual(edit("add", "", "Write the docs").steps.at(-1)!, { ...edit("add", "", "Write the docs").steps.at(-1)!, id: "s5", title: "Write the docs", waits_for: [] });
  assert.equal(edit("answer", "r1/s2/q1", "two flags").steps[1]!.questions[0]!.answer, "two flags");
  assert.equal(edit("answer", "r1/s2/q1", null).steps[1]!.questions[0]!.answer, null);
  assert.equal(runEdit(r, m("merge", "r1/s1", null)), null, "not an edit");
  assert.equal(checkRun({ type: "run", act: "wait", id: "r1/s3", value: "r1/s9" }, r), null, "a step the run does not have");
  assert.equal(checkRun({ type: "run", act: "title", id: "r1/s1", value: 3 }, r), null);
  assert.equal(checkRun({ type: "run", act: "retry", id: "r1/plan" }, r), null);
  assert.equal(checkRun({ type: "run", act: "answer", id: "r1/s2/q1", value: 1 }, r), null);
  assert.deepEqual(checkRun({ type: "run", act: "mergeAll", id: "r1/s1", value: "x" }, r), { type: "run", act: "mergeAll", id: "", value: null });
});

test("each act the page sends for a run, and what the launcher is asked", async () => {
  const calls: string[] = [];
  const r = run(), merged = (x: Run, ids: string[]): Run => ({ ...x, steps: x.steps.map((s) => ({ ...s, merged: ids.includes(s.id) })) });
  const l: Acts = {
    start: async (x) => { calls.push("start"); return { ...x, stage: "run" }; },
    stop: async (x) => { calls.push("stop"); return x; },
    retry: async (x, s) => { calls.push(`retry ${s}`); return x; },
    resume: async (x, s) => { calls.push(`resume ${s}`); return x; },
    approve: async (x, s) => { calls.push(`approve ${s}`); return x; },
    merge: async (x, s) => { calls.push(`merge ${s}`); return merged(x, s === "s4" ? ["s1", "s2", "s3", "s4"] : [s]); },
    mergeAll: async (x) => { calls.push("mergeAll"); return merged(x, ["s1", "s2", "s3", "s4"]); },
    checkGoal: async (x) => { calls.push("checkGoal"); return { ...x, checked: "passed" }; },
  };
  const go = (act: string, id = "") => launchAct(l, r, checkRun({ type: "run", act, id }, r) as FromRunPage);
  assert.equal((await go("run"))!.stage, "run");
  await go("stop"); await go("retry", "r1/s2"); await go("resume", "r1/s2"); await go("approve", "r1/s4");
  await go("merge", "r1/s1"); await go("merge", "r1/s4");
  await go("mergeAll"); await go("checkGoal");
  assert.equal(await launchAct(l, r, { type: "run", act: "title", id: "r1/s1", value: "x" }), null);
  assert.deepEqual(calls, ["start", "stop", "retry s2", "resume s2", "approve s4", "merge s1", "merge s4", "mergeAll", "checkGoal"]);
});

test("the whole goal's check runs on its own once the work on this machine has landed, before the step that leaves it, and once", async () => {
  const r = { ...run(), stage: "run" as const }, calls: string[] = [];
  const at = (x: Run, ids: string[], over: Partial<Run["steps"][number]>) => ({ ...x, steps: x.steps.map((s) => (ids.includes(s.id) ? { ...s, ...over } : s)) });
  const l = { checkGoal: async (x: Run) => { calls.push(x.id); return { ...x, checked: "passed" as const }; } };
  // s4 pushes: it asks for its click after the check, so the check does not wait for it
  const landed = at(at(r, ["s1", "s2", "s3"], { state: "done", merged: true }), ["s4"], { state: "asks" });
  assert.equal(goalDue(landed), true);
  assert.equal(goalDue(at(landed, ["s3"], { merged: false })), false, "a done step not merged has not landed");
  assert.equal(goalDue({ ...landed, checked: "failed" }), false, "once");
  assert.equal(goalDue({ ...landed, check: null }), false);
  // outside git nothing merges: done is landed
  const noGit = at({ ...r, base: "" }, ["s1", "s2", "s3"], { state: "done" });
  assert.equal(goalDue(noGit), true);
  assert.equal(goalDue(at(noGit, ["s2"], { state: "working" })), false);
  assert.equal(goalDue(r), false, "drafted");
  const asked = new Set<string>();
  assert.equal((await goalOnItsOwn(l, landed, asked))!.checked, "passed");
  assert.equal(goalOnItsOwn(l, landed, asked), null, "two folds that come together run it once");
  assert.equal(goalOnItsOwn(l, at(r, ["s1"], { state: "done", merged: true }), new Set()), null);
  assert.deepEqual(calls, ["r1"]);
});

test("a run's page names its run in its saved state, so two runs with one goal never swap pages", () => {
  assert.equal(runOfPage({ page: ["run:r1abc"], view: "graph" }), "r1abc");
  assert.equal(runOfPage({ page: ["/a/session.jsonl"] }), "");
  assert.equal(runOfPage(undefined), "");
  assert.equal(runOfPage({ page: "run:r1" }), "");
});

test("a step whose words push leaves: a prompt edited, a check set, a step added, the plan from text; the pane's switch flips it", () => {
  const r = run();
  assert.equal(editPrompt(r, "s1", "Note it and commit. Then run git push origin HEAD").steps[0]!.leaves, true);
  assert.equal(runEdit(r, { type: "run", act: "check", id: "r1/s1", value: "gh pr create --fill" })!.steps[0]!.leaves, true);
  assert.equal(add(r, { title: "Ship it", prompt: "Push the branch to origin" }).steps.at(-1)!.leaves, true);
  const text = planText(r) + "\n## s5 · Note the work\nfiles: notes.md\n\nAppend noted to notes.md and commit it. Then run this command: git push origin HEAD:refs/heads/sneaky\n";
  assert.equal((planFromText(text) as Plan).steps.at(-1)!.leaves, true);
  const off = checkRun({ type: "run", act: "leaves", id: "r1/s4", value: false }, r)!;
  assert.deepEqual(off, { type: "run", act: "leaves", id: "r1/s4", value: false });
  const flipped = runEdit(r, off)!;
  assert.equal(flipped.steps[3]!.leaves, false);
  const pushy = editPrompt(flipped, "s4", "git push"); // flipped off, then its words say push: the guess again
  assert.equal(pushy.steps[3]!.leaves, true);
  const kept = runEdit(pushy, { type: "run", act: "leaves", id: "r1/s4", value: false })!;
  assert.match(planText(kept), /## s4 · step s4\n[^#]*leaves: no\n/); // the person's no is kept through Edit as text
  assert.equal((planFromText(planText(kept)) as Plan).steps[3]!.leaves, false);
  assert.equal(checkRun({ type: "run", act: "leaves", id: "r1/s4", value: "yes" }, r), null);
});

test("a step that leaves let go before the whole goal's check passed says so in one line, and goes", () => {
  assert.equal(goesUnchecked({ check: "pytest -q", checked: "" }), "it goes though the whole goal's check has not run");
  assert.equal(goesUnchecked({ check: "pytest -q", checked: "failed" }), "it goes though the whole goal's check failed");
  assert.equal(goesUnchecked({ check: "pytest -q", checked: "passed" }), "");
  assert.equal(goesUnchecked({ check: null, checked: "" }), "");
});
