// A session as the snapshot the graph draws (src/sessions/snapshot.ts), on hand-made files
// (test/fixtures/sessions).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { empty, fold, type AgentMeta } from "../src/sessions/model.ts";
import { FAN, info, planSteps, QUIET, snapshot, status, titleOf } from "../src/sessions/snapshot.ts";
import { codexLine } from "../src/sessions/codex.ts";
import { cursorLine, cursorReader } from "../src/sessions/cursor.ts";
import { at, FIX, read, ROLLOUT } from "./sessions.ts";

test("Claude Code: the snapshot is a card a request, in order, with what each wrote and what the last is doing", async () => {
  const m = await read("requests.jsonl");
  const s = snapshot([m], at("2026-11-24T10:00:40.000Z"));
  assert.deepEqual(s.sessions!.map((x) => [x.agent, x.title, x.status, x.requests]), [["claude", "Fix the word counter", "working", 3]]);
  assert.deepEqual(s.tasks.map((t) => [t.title, t.state, t.card!.says, t.card!.kind]), [
    ["Fix the word counter: two spaces in a row count as a word.", "done", "done", "request"],
    ["/review the counter", "done", "interrupted", "request"],
    ["Now make it count hyphenated words as one.", "running", "working", "request"],
  ]);
  assert.deepEqual(s.tasks[0]!.changed, ["wordcount.py", "tests/test_wordcount.py"]); // from the session's folder
  // each card carries its receipt, and the session one for all of it
  const r = s.tasks[0]!.card!.receipt!;
  assert.deepEqual(r.changed.map((c) => [c.file, c.how]), [["wordcount.py", "edited"], ["tests/test_wordcount.py", "created"]]);
  assert.deepEqual(r.checks.map((c) => [c.tool, c.verdict, c.command]), [["unittest", "passed", "python3 -m unittest -v"]]);
  assert.deepEqual([r.tests, r.flags], ["passed", []]);
  assert.deepEqual([s.tasks[1]!.card!.receipt!.tests, s.tasks[2]!.card!.receipt!.tests], ["none", "none"]); // git diff is no test; a run still out has no result
  assert.deepEqual([s.sessions![0]!.receipt!.changed.length, s.sessions![0]!.receipt!.tests, s.sessions![0]!.git], [2, "passed", null]);
  assert.equal(s.tasks[0]!.note, "Fixed, and both tests pass."); // over: the agent's last words
  assert.equal(s.tasks[2]!.note, "$ python3 -m unittest"); // under way: the call that is out
  assert.deepEqual(s.tasks[0]!.tail.slice(-2), ["write tests/test_wordcount.py", "$ python3 -m unittest -v"]);
  assert.deepEqual(s.edges, [[s.tasks[0]!.id, s.tasks[1]!.id, "needs"], [s.tasks[1]!.id, s.tasks[2]!.id, "needs"]]);
  assert.equal(s.goal, ""); // no goal card: a session is not a plan
  assert.ok(s.tasks.every((t) => t.parent === null && t.agent === "Claude Code"));
  assert.deepEqual(s.scoreboard, { need_you: 0, running: 1, proven: 2, total: 3 });
});

test("working is said while something says it still runs, needs you only on proof, else idle", async () => {
  const m = await read("requests.jsonl"), last = at(m.last);
  assert.equal(status(m, last + 1000), "working");
  assert.equal(status(m, last + QUIET + 1000), "working"); // quiet, but its command is still out
  assert.equal(status(m, last + 31 * 60_000), "idle"); // nothing for half an hour: nothing says it runs
  assert.equal(status(m, last + 1000, { status: "idle" }), "idle"); // its own process says so
  assert.equal(status(m, last + 31 * 60_000, { status: "busy" }), "working");
  assert.equal(status(m, last + 1000, { status: "gone" }), "idle"); // its process was seen, and has ended with the command still out: killed
  // a question put to the person and not answered is the proof, while something says it is still there to be answered
  fold(m, { k: "tool", at: "2026-11-24T10:00:50.000Z", id: "q1", name: "AskUserQuestion", input: { questions: [] }, side: "" });
  const asked = at("2026-11-24T10:00:50.000Z");
  assert.equal(status(m, asked + 20 * 60_000), "needs you");
  assert.equal(snapshot([m], asked + 20 * 60_000).tasks.at(-1)!.needs_you, true);
  assert.equal(status(m, asked + 23 * 86_400_000), "idle"); // three weeks on, no process: nobody is there to answer
  assert.equal(status(m, asked + 23 * 86_400_000, { status: "idle" }), "needs you"); // its process is: it still waits
  fold(m, { k: "result", at: "2026-11-24T10:00:55.000Z", id: "q1", error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  assert.equal(status(m, at("2026-11-24T10:00:56.000Z")), "working");
  fold(m, { k: "end", at: "2026-11-24T10:01:00.000Z", side: "" });
  assert.equal(status(m, at("2026-11-24T10:01:01.000Z"), { status: "busy" }), "idle"); // its request is over
  assert.equal(status(empty("claude", "x"), 0), "idle");
});

test("its own task list is drawn after the request that wrote it: a card a task, in the list's order", async () => {
  const m = await read("tasks.jsonl");
  const s = snapshot([m], at(m.last) + 1000);
  assert.deepEqual(s.tasks.map((t) => [t.title, t.state, t.card!.says, t.card!.kind]), [
    ["Add CSV export, with a test, and update the README.", "running", "working", "request"],
    ["Write the CSV writer", "done", "done", "task"],
    ["Test an empty table", "running", "working", "task"],
    ["Say it in the README", "waiting", "not started", "task"],
  ]);
  assert.deepEqual(s.tasks[1]!.changed, ["export/csv.py"]); // written while it was the one in progress
  assert.equal(s.tasks[2]!.note, "$ pytest -q tests/test_csv.py");
  assert.deepEqual(s.edges.map(([a, b]) => [a.split("/")[1], b.split("/")[1]]), [["r1", "r1t1"], ["r1t1", "r1t2"], ["r1t2", "r1t3"]]);
  // the request ends with a task still in progress: its card says so, and is not called working
  fold(m, { k: "end", at: "2026-11-24T10:00:20.000Z", side: "" });
  assert.deepEqual(snapshot([m], at(m.last) + 1000).tasks.map((t) => t.card!.says), ["done", "done", "left in progress", "not started"]);
});

test("TodoWrite rewrites the list whole, a plan is drawn only without a list, and each belongs to its own request", () => {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "do it", side: "" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: "p", name: "ExitPlanMode", input: { plan: "# Plan\n\n1. Read the parser\n2. Fix the last token\n3. Run the tests\n" }, side: "" });
  let s = snapshot([m], at("2026-11-24T10:00:02.000Z"));
  assert.deepEqual(s.tasks.map((t) => [t.title, t.card!.says, t.card!.kind]), [["do it", "needs you", "request"], ["Read the parser", "planned", "step"], ["Fix the last token", "planned", "step"], ["Run the tests", "planned", "step"]]);
  assert.equal(s.sessions![0]!.status, "needs you"); // the plan is put to the person, and not answered
  fold(m, { k: "result", at: "2026-11-24T10:00:02.500Z", id: "p", error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  const todos = (a: string, b: string) => fold(m, { k: "tool", at: "2026-11-24T10:00:03.000Z", id: `w${a}${b}`, name: "TodoWrite", side: "",
    input: { todos: [{ content: "Fix the last token", status: a, activeForm: "Fixing" }, { content: "Run the tests", status: b, activeForm: "Running" }] } });
  todos("in_progress", "pending");
  fold(m, { k: "tool", at: "2026-11-24T10:00:04.000Z", id: "e", name: "Edit", input: { file_path: "/w/parser.py" }, side: "" });
  fold(m, { k: "result", at: "2026-11-24T10:00:05.000Z", id: "e", error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  todos("completed", "in_progress");
  s = snapshot([m], at("2026-11-24T10:00:06.000Z"));
  assert.deepEqual(s.tasks.map((t) => [t.title, t.card!.says]), [["do it", "working"], ["Fix the last token", "done"], ["Run the tests", "working"]]);
  assert.deepEqual(s.tasks[1]!.changed, ["/w/parser.py"]); // it keeps what it did through the rewrite
  // the next request has no list of its own: it is one card, after the last task of the one before
  fold(m, { k: "end", at: "2026-11-24T10:00:07.000Z", side: "" });
  fold(m, { k: "ask", at: "2026-11-24T10:00:08.000Z", text: "and the docs", side: "" });
  s = snapshot([m], at("2026-11-24T10:00:09.000Z"));
  assert.deepEqual(s.tasks.map((t) => [t.title, t.card!.kind]), [["do it", "request"], ["Fix the last token", "task"], ["Run the tests", "task"], ["and the docs", "request"]]);
  assert.deepEqual(s.edges.at(-1), [s.tasks[2]!.id, s.tasks[3]!.id, "needs"]);
  assert.deepEqual(planSteps("just words"), []);
  assert.deepEqual(planSteps("## Parse\ntext\n## Print\ntext"), ["Parse", "Print"]);
});

test("subagents and workflows are a card each, fanning out from the request that launched them", async () => {
  const m = await read("subagents.jsonl");
  const s = snapshot([m], at(m.last) + 1000);
  const by = new Map(s.tasks.map((t) => [t.title, t]));
  assert.deepEqual(s.tasks.map((t) => [t.title, t.card!.kind, t.card!.says]), [
    ["Review the parser and the printer, each on its own, then run the…", "request", "done"],
    ["Review the parser", "subagent", "done"], // back, by its own file's last line and its call's result
    ["Review the printer", "subagent", "working"], // launched behind the request, its thread not at its end
    ["release-check", "workflow", "done"], // every agent of its run ended
    ["check:lint", "subagent", "done"], // and each of them is a card under it, titled by its label, as its note names it
    ["Thanks. Fix what the parser review found.", "request", "working"],
  ]);
  const req = s.tasks[0]!.id, parser = by.get("Review the parser")!, printer = by.get("Review the printer")!, flow = by.get("release-check")!, lint = by.get("check:lint")!, next = s.tasks[5]!.id;
  assert.deepEqual(s.edges, [[req, parser.id, "needs"], [req, printer.id, "needs"], [req, flow.id, "needs"], [flow.id, lint.id, "needs"], [parser.id, next, "needs"], [flow.id, next, "needs"]]);
  assert.deepEqual([lint.card!.side, lint.card!.sent!.prompt, lint.card!.sent!.by, lint.card!.sent!.file.endsWith("wf_abc-123/agent-ccc333.jsonl")], ["ccc333", "lint", flow.id, true]);
  assert.deepEqual([lint.agent, lint.model, lint.card!.sent!.effort, lint.card!.sent!.background], ["workflow-subagent", "claude-haiku-5-5", "low", false]); // its note's type and effort; the model its replies name
  assert.deepEqual([flow.card!.began, flow.card!.ended], ["2026-11-24T10:00:21.000Z", lint.card!.ended]); // a workflow ends with its last agent, not with its launch's answer
  // what each agent was sent, whole, and what it returned: the parser's from its call, the printer's still out
  assert.deepEqual([parser.card!.sent!.prompt, parser.card!.sent!.by, parser.card!.sent!.type, parser.card!.sent!.returned], ["Read parser.py and list what is wrong.", req, "general-purpose", "The parser drops the last token."]);
  assert.deepEqual([printer.card!.sent!.background, printer.card!.sent!.returned, printer.card!.ended], [true, "", ""]);
  assert.deepEqual([s.tasks[0]!.card!.sent!.prompt, s.tasks[0]!.card!.sent!.by], ["Review the parser and the printer, each on its own, then run the release workflow.", ""]); // a request: the person's own words
  assert.equal(parser.card!.side, "aaa111"); // its own transcript is its terminal view
  assert.equal(printer.card!.side, "bbb222");
  assert.equal(parser.agent, "general-purpose");
  assert.equal(parser.note, "The parser drops the last token."); // what its own thread said last
  assert.equal(printer.note, "$ grep -n print printer.py"); // and what the one at work is doing
  assert.deepEqual(flow.changed, ["setup.cfg"]); // what a workflow's agents wrote is the workflow's
  assert.equal(flow.card!.side, "");
});

test("a subagent with no note beside it is matched by its first line, which is its call's prompt", () => {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: "a", name: "Agent", input: { description: "Count the lines", prompt: "wc -l *.py" }, side: "" });
  fold(m, { k: "ask", at: "2026-11-24T10:00:02.000Z", text: "wc -l *.py", side: "zzz" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:03.000Z", id: "z1", name: "Bash", input: { command: "wc -l *.py" }, side: "zzz" });
  const t = snapshot([m], at("2026-11-24T10:00:04.000Z")).tasks[1]!;
  assert.deepEqual([t.title, t.card!.side, t.note, t.card!.says], ["Count the lines", "zzz", "$ wc -l *.py", "working"]);
});

test("Codex: a rollout is drawn as the same cards", async () => {
  const m = await read(ROLLOUT, "codex");
  const s = snapshot([m], at(m.last) + 1000);
  assert.deepEqual(s.sessions!.map((x) => [x.agent, x.status, x.title]), [["codex", "idle", "slug() keeps punctuation. Strip it, add a test, and run the tests."]]);
  assert.deepEqual(s.tasks.map((t) => [t.card!.kind, t.card!.says, t.agent]), [["request", "done", "Codex"], ["subagent", "done", "subagent"]]);
  assert.equal(s.tasks[1]!.title, "check the docs");
  assert.deepEqual(s.tasks[0]!.changed, ["slug.py", "test_punctuation.py"]);
  assert.equal(s.tasks[0]!.note, "Punctuation is stripped, and the tests pass.");
});

test("two sessions on one page are a band each, under its title", async () => {
  const a = await read("requests.jsonl"), b = await read(ROLLOUT, "codex");
  const s = snapshot([a, b], at(a.last) + 1000);
  assert.deepEqual(s.goals.map((g) => g.title), ["Fix the word counter", "slug() keeps punctuation. Strip it, add a test, and run the tests."]);
  assert.deepEqual([...new Set(s.tasks.map((t) => t.parent))], s.goals.map((g) => g.id));
  assert.equal(new Set(s.tasks.map((t) => t.id)).size, s.tasks.length); // no two cards share an id
  // a file both sessions wrote is said on each, and on the cards that wrote it
  fold(b, { k: "tool", at: "2026-11-24T10:00:17.000Z", id: "x1", name: "Edit", input: { file_path: "/work/app/wordcount.py" }, side: "" });
  fold(b, { k: "result", at: "2026-11-24T10:00:18.000Z", id: "x1", error: false, out: "", err: "", interrupted: false, exit: null, more: {} });
  const both = snapshot([a, b], at(a.last) + 1000, new Map(), new Map([[a.id, { noted: true, compared: true, commits: 1, dropped: 0, unexplained: ["gen/out.txt"] }]]));
  assert.deepEqual(both.sessions!.map((x) => x.receipt!.flags.map((f) => [f.kind, f.line, f.note])), [
    [["written by two sessions", "wordcount.py", "also written by “slug() keeps punctuation. Strip it, add a test, and run the tests.”"]],
    [["written by two sessions", "wordcount.py", "also written by “Fix the word counter”"]]]);
  assert.deepEqual(both.tasks[0]!.card!.receipt!.flags.map((f) => f.kind), ["written by two sessions"]);
  assert.deepEqual(both.tasks[1]!.card!.receipt!.flags, []); // a card that did not write it says nothing
  assert.deepEqual(both.sessions!.map((x) => x.git), [{ noted: true, compared: true, commits: 1, dropped: 0, unexplained: ["gen/out.txt"] }, null]); // what git said of each, where it was asked
  assert.equal(s.sessions!.length, 2);
});

test("the preview's fixtures are these sessions' own snapshots (UPDATE=1 writes them again)", async () => {
  const when = at("2026-11-24T10:01:00.000Z");
  const drawn: [string, string[]][] = [["session", ["subagents.jsonl"]], ["sessions", ["requests.jsonl", "tasks.jsonl"]]];
  for (const [name, files] of drawn) {
    const s = snapshot(await Promise.all(files.map((f) => read(f))), when);
    for (const x of s.sessions!) x.file = x.file.slice(FIX.length); // where the repository is checked out is not the fixture's
    for (const t of s.tasks) if (t.card?.sent) t.card.sent.file = t.card.sent.file.slice(FIX.length);
    const file = path.join(FIX, "..", `${name}.json`), text = `${JSON.stringify(s, null, 1)}\n`;
    if (process.env.UPDATE) writeFileSync(file, text);
    assert.equal(readFileSync(file, "utf8"), text, `${name}.json is not what the reader draws now: UPDATE=1 node --test test/sessions.test.ts`);
  }
});

test("what an earlier request left out or in progress does not make this one working, or take its work", () => {
  const m = empty("claude", "x", "s1"), t = (s: number) => `2026-11-24T10:00:${String(s).padStart(2, "0")}.000Z`;
  fold(m, { k: "ask", at: t(0), text: "first", side: "" });
  fold(m, { k: "tool", at: t(1), id: "w", name: "TodoWrite", input: { todos: [{ content: "A", status: "in_progress", activeForm: "Doing A" }] }, side: "" });
  fold(m, { k: "tool", at: t(2), id: "orphan", name: "Bash", input: { command: "sleep 999" }, side: "" }); // its result never came: a crash
  fold(m, { k: "stop", at: t(3), side: "" });
  fold(m, { k: "ask", at: t(10), text: "rename foo.py", side: "" });
  fold(m, { k: "tool", at: t(11), id: "e", name: "Edit", input: { file_path: "/w/foo.py" }, side: "" });
  fold(m, { k: "result", at: t(12), id: "e", error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  const s = snapshot([m], at(t(12)) + 5 * 60_000); // five minutes quiet, nothing of this request out
  assert.equal(s.sessions![0]!.status, "idle"); // the first request's orphan does not hold it at working
  assert.deepEqual(s.tasks.map((x) => [x.title, x.changed]), [["first", []], ["A", []], ["rename foo.py", ["/w/foo.py"]]]); // A did not edit foo.py
});

test("a request that left a subagent running behind it is working while that thread is, though the request is over", async () => {
  const m = await read("subagents.jsonl");
  fold(m, { k: "end", at: "2026-11-24T10:00:42.000Z", side: "" }); // the second request ends; the printer's review is still out
  assert.equal(status(m, at("2026-11-24T10:00:43.000Z")), "idle"); // nothing of the last request is behind it
  const n = await read("subagents.jsonl");
  n.turns.pop(); // as it stood before the second request: over, its background review at work
  assert.equal(status(n, at("2026-11-24T10:00:30.000Z")), "working");
  assert.equal(status(n, at("2026-11-24T11:30:00.000Z")), "idle"); // an hour and a half quiet: nothing says it runs
});

test("a file still being written is not idle, though the lines written are ones the reader skips", () => {
  const m = empty("codex", "x", "c1"), asked = at("2026-11-24T10:00:00.000Z");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "run the long suite", side: "" }); // Codex says a command when it ends: three minutes of nothing read
  assert.equal(status(m, asked + 3 * 60_000), "idle");
  m.touched = asked + 3 * 60_000 - 2000; // its reasoning and its token counts are being written all the while
  assert.equal(status(m, asked + 3 * 60_000), "working");
});

test("Codex: a subagent its parent's file says completed is done though the request is under way, and one still at work after it keeps the session working", () => {
  const m = empty("codex", "x", "c1"), rec = (o: object) => { for (const ev of codexLine(JSON.stringify({ timestamp: "2026-11-24T10:00:01.000Z", ...o }))) fold(m, ev); };
  const item = (it: object) => rec({ type: "event_msg", payload: { type: "item_completed", item: it } });
  item({ type: "UserMessage", id: "u1", content: [{ type: "text", text: "have two helpers read the docs" }] });
  for (const name of ["read_docs", "read_tests"]) {
    rec({ type: "response_item", payload: { type: "function_call", name: "spawn_agent", call_id: `call-${name}`, arguments: JSON.stringify({ task_name: name, message: `read ${name}`, model: "gpt-5.6-terra", reasoning_effort: "low" }) } });
    rec({ type: "response_item", payload: { type: "function_call_output", call_id: `call-${name}`, output: JSON.stringify({ task_name: `/root/${name}` }) } });
    item({ type: "SubAgentActivity", id: `s-${name}`, kind: "started", agent_thread_id: "t", agent_path: `/root/${name}` });
  }
  item({ type: "SubAgentActivity", id: "s-end", kind: "completed", agent_thread_id: "t", agent_path: "/root/read_docs" });
  const now = at("2026-11-24T10:00:02.000Z"), agents = () => snapshot([m], now).tasks.filter((t) => t.card!.kind === "subagent");
  assert.deepEqual(agents().map((t) => [t.title, t.card!.says, t.card!.sent!.model, t.card!.sent!.effort]), [["read_docs", "done", "gpt-5.6-terra", "low"], ["read_tests", "working", "gpt-5.6-terra", "low"]]);
  // the request ends; read_tests's own rollout (follow.ts) is being written: the session is working, its card too
  rec({ type: "event_msg", payload: { type: "task_complete" } });
  fold(m, { k: "say", at: "2026-11-24T10:00:01.500Z", text: "reading", side: "read_tests", model: "" });
  assert.deepEqual([status(m, now), agents()[1]!.card!.says], ["working", "working"]);
  item({ type: "SubAgentActivity", id: "s-end2", kind: "completed", agent_thread_id: "t", agent_path: "/root/read_tests" });
  assert.deepEqual([status(m, now), agents().map((t) => t.card!.says)], ["idle", ["done", "done"]]);
});

test("Codex: a subagent Codex refused to launch says failed, and the same name asked for again is its own agent", () => {
  const m = empty("codex", "x", "c1"), rec = (o: object) => { for (const ev of codexLine(JSON.stringify({ timestamp: "2026-11-24T10:00:01.000Z", ...o }))) fold(m, ev); };
  const item = (it: object) => rec({ type: "event_msg", payload: { type: "item_completed", item: it } });
  const spawn = (call: string, message: string, output: string) => {
    rec({ type: "response_item", payload: { type: "function_call", name: "spawn_agent", call_id: call, arguments: JSON.stringify({ task_name: "check_docs", message }) } });
    rec({ type: "response_item", payload: { type: "function_call_output", call_id: call, output } });
  };
  item({ type: "UserMessage", id: "u1", content: [{ type: "text", text: "check the docs" }] });
  spawn("c1", "first try", "collab spawn failed: agent thread limit reached");
  spawn("c2", "second try", JSON.stringify({ task_name: "/root/check_docs" }));
  item({ type: "SubAgentActivity", id: "s1", kind: "completed", agent_thread_id: "t", agent_path: "/root/check_docs" });
  item({ type: "UserMessage", id: "u2", content: [{ type: "text", text: "and once more" }] });
  spawn("c3", "third try", "agent path `/root/check_docs` already exists"); // Codex never runs two agents on one path
  const now = at("2026-11-24T10:00:02.000Z"), agents = snapshot([m], now).tasks.filter((t) => t.card!.kind === "subagent");
  assert.deepEqual(agents.map((t) => [t.card!.sent!.prompt, t.card!.says]), [["first try", "failed"], ["second try", "done"], ["third try", "failed"]]);
  assert.equal(status(m, now), "working"); // the second request is under way; no agent of its keeps it so
});

test("an agent cut off says stopped, not done: a Codex subagent its parent's file says was interrupted, a Claude Code agent the person interrupted", () => {
  const m = empty("codex", "x", "c1"), rec = (o: object) => { for (const ev of codexLine(JSON.stringify({ timestamp: "2026-11-24T10:00:01.000Z", ...o }))) fold(m, ev); };
  rec({ type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", id: "u1", content: [{ type: "text", text: "read the docs" }] } } });
  rec({ type: "response_item", payload: { type: "function_call", name: "spawn_agent", call_id: "c1", arguments: JSON.stringify({ task_name: "rd", message: "read README.md" }) } });
  rec({ type: "response_item", payload: { type: "function_call_output", call_id: "c1", output: JSON.stringify({ task_name: "/root/rd" }) } });
  rec({ type: "event_msg", payload: { type: "item_completed", item: { type: "SubAgentActivity", id: "s1", kind: "interrupted", agent_thread_id: "t", agent_path: "/root/rd" } } });
  rec({ type: "event_msg", payload: { type: "task_complete" } });
  const now = at("2026-11-24T10:00:05.000Z");
  assert.deepEqual(snapshot([m], now).tasks.map((t) => [t.card!.kind, t.card!.says]), [["request", "done"], ["subagent", "stopped"]]);
  assert.equal(status(m, now), "idle");
  // a Claude Code agent the person interrupted, as its own transcript says it
  const c = empty("claude", "y", "s1"), t0 = "2026-11-24T10:00:01.000Z";
  fold(c, { k: "ask", at: t0, text: "read the docs", side: "" });
  fold(c, { k: "tool", at: t0, id: "a1", name: "Agent", input: { description: "read", prompt: "read README.md" }, side: "" });
  fold(c, { k: "result", at: t0, id: "a1", error: false, out: "", err: "", interrupted: false, exit: null, more: { isAsync: true, status: "async_launched", agentId: "g1" } });
  fold(c, { k: "ask", at: t0, text: "read README.md", side: "g1" });
  fold(c, { k: "stop", at: t0, side: "g1" });
  fold(c, { k: "end", at: t0, side: "" });
  assert.deepEqual(snapshot([c], now).tasks.map((t) => [t.card!.kind, t.card!.says]), [["request", "done"], ["subagent", "stopped"]]);
});

test("Codex: a request that ends on a question to the person needs them until their answer, the next request", () => {
  const m = empty("codex", "x", "c1"), rec = (o: object) => { for (const ev of codexLine(JSON.stringify({ timestamp: "2026-11-24T10:00:01.000Z", ...o }))) fold(m, ev); };
  const ask = (text: string) => rec({ type: "event_msg", payload: { type: "item_completed", item: { type: "UserMessage", id: text, content: [{ type: "text", text }] } } });
  ask("which spelling?");
  rec({ type: "response_item", payload: { type: "function_call", name: "request_user_input_async", call_id: "q1", arguments: JSON.stringify({ questions: [{ title: "Keep colour or color?", options: ["colour", "color"] }] }) } });
  rec({ type: "response_item", payload: { type: "function_call_output", call_id: "q1", output: JSON.stringify({ accepted: true }) } }); // answered at once: it was put, not answered
  rec({ type: "event_msg", payload: { type: "task_complete" } });
  const now = at("2026-11-24T10:00:05.000Z"), says = () => snapshot([m], now).tasks.map((t) => [t.title, t.card!.says]);
  assert.equal(m.turns[0]!.calls[0]!.input.questions && JSON.stringify(m.turns[0]!.calls[0]!.input.questions), '[{"question":"Keep colour or color?","options":[{"label":"colour"},{"label":"color"}]}]');
  assert.deepEqual([status(m, now), says()], ["needs you", [["which spelling?", "needs you"]]]);
  ask("color");
  rec({ type: "event_msg", payload: { type: "task_complete" } });
  assert.deepEqual([status(m, now), says()], ["idle", [["which spelling?", "done"], ["color", "done"]]]);
});

test("two sessions whose ids begin alike (Codex's begin with the time) keep cards apart", () => {
  const a = empty("codex", "a", "019a1b2c-0000-7000-8000-00000000000a"), b = empty("codex", "b", "019a1b2c-0000-7000-8000-00000000000b");
  for (const m of [a, b]) fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  const ids = snapshot([a, b], 0).tasks.map((t) => t.id);
  assert.equal(new Set(ids).size, 2);
});

test("a long session folds its oldest requests into one card", () => {
  const m = empty("claude", "x", "s1");
  for (let i = 1; i <= 11; i++) {
    fold(m, { k: "ask", at: `2026-11-24T10:${String(i).padStart(2, "0")}:00.000Z`, text: `request ${i}`, side: "" });
    fold(m, { k: "end", at: `2026-11-24T10:${String(i).padStart(2, "0")}:30.000Z`, side: "" });
  }
  const s = snapshot([m], at("2026-11-24T11:00:00.000Z"));
  assert.deepEqual(s.tasks.map((t) => t.title), ["3 earlier requests", ...[4, 5, 6, 7, 8, 9, 10, 11].map((i) => `request ${i}`)]);
  assert.equal(s.tasks[0]!.card!.kind, "earlier");
  assert.equal(s.edges.length, 8);
});

test("a title is the first line that says something, without its markup, cut at a word", () => {
  assert.equal(titleOf("\n\n## Fix `the` bug\nmore"), "Fix `the` bug");
  assert.equal(titleOf("- [ ] one\n- two"), "[ ] one");
  assert.equal(titleOf("```python\n---\n"), ""); // a code fence's line is not words
  assert.equal(titleOf("`slug()` now collapses dashes."), "`slug()` now collapses dashes."); // code in a sentence keeps its marks
  assert.ok(titleOf("word ".repeat(40)).length <= 72);
});

/** A session with one request and the given agents launched from it, each its own thread. */
function launch(n: number, at0 = "2026-11-24T10:00:00.000Z") {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: at0, text: "fan out", side: "" });
  for (let i = 1; i <= n; i++) {
    fold(m, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: `c${i}`, name: "Agent", input: { description: `Agent ${i}`, prompt: `Do part ${i}.\n`, subagent_type: "general-purpose", model: "sonnet" }, side: "" });
    fold(m, { k: "result", at: "2026-11-24T10:00:01.500Z", id: `c${i}`, error: false, out: "launched", err: "", interrupted: false, exit: 0, more: { isAsync: true, status: "async_launched", agentId: `g${i}`, resolvedModel: "claude-sonnet-5-5" } });
    fold(m, { k: "ask", at: "2026-11-24T10:00:02.000Z", text: `Do part ${i}.\n`, side: `g${i}` });
    fold(m, { k: "tool", at: "2026-11-24T10:00:03.000Z", id: `b${i}`, name: "Bash", input: { command: "make" }, side: `g${i}` });
  }
  fold(m, { k: "end", at: "2026-11-24T10:00:04.000Z", side: "" });
  return m;
}
const meta = (o: Partial<AgentMeta>): AgentMeta => ({ type: "general-purpose", description: "", model: "", effort: "", background: true, finished: false, parent: "", call: "", ...o });
const late = at("2026-11-24T12:00:00.000Z"); // two hours on: the session idle

test("a finished agent is done in an idle session, and its status line is its last words", () => {
  const m = launch(2);
  m.sides.get("g1")!.meta = meta({ finished: true });
  fold(m, { k: "say", at: "2026-11-24T10:00:05.000Z", text: "Part 1 is done; the build passes.", side: "g1", model: "claude-sonnet-5-5" });
  const s = snapshot([m], late), [one, two] = s.tasks.slice(1);
  assert.deepEqual([one!.state, one!.card!.says, one!.note, one!.card!.sent!.returned], ["done", "done", "Part 1 is done; the build passes.", "Part 1 is done; the build passes."]);
  assert.deepEqual([two!.state, two!.card!.says], ["waiting", "not finished, quiet"]); // neither finished nor writing: said so, not "idle"
});

test("an agent that handed back is done, and what it handed back is returned whole", () => {
  const m = launch(1), report = `## Part 1\n\n${"line\n".repeat(2000)}`;
  fold(m, { k: "tool", at: "2026-11-24T10:00:06.000Z", id: "h1", name: "SubagentHandback", input: { message: report }, side: "g1" });
  const t = snapshot([m], late).tasks[1]!;
  assert.deepEqual([t.state, t.note, t.card!.sent!.returned === report, t.card!.ended], ["done", "Part 1", true, "2026-11-24T10:00:06.000Z"]);
  assert.deepEqual([t.title, t.agent, t.model, t.card!.sent!.prompt, t.card!.sent!.model], ["Agent 1", "general-purpose", "claude-sonnet-5-5", "Do part 1.\n", "claude-sonnet-5-5"]); // the resolved model
});

test("an agent whose own file is being written is working, though its session is idle", () => {
  const m = launch(1);
  m.sides.get("g1")!.touched = late - 5000;
  const s = snapshot([m], late);
  assert.equal(s.sessions![0]!.status, "idle");
  assert.deepEqual([s.tasks[1]!.state, s.tasks[1]!.card!.says], ["running", "working"]);
});

test("an agent launched while a task was in progress is a card under that task", () => {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "build it", side: "" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: "w", name: "TodoWrite", input: { todos: [{ content: "Write it", status: "completed" }, { content: "Test it", status: "in_progress" }] }, side: "" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:02.000Z", id: "c1", name: "Agent", input: { description: "Run the tests", prompt: "pytest" }, side: "" });
  fold(m, { k: "result", at: "2026-11-24T10:00:09.000Z", id: "c1", error: false, out: "12 passed", err: "", interrupted: false, exit: 0, more: { status: "completed", agentId: "t1" } });
  // the list written again, its task completed: the agent stays under it
  fold(m, { k: "tool", at: "2026-11-24T10:00:09.500Z", id: "w2", name: "TodoWrite", input: { todos: [{ content: "Write it", status: "completed" }, { content: "Test it", status: "completed" }] }, side: "" });
  const s = snapshot([m], at("2026-11-24T10:00:10.000Z"));
  const task = s.tasks.find((t) => t.title === "Test it")!, sub = s.tasks.find((t) => t.title === "Run the tests")!;
  assert.ok(sub, "a request with a task list still draws its agents");
  assert.deepEqual([s.edges.some(([a, b]) => a === task.id && b === sub.id), sub.card!.sent!.by, sub.state], [true, task.id, "done"]);
});

test("an agent of a request folded into the earlier ones is a card under that card", () => {
  const m = launch(1);
  for (let i = 2; i <= 10; i++) fold(m, { k: "ask", at: `2026-11-24T10:${String(i).padStart(2, "0")}:00.000Z`, text: `request ${i}`, side: "" });
  const s = snapshot([m], late), earlier = s.tasks[0]!, sub = s.tasks.find((t) => t.title === "Agent 1")!;
  assert.deepEqual([earlier.title, sub.card!.sent!.by, s.edges.some(([a, b]) => a === earlier.id && b === sub.id)], ["2 earlier requests", earlier.id, true]);
});

test("more agents than a card fans out to fold into one that says how many and names them; none is lost", () => {
  const m = launch(FAN + 3), s = snapshot([m], late);
  const subs = s.tasks.filter((t) => t.card!.kind === "subagent");
  assert.equal(subs.length, FAN + 1);
  assert.deepEqual([subs.at(-1)!.title, subs.at(-1)!.full.split("\n")], ["3 more agents", [`Agent ${FAN + 1}`, `Agent ${FAN + 2}`, `Agent ${FAN + 3}`]]);
  assert.ok(s.edges.every(([a, b]) => s.tasks.some((t) => t.id === a) && s.tasks.some((t) => t.id === b))); // no line to a card not drawn
  assert.equal(snapshot([launch(FAN + 1)], late).tasks.at(-1)!.title, "1 more agent");
});

test("an agent of an agent is a card under the agent that launched it; one whose launch is nowhere, under its request", () => {
  const m = launch(1);
  fold(m, { k: "ask", at: "2026-11-24T10:00:03.000Z", text: "Check one file.", side: "n1" });
  m.sides.get("n1")!.meta = meta({ description: "Check a file", parent: "g1", finished: true });
  fold(m, { k: "ask", at: "2026-11-24T10:00:03.500Z", text: "Who launched me?", side: "o1" });
  const s = snapshot([m], late), parent = s.tasks.find((t) => t.title === "Agent 1")!, child = s.tasks.find((t) => t.title === "Check a file")!, lone = s.tasks.find((t) => t.title === "Who launched me?")!;
  assert.deepEqual([child.card!.sent!.by, child.card!.sent!.prompt, child.state, child.card!.side], [parent.id, "Check one file.", "done", "n1"]);
  assert.equal(lone.card!.sent!.by, s.tasks[0]!.id);
});

const use = (side: string, msg: string, model: string, output: number) =>
  ({ k: "use" as const, at: "2026-11-24T10:00:03.000Z", side, msg, model, usage: { input: 0, cacheWrite: 0, cacheRead: 0, output }, hour: 0, fast: false });

test("a card's tokens are its own thread's, each reply once: a request its own replies, an agent its own file's", () => {
  const m = launch(2);
  for (let i = 0; i < 2; i++) fold(m, use("", "r1", "claude-opus-5-5", 1_000_000)); // two lines of one reply
  fold(m, use("g1", "a1", "claude-sonnet-5-5", 500_000));
  fold(m, use("g2", "a2", "a-model-with-no-row", 10));
  const [req, one, two] = snapshot([m], late).tasks;
  assert.deepEqual([req!.card!.usage?.output, req!.card!.usd, req!.card!.began, req!.card!.ended], [1_000_000, 20, "2026-11-24T10:00:00.000Z", "2026-11-24T10:00:04.000Z"]);
  assert.deepEqual([one!.card!.usage?.output, one!.card!.usd, one!.card!.began], [500_000, 5, "2026-11-24T10:00:01.000Z"]);
  assert.deepEqual([two!.card!.usage?.output, two!.card!.usd], [10, null]); // no price: no figure
  assert.equal(snapshot([launch(1)], late).tasks[0]!.card!.usage, null); // a file that says no tokens: none
});

test("a page's totals count its cards by what they say, and every token once, a folded agent's too", () => {
  const m = launch(FAN + 1);
  m.sides.get("g1")!.meta = meta({ finished: true });
  fold(m, use("", "r1", "claude-opus-5-5", 1_000_000));
  for (let i = 1; i <= FAN + 1; i++) fold(m, use(`g${i}`, "a", "claude-opus-5-5", 1_000_000)); // the last one folded
  const s = snapshot([m], late);
  assert.deepEqual(s.totals, { done: 2, working: 0, waiting: FAN, needsYou: 0, tokens: (FAN + 2) * 1_000_000, usd: (FAN + 2) * 20 });
  fold(m, use("g2", "b", "a-model-with-no-row", 1));
  assert.equal(snapshot([m], late).totals!.usd, null); // one reply with no price: no figure for the page, never a guess
});

test("agents whose notes name each other as parent are drawn, under their request, and the page still draws", () => {
  const m = launch(0);
  for (const [id, parent] of [["p", "q"], ["q", "p"], ["r", "r"]] as const) {
    fold(m, { k: "ask", at: "2026-11-24T10:00:03.000Z", text: `agent ${id}`, side: id });
    m.sides.get(id)!.meta = meta({ parent, finished: true });
  }
  const s = snapshot([m], late);
  assert.deepEqual(s.tasks.slice(1).map((t) => [t.title, t.card!.sent!.by]), [["agent p", s.tasks[0]!.id], ["agent q", s.tasks[0]!.id], ["agent r", s.tasks[0]!.id]]);
});

test("Cursor: a card a request, its files from the calls' inputs, its commands run with no result seen, and no time for how long", async () => {
  const m = await read("cursor.jsonl", "cursor"), now = at("2026-11-24T18:00:00.000Z");
  const s = snapshot([m], now);
  assert.deepEqual(s.sessions!.map((x) => [x.agent, x.status, x.requests, x.receipt!.tests]), [["cursor", "idle", 2, "unseen"]]);
  const [first, second] = s.tasks.filter((t) => t.card!.kind === "request");
  assert.deepEqual([first!.title, first!.state, first!.agent, first!.changed], ["Fix the word counter: two spaces in a row count as a word.", "done", "Cursor", ["count.py", "test_count.py"]]);
  assert.deepEqual(first!.card!.receipt!.checks.map((c) => [c.tool, c.verdict]), [["pytest", "unseen"]]); // ran; never a tick
  assert.deepEqual([first!.card!.began, first!.card!.ended], ["2026-11-24T14:05:00.000Z", ""]); // typed at; its end is not said
  assert.deepEqual(second!.changed, ["count.py", "NOTES.md", "old_notes.txt"]);
  assert.deepEqual(second!.card!.receipt!.flags.map((f) => [f.kind, f.line]), [["delete", "old_notes.txt"]]);
  assert.ok(s.tasks.some((t) => t.card!.kind === "subagent" && t.title === "Review the counter"));
  // still being written: working by its file's last write, as no process of Cursor's says
  m.touched = now - 1000;
  assert.equal(snapshot([m], now).sessions![0]!.status, "working");
  m.touched = now - QUIET - 60_000;
  assert.equal(snapshot([m], now).sessions![0]!.status, "idle");
});

test("Cursor: a turn that ended in an error (an abort, the provider's, the connection's) says interrupted, not done", () => {
  const m = empty("cursor", "x");
  ['{"role":"user","message":{"content":[{"type":"text","text":"<user_query>Rename the counter.</user_query>"}]}}',
   '{"role":"assistant","message":{"content":[{"type":"tool_use","name":"Read","input":{"path":"/work/app/count.py"}}]}}',
   '{"type":"turn_ended","status":"error","error":"made-up words"}'].flatMap(cursorLine).forEach((e) => fold(m, e));
  assert.equal(m.turns[0]!.stopped, true);
  assert.equal(snapshot([m], 0).tasks[0]!.card!.says, "interrupted");
});

test("Cursor: a question it put to the person needs you until its file says more; another file's lines do not answer it", () => {
  const now = at("2026-11-24T18:00:00.000Z"), mine = cursorReader(), other = cursorReader();
  const m = empty("cursor", "x"), take = (line: string) => mine(line).forEach((e) => fold(m, e));
  take('{"role":"user","message":{"content":[{"type":"text","text":"<user_query>Rename the counter.</user_query>"}]}}');
  take('{"role":"assistant","message":{"content":[{"type":"tool_use","name":"AskQuestion","input":{"title":"Which name?","questions":[{"id":"n","prompt":"Which name?","options":[{"id":"a","label":"tally"}]}]}}]}}');
  m.touched = now - 5 * 60_000;
  other('{"role":"assistant","message":{"content":[{"type":"text","text":"Another session goes on."}]}}');
  assert.equal(status(m, now), "needs you");
  take('{"role":"assistant","message":{"content":[{"type":"text","text":"Renaming it to tally."}]}}'); // answered: it went on
  m.touched = now - 1000;
  assert.equal(status(m, now), "working");
});

test("Cursor: a flag from a command is the fact that it ran, its exit code not recorded; on a line with others, a guess", () => {
  const m = empty("cursor", "x"), read = cursorReader();
  ['{"role":"user","message":{"content":[{"type":"text","text":"<user_query>Ship it.</user_query>"}]}}',
   '{"role":"assistant","message":{"content":[{"type":"tool_use","name":"Shell","input":{"command":"git push --force origin main"}}]}}',
   '{"role":"assistant","message":{"content":[{"type":"tool_use","name":"Shell","input":{"command":"pytest && git push"}}]}}'].flatMap(read).forEach((e) => fold(m, e));
  assert.deepEqual(snapshot([m], 0).tasks[0]!.card!.receipt!.flags.map((f) => [f.line, f.guess, f.note]), [
    ["git push --force origin main", false, "it ran git with a force flag; its exit code was not recorded"],
    ["git push --force origin main", false, "it ran git push; its exit code was not recorded"],
    ["git push", true, "git push is on a line whose exit code was not recorded: whether it ran, or worked, is not seen"],
  ]);
});

test("Cursor: a session is last heard of at its file's last write, a request with no stamp too", () => {
  const m = empty("cursor", "x"), written = at("2026-11-24T18:00:00.000Z");
  cursorLine('{"role":"user","message":{"content":[{"type":"text","text":"<user_query>Rename the counter.</user_query>"}]}}').forEach((e) => fold(m, e));
  m.touched = written;
  assert.equal(info(m, "idle").last, "2026-11-24T18:00:00.000Z");
});

test("Cursor: a subagent's card is its own file's: its prompt, its calls, its files, working while it writes and done at its turn's end", () => {
  const now = at("2026-11-24T18:00:00.000Z"), m = empty("cursor", "x");
  const user = (text: string) => `{"role":"user","message":{"content":[{"type":"text","text":"<timestamp>Tuesday, Nov 24, 2026, 12:50 PM (UTC-5)</timestamp>\\n<user_query>\\n${text}\\n</user_query>"}]}}`;
  const sub = (name: string, input: object) => `{"role":"assistant","message":{"content":[{"type":"tool_use","name":"Subagent","input":${JSON.stringify({ ...input, description: name, subagent_type: "generalPurpose" })}}]}}`;
  const main = cursorReader(), side = cursorReader(), take = (line: string, as = "") => (as ? side : main)(line).forEach((e) => { if (as && e.k !== "meta" && e.k !== "result") e.side = as; fold(m, e); });
  m.cwd = "/work/app";
  take(user("Tidy the counter."));
  take(sub("Rename the counter", { prompt: "Rename count to tally.", run_in_background: true }));
  take(sub("Look for callers", { prompt: "Find who calls count.", run_in_background: false })); // no file of its own: over with its request
  take('{"type":"turn_ended","status":"success"}');
  take(user("Rename count to tally."), "aa11");
  take('{"role":"assistant","message":{"content":[{"type":"tool_use","name":"StrReplace","input":{"path":"/work/app/count.py","old_string":"count","new_string":"tally"}}]}}', "aa11");
  m.touched = now - QUIET - 60_000;
  m.sides.get("aa11")!.touched = now - 1000;
  const card = (s: ReturnType<typeof snapshot>, title: string) => s.tasks.find((t) => t.title === title)!;
  let s = snapshot([m], now), rename = card(s, "Rename the counter");
  assert.deepEqual([rename.card!.side, rename.card!.sent!.prompt, rename.changed, rename.state, rename.card!.says], ["aa11", "Rename count to tally.", ["count.py"], "running", "working"]);
  assert.equal(card(s, "Look for callers").state, "done");
  assert.equal(status(m, now), "working"); // the request is over, the agent it left running is not
  m.sides.get("aa11")!.touched = now - QUIET - 60_000;
  assert.equal(card(snapshot([m], now), "Rename the counter").card!.says, "not finished, quiet");
  take('{"role":"assistant","message":{"content":[{"type":"text","text":"Renamed it to tally."}]}}', "aa11");
  take('{"type":"turn_ended","status":"success"}', "aa11");
  s = snapshot([m], now); rename = card(s, "Rename the counter");
  assert.deepEqual([rename.state, rename.note, rename.card!.sent!.returned, rename.card!.ended], ["done", "Renamed it to tally.", "Renamed it to tally.", ""]); // its end is not said
  assert.equal(status(m, now), "idle");
});
