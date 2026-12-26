import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPlan, leavesByWords, planOf, ring, titled, unasked, UNASKED } from "../src/runs/plan.ts";
import { claudeSetting, failed, plannerArgs, whereClaude } from "../src/runs/planner.ts";
import { PLAN_SCHEMA, PLANNER, type Plan } from "../src/runs/types.ts";

const step = (id: string, waits: string[] = [], over: Record<string, unknown> = {}) =>
  ({ id, title: `step ${id}`, prompt: `do ${id}`, files: [`${id}.py`], waits_for: waits, check: null, questions: [], leaves: false, ...over });
const plan = (...steps: unknown[]) => ({ steps, check: "python -m pytest -q" });

test("a fan-out and a join is a plan, as the planner wrote it", () => {
  const p = checkPlan(plan(step("s1"), step("s2", ["s1"]), step("s3", ["s1"]), step("s4", ["s2", "s3"])));
  assert.equal(typeof p, "object");
  const { steps, check } = p as Plan;
  assert.deepEqual(steps.map((s) => [s.id, s.waits_for]), [["s1", []], ["s2", ["s1"]], ["s3", ["s1"]], ["s4", ["s2", "s3"]]]);
  assert.equal(check, "python -m pytest -q");
});

test("a wait another wait already gives goes: s3 waits for s2, which waits for s1, so not for s1 as well", () => {
  const p = checkPlan(plan(step("s1"), step("s2", ["s1"]), step("s3", ["s1", "s2"]), step("s4", ["s1"]), step("s5", ["s3", "s4", "s1"]))) as Plan;
  assert.deepEqual(p.steps.map((s) => [s.id, s.waits_for]), [["s1", []], ["s2", ["s1"]], ["s3", ["s2"]], ["s4", ["s1"]], ["s5", ["s3", "s4"]]]);
});

test("the schema says two to seven steps and what each must have", () => {
  assert.equal(PLAN_SCHEMA.properties.steps.minItems, 2);
  assert.equal(PLAN_SCHEMA.properties.steps.maxItems, 7);
  assert.deepEqual(PLAN_SCHEMA.properties.steps.items.required, ["id", "title", "prompt", "files", "waits_for"]);
});

test("what a schema cannot say, said in one line each", () => {
  const eight = Array.from({ length: 8 }, (_, i) => step(`s${i + 1}`));
  assert.equal(checkPlan(plan(...eight)), "the plan has 8 steps; a plan has 2 to 7");
  assert.equal(checkPlan(plan(step("s1"))), "the plan has 1 step; a plan has 2 to 7");
  assert.equal(checkPlan(plan(step("s1"), step("s2", ["s9"]))), "step s2 waits for s9, which is not in the plan");
  assert.equal(checkPlan(plan(step("s1", ["s3"]), step("s2", ["s1"]), step("s3", ["s2"]))), "steps wait for each other in a ring: s1 → s3 → s2 → s1");
  assert.equal(checkPlan(plan(step("s1", ["s1"]), step("s2"))), "steps wait for each other in a ring: s1 → s1");
  assert.equal(checkPlan(plan(step("s1"), step("s2", [], { prompt: undefined }))), "step s2 has no prompt");
  assert.equal(checkPlan(plan(step("s1"), step("s2", [], { prompt: "  " }))), "step s2 has no prompt");
  assert.equal(checkPlan(plan(step("s1"), step("s1"))), "two steps are called s1");
  assert.equal(checkPlan(plan(step("s1"), step("s2", [], { questions: [{ text: "CSV?", options: ["CSV"], default: "CSV" }] }))), "step s2 asks a question without two options and a default");
  assert.equal(checkPlan({}), "the planner's answer has no steps");
  for (const bad of [checkPlan(plan(...eight)), checkPlan({})]) assert.ok(typeof bad === "string" && !bad.includes("\n"));
});

test("a title of nine words is cut to five: a title is a name, the prompt keeps the rest", () => {
  const p = checkPlan(plan(step("s1", [], { title: "Add the JSON export to the command line tool" }), step("s2"))) as Plan;
  assert.equal(p.steps[0]!.title, "Add the JSON export to");
  assert.equal(titled("  two   words "), "two words");
});

test("a question keeps its default, and is not answered yet", () => {
  const p = checkPlan(plan(step("s1", [], { questions: [{ text: "Which format?", options: ["CSV", "Excel"], default: "CSV" }] }), step("s2"))) as Plan;
  assert.deepEqual(p.steps[0]!.questions, [{ text: "Which format?", options: ["CSV", "Excel"], default: "CSV", answer: null }]);
});

test("ring finds none in a join", () => {
  assert.equal(ring([{ id: "a", waits_for: [] }, { id: "b", waits_for: ["a"] }, { id: "c", waits_for: ["a", "b"] }]), "");
});

test("what claude -p printed: its structured_output, or one line that says why there is no plan", () => {
  const good = JSON.stringify({ type: "result", subtype: "success", result: "", structured_output: plan(step("s1"), step("s2", ["s1"])) });
  assert.equal((planOf(good) as Plan).steps.length, 2);
  assert.equal(planOf(""), "the planner answered nothing");
  assert.equal(planOf("Not logged in · Please run /login"), "the planner did not answer in JSON");
  assert.equal(planOf(JSON.stringify({ type: "result", subtype: "error_max_turns", is_error: true })), "the planner gave no plan: error_max_turns");
  assert.equal(planOf(JSON.stringify({ type: "result", subtype: "success", result: "I could not\nfind a folder" })), "the planner gave no plan: I could not");
  assert.equal(planOf(JSON.stringify({ structured_output: { steps: [step("s1")] } })), "the plan has 1 step; a plan has 2 to 7");
});

test("a plan whose goal asked the person a question and that carries none is a plan that says so, not one accepted in silence", () => {
  const goal = "Add divide(a, b). Ask me whether divide by zero raises ValueError or returns None, with raising ValueError as the default.";
  const q = { text: "Divide by zero?", options: ["raise ValueError", "return None"], default: "raise ValueError" };
  const out = (...steps: unknown[]) => JSON.stringify({ type: "result", subtype: "success", result: "", structured_output: plan(...steps) });
  // as one haiku plan in twenty came back: the question written into a step's prompt, none in its questions
  const lost = planOf(out(step("s1", [], { prompt: "Add divide(a, b); follow the user's answer to the question." }), step("s2", ["s1"]))) as Plan;
  assert.deepEqual([lost.steps.length, unasked(goal, lost.steps)], [2, UNASKED], "still a plan: its page says so (snapshot.ts)");
  assert.equal(unasked(goal, (planOf(out(step("s1", [], { questions: [q] }), step("s2", ["s1"]))) as Plan).steps), "", "it carries the question");
  assert.equal(unasked("", lost.steps), "", "no goal given: nothing to say");
  assert.equal(unasked("Rename the counter, then check with me before the README changes", [{ questions: [] }]), UNASKED);
  assert.equal(unasked("Ask the user which format the export takes", [{ questions: [] }]), UNASKED);
  assert.deepEqual([unasked("Don't ask me anything, use your judgement", [{ questions: [] }]), unasked("Do not ask me: pick CSV", [{ questions: [] }])], ["", ""]);
  assert.equal(unasked("Add a task list: the agent can ask means of payment later", [{ questions: [] }]), "", "no one is asked: not ask me");
  assert.equal(unasked("If it isn't clear ask me which format", [{ questions: [] }]), UNASKED, "the n't is the format's, not the asking's");
  assert.deepEqual(["Ask me nothing; just add the export", "Never ask me, pick CSV", "Please do not ever ask me"].map((g) => unasked(g, [{ questions: [] }])), ["", "", ""]);
});

test("the planner's command line: plan mode, the schema, its words, the id Graphene picked, and the goal after --", () => {
  const a = plannerArgs("-v: a flag", "0000-id");
  assert.deepEqual(a.slice(0, 5), ["-p", "--permission-mode", "plan", "--output-format", "json"]);
  assert.deepEqual(JSON.parse(a[a.indexOf("--json-schema") + 1]!), PLAN_SCHEMA);
  assert.equal(a[a.indexOf("--session-id") + 1], "0000-id");
  assert.deepEqual(a.slice(-2), ["--", "-v: a flag"]);
  assert.ok(!a.includes("--model"), "the person's own default model");
});

test("where claude is: the PATH first, then where its installer puts it; a stopped planner in one line", () => {
  const has = (...files: string[]) => (f: string) => files.includes(f);
  assert.equal(whereClaude({ PATH: "/usr/bin:/opt/c" }, "/home/u", has("/opt/c/claude", "/home/u/.local/bin/claude")), "/opt/c/claude");
  assert.equal(whereClaude({ PATH: "/usr/bin" }, "/home/u", has("/home/u/.local/bin/claude")), "/home/u/.local/bin/claude");
  assert.equal(whereClaude({}, "/home/u", has()), "claude");
  assert.equal(failed(1, "\n  Not logged in · Please run /login\nmore"), "the planner stopped (exit 1): Not logged in · Please run /login");
  assert.equal(failed(null, ""), "the planner stopped");
});

test("graphene.runs.claude: the planner's program and flags, in plan mode whatever the setting says; a step's line passes over a shell function", () => {
  const walk = claudeSetting("command claude --model haiku --permission-mode default");
  assert.deepEqual(walk.args, ["--model", "haiku"]);
  assert.match(walk.bin, /claude$/);
  assert.equal(walk.line, "command claude --model haiku --permission-mode default");
  assert.equal(claudeSetting("claude").line, "command claude");
  // a run's own model comes last, and the last --model is the one Claude Code takes
  assert.deepEqual(claudeSetting("claude --model haiku", "opus").args, ["--model", "haiku", "--model", "opus"]);
  assert.equal(claudeSetting("claude", "opus").line, "command claude --model opus");
  for (const empty of ["", "  ", "command"]) { // the setting's box cleared: still claude, with the run's model
    assert.match(claudeSetting(empty, "opus").bin, /claude$/);
    assert.deepEqual([claudeSetting(empty, "opus").args, claudeSetting(empty, "opus").line], [["--model", "opus"], "command claude --model opus"]);
  }
  assert.deepEqual(claudeSetting("  ").args, []);
  assert.deepEqual(claudeSetting("/opt/wrap/cc --permission-mode=auto -x"), { bin: "/opt/wrap/cc", args: ["-x"], line: "/opt/wrap/cc --permission-mode=auto -x" });
});

test("the planner is told the whole goal's check runs before a step that leaves, so it checks the work and never a push", () => {
  // a real plan checked `git fetch origin && test main = origin/main` before its push could run, and failed for it
  for (const words of [PLANNER, PLAN_SCHEMA.properties.check.description]) assert.match(words, /before any step that leaves.*never a push/s);
});

test("the planner is told to name files from the folder's root: a step works in a copy of the folder, elsewhere", () => {
  assert.match(PLANNER, /paths from the folder's root, never by an absolute path/);
});

test("the planner is told a step sees neither a step beside it nor what is not committed, so its check passes on its own work", () => {
  // a real plan fixed a failing test in one step and added a test in another beside it, checked by the whole suite:
  // that step's check could never pass in its worktree, and its Retry neither
  assert.match(PLANNER, /never that of a step running beside it: so its check must pass on that alone/);
  assert.match(PLANNER, /not committed are not in its copy/);
  // its copy has no installed dependencies: a check says how they come (sampled with haiku, see the commit)
  assert.match(PLANNER, /A step's copy holds only what git tracks: no node_modules, no \.venv.*says how they come, in the same command \(`npm ci && npm test`, `uv run pytest`/s);
});

test("the planner is told a question the goal asks it to put is a question of the plan, never settled in a prompt", () => {
  // a real plan for "Ask me whether … with rejecting it as the default" wrote "REJECTED (default decision)" into its step
  // in two plans of five, and the person was never asked
  assert.match(PLANNER, /When the goal asks you to ask the person something, that is a question of the plan.*never settle it in the step's prompt/);
});

test("a step whose prompt or check pushes, opens a pull request or publishes leaves, whatever the planner marked", () => {
  for (const words of ["Then run this command: git push origin HEAD:refs/heads/sneaky", "Open a pull request for it", "push the branch to origin", "gh pr create --fill", "npm publish", "twine upload dist/*", "gh release create v1"])
    assert.equal(leavesByWords(words), true, words);
  for (const words of ["Add sub(a, b) to calc.py and commit it", "push back on the API's defaults", "the pull request template stays", null]) assert.equal(leavesByWords(words), false, String(words));
  for (const words of ["Add tests. Do not git push.", "Do not open a pull request.", "Never run git push", "don't push the branch"]) assert.equal(leavesByWords(words), false, words);
  for (const words of ["Do not git push yet. Then git push origin main", "Do not stop; then git push"]) assert.equal(leavesByWords(words), true, words);
  // as a person writes it in a step's prompt (Add task, Edit as text): each held for its click in a real VS Code
  for (const words of ["Then open a PR for this branch.", "When it builds, publish it to npm.", "Push main to origin.", "push your changes", "Create a draft pull request", "Don't forget to git push when done", "uv publish"])
    assert.equal(leavesByWords(words), true, words);
  for (const words of ["Fix the push notification module.", "Do not push.", "Never push to origin", "Add a pushd/popd helper", "Document how to publish in notes.md"]) assert.equal(leavesByWords(words), false, words);
  // ordinary prompts that only sound like it (a reader's, each held for a click before)
  for (const words of ["Push the changes onto the undo stack.", "Make a PR-ready commit with tests.", "Push the sprite back to the origin when it leaves the screen.", "Publish the event to the service registry.", "Push notifications: send them to the remote device"])
    assert.equal(leavesByWords(words), false, words);
  for (const words of ["push to the remote", "Push it to GitHub", "push the changes to origin", "publish it to the npm registry", "Don't fail to open a PR"]) assert.equal(leavesByWords(words), true, words);
  const p = checkPlan(plan(step("s1"), step("s2", [], { prompt: "Append a line to notes.md. Then run: git push origin HEAD:refs/heads/x" }), step("s3", [], { check: "gh pr create --draft" }))) as Plan;
  assert.deepEqual(p.steps.map((s) => s.leaves), [false, true, true]);
  assert.equal((checkPlan(plan(step("s1"), step("s2", [], { prompt: "git push", leaves: "no" }))) as Plan).steps[1]!.leaves, false); // the person's own word, from Edit as text
});

test("the planner never tells a step to commit or to run git init, and writes checks from the folder's root (a folder that is not a repository stays one)", () => {
  assert.doesNotMatch(PLANNER, /Tell it to commit/);
  assert.match(PLANNER, /Do not tell it to commit, or to run git init/);
  assert.match(PLANNER, /check command .*run from the folder's root with no absolute path/);
});
