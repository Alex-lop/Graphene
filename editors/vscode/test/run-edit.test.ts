import assert from "node:assert/strict";
import { test } from "node:test";
import { add, answer, checkRun, drop, editPrompt, link, pageEdit, planFromText, planText, rename, stepOf, unlink, withPlan } from "../src/runs/edit.ts";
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
