// A session as it stands (src/sessions/model.ts), found by its folder (find.ts) and followed as it grows
// (follow.ts), on hand-made files (test/fixtures/sessions).
import assert from "node:assert/strict";
import { appendFileSync, copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { cwdOf, encoded, findAll, findCodex, GAP, glance, GLANCE, inside, NEWEST, procs, Scan } from "../src/sessions/find.ts";
import { Follow } from "../src/sessions/follow.ts";
import { empty, fold, sidesOf, subOver } from "../src/sessions/model.ts";
import { snapshot, status } from "../src/sessions/snapshot.ts";
import { FIX, read, ROLLOUT, scratch } from "./sessions.ts";

test("Claude Code: a request is the person's own words, not what Claude Code wrote into their turn", async () => {
  const m = await read("requests.jsonl");
  assert.equal(m.id, "requests"); // the file's name is the session's id: it is what `claude --resume` takes
  assert.equal(m.cwd, "/work/app");
  assert.equal(m.branch, "main");
  assert.equal(m.title, "Fix the word counter"); // the ai-title line
  assert.equal(m.model, "claude-haiku-5-5");
  // three requests: the ask, the slash command as typed, the follow-up; no caveat, no command output, no task notice
  assert.deepEqual(m.turns.map((t) => t.text.split("\n")[0]), ["Fix the word counter: two spaces in a row count as a word.", "/review the counter", "Now make it count hyphenated words as one."]);
  const [first, second, third] = m.turns;
  assert.deepEqual(first!.calls.map((c) => [c.name, c.done, c.error]), [["Read", true, false], ["Edit", true, false], ["Write", true, false], ["Bash", true, false]]);
  assert.ok(first!.ended && !first!.stopped);
  assert.equal(first!.calls.at(-1)!.exit, 0);
  assert.deepEqual([second!.calls[0]!.error, second!.calls[0]!.exit], [true, 128]); // a failed command says its code
  assert.ok(second!.stopped, "[Request interrupted by user] ends the request it interrupts");
  // the last request: its command is out, and the truncated last line (its result, half written) is not read
  assert.deepEqual(third!.calls.map((c) => [c.name, c.done]), [["Bash", false]]);
  assert.ok(!third!.ended);
});

test("the agent's own task list belongs to the request it was written in, and a call to the task in progress", async () => {
  const m = await read("tasks.jsonl");
  assert.deepEqual(m.turns[0]!.todos.map((t) => [t.id, t.title, t.state, t.calls.map((c) => c.name)]), [
    ["1", "Write the CSV writer", "completed", ["Write", "TaskUpdate"]], // the call that ends it is its own
    ["2", "Test an empty table", "in_progress", ["Bash"]],
    ["3", "Say it in the README", "pending", []],
  ]);
  assert.equal(m.doing?.id, "2");
});

test("a subagent's thread is found by its call's result, by its own file's note, or by its first line", async () => {
  const m = await read("subagents.jsonl");
  assert.deepEqual(m.subs.map((s) => [s.kind, s.title, s.turn, sidesOf(m, s).map((x) => x.id), subOver(m, s)]), [
    ["subagent", "Review the parser", 1, ["aaa111"], true], // back: its call answered
    ["subagent", "Review the printer", 1, ["bbb222"], false], // launched behind the request, its thread not at its end
    ["workflow", "release-check", 1, ["ccc333"], true], // every agent of its run ended
  ]);
  assert.equal(m.sides.get("aaa111")!.call, "a1"); // its note beside it names the call
  // with no note and no result yet, its first line is its call's prompt word for word
  const n = empty("claude", "x", "s1");
  fold(n, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  fold(n, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: "a", name: "Agent", input: { description: "Count the lines", prompt: "wc -l *.py" }, side: "" });
  fold(n, { k: "ask", at: "2026-11-24T10:00:02.000Z", text: "wc -l *.py", side: "zzz" });
  fold(n, { k: "tool", at: "2026-11-24T10:00:03.000Z", id: "z1", name: "Bash", input: { command: "wc -l *.py" }, side: "zzz" });
  assert.deepEqual(sidesOf(n, n.subs[0]!).map((x) => [x.id, x.calls.length]), [["zzz", 1]]);
  assert.equal(n.turns[0]!.calls.length, 1); // a subagent's call is its thread's, not the request's
});

test("Codex: a rollout reads into the same model, its commands by their exit codes and a patch by its files", async () => {
  const m = await read(ROLLOUT, "codex");
  assert.equal(m.id, "01a20f92-0000-7000-8000-000000000001");
  assert.deepEqual([m.cwd, m.branch, m.head.slice(0, 7), m.model], ["/work/app", "main", "25af821", "gpt-5.6-sol"]); // its model from the turn's turn_context
  assert.equal(m.turns.length, 1); // the environment Codex writes into the person's turn is not a request
  const calls = m.turns[0]!.calls;
  assert.deepEqual(calls.map((c) => [c.name, c.input.command ?? c.input.file_path, c.exit, c.error]), [
    ["Bash", "cat slug.py", 0, false], ["Edit", "/work/app/slug.py", null, false], ["Write", "/work/app/test_punctuation.py", null, false],
    ["Bash", "python3 -m unittest", 1, true], ["Agent", undefined, null, false], ["Bash", "python3 -m unittest", 0, false],
  ]);
});

test("a session is a folder's by the cwd its lines say, in the folder or inside it", async () => {
  assert.equal(encoded("/Users/me/My Repo.v2"), "-Users-me-My-Repo-v2");
  assert.equal(cwdOf('{"type":"x"}\n{"cwd":"/a/\\"b\\"/c","type":"user"}'), '/a/"b"/c');
  assert.ok(inside("/a/b", "/a/b") && inside("/a/b/c", "/a/b"));
  assert.ok(!inside("/a/bc", "/a/b") && !inside("/a", "/a/b") && !inside("", "/a/b"));
  const home = scratch(), folder = path.join(home, "work", "app");
  try {
    mkdirSync(folder, { recursive: true });
    const here = (file: string, cwd: string) => writeFileSync(file, readFileSync(path.join(FIX, "requests.jsonl"), "utf8").replaceAll('"/work/app', `"${cwd}`));
    const projects = path.join(home, "claude", "projects");
    mkdirSync(path.join(projects, encoded(folder)), { recursive: true });
    here(path.join(projects, encoded(folder), "aaaa.jsonl"), folder);
    here(path.join(projects, encoded(folder), "bbbb.jsonl"), `${folder}-other`); // another folder under the same name: its lines say so
    here(path.join(projects, encoded(folder), "agent-old1.jsonl"), folder); // an older version's subagent transcript: not a session
    mkdirSync(path.join(projects, `${encoded(folder)}-sub`), { recursive: true });
    here(path.join(projects, `${encoded(folder)}-sub`, "cccc.jsonl"), path.join(folder, "sub")); // started inside the folder
    const day = path.join(home, "codex", "sessions", "2026", "11", "24");
    mkdirSync(day, { recursive: true });
    writeFileSync(path.join(day, ROLLOUT), readFileSync(path.join(FIX, ROLLOUT), "utf8").replaceAll('"/work/app', `"${folder}`));
    copyFileSync(path.join(FIX, ROLLOUT), path.join(day, "rollout-2026-11-24T11-00-00-elsewhere.jsonl")); // another folder's
    // a subagent's rollout, in the folder too: its session_meta names the thread that spawned it, whose page draws it
    writeFileSync(path.join(day, "rollout-2026-11-24T10-00-14-01a20f92-0000-7000-8000-000000000002.jsonl"), `${JSON.stringify({ timestamp: "2026-11-24T10:00:14.000Z", type: "session_meta",
      payload: { id: "01a20f92-0000-7000-8000-000000000002", source: { subagent: { thread_spawn: { parent_thread_id: "01a20f92-0000-7000-8000-000000000001", depth: 1, agent_path: "/root/check_the_docs" } } },
                 cwd: folder, thread_source: "subagent", parent_thread_id: "01a20f92-0000-7000-8000-000000000001" } })}\n`);
    const all = await findAll(folder, { claude: path.join(home, "claude"), codex: path.join(home, "codex") });
    // ponytail: findCodex looks back 30 days from now; the fixture's day is asked for by its own date below
    const codex = findCodex(folder, path.join(home, "codex"), 2, Date.parse("2026-11-25T00:00:00Z"));
    assert.deepEqual(all.filter((f) => f.agent === "claude").map((f) => f.id).sort(), ["aaaa", "cccc"]);
    assert.deepEqual((await codex).map((f) => [f.agent, f.id]), [["codex", "01a20f92-0000-7000-8000-000000000001"]]);
    assert.deepEqual(await findAll(path.join(home, "nowhere"), { claude: path.join(home, "claude"), codex: path.join(home, "codex") }), []);
    assert.deepEqual(await findAll(folder, { claude: path.join(home, "no-claude"), codex: path.join(home, "no-codex") }), []); // neither agent installed
    // a running Claude Code's record of itself: only while its process is there
    mkdirSync(path.join(home, "claude", "sessions"));
    writeFileSync(path.join(home, "claude", "sessions", "41.json"), JSON.stringify({ pid: 41, sessionId: "aaaa", cwd: folder, status: "busy", statusUpdatedAt: 1798439280000 }));
    writeFileSync(path.join(home, "claude", "sessions", "42.json"), JSON.stringify({ pid: 42, sessionId: "gone", cwd: folder, status: "idle" }));
    writeFileSync(path.join(home, "claude", "sessions", "43.json"), "{ half");
    const live = await procs(path.join(home, "claude"), (pid) => pid === 41);
    assert.deepEqual([...live.values()], [{ pid: 41, session: "aaaa", cwd: folder, status: "busy", updated: 1798439280000 }]);
  } finally { rmSync(home, { recursive: true }); }
});

test("a session is followed as it grows, its subagents' files beside it, and a file that goes away says so in one line", async () => {
  const dir = scratch();
  try {
    cpSync(path.join(FIX, "subagents"), path.join(dir, "s"), { recursive: true });
    const file = path.join(dir, "s.jsonl"), whole = readFileSync(path.join(FIX, "subagents.jsonl"), "utf8").split("\n").filter(Boolean);
    writeFileSync(file, `${whole.slice(0, 3).join("\n")}\n`);
    const f = new Follow({ agent: "claude", file, id: "s", cwd: "/work/app", mtime: 0, size: 1 });
    assert.equal(await f.read(), true);
    assert.deepEqual(f.model.subs.map((s) => s.title), ["Review the parser", "Review the printer"]);
    assert.equal(await f.read(), false); // nothing new: the page is not drawn again
    appendFileSync(file, `${whole.slice(3).join("\n")}\n`);
    assert.equal(await f.read(), true);
    assert.equal(f.model.turns.length, 2);
    assert.equal(f.model.subs.length, 3);
    // rewritten shorter (a compaction, a restore): read from its start, and nothing is there twice
    writeFileSync(file, `${whole.slice(0, 5).join("\n")}\n`);
    assert.equal(await f.read(), true);
    assert.deepEqual([f.model.turns.length, f.model.subs.length, f.model.sides.size], [1, 2, 3]);
    appendFileSync(file, `${whole.slice(5).join("\n")}\n`);
    await f.read();
    assert.deepEqual([f.model.turns.length, f.model.subs.length, f.model.sides.get("aaa111")!.calls.length], [2, 3, 1]);
    rmSync(file);
    assert.equal(await f.read(), true);
    assert.match(f.model.error, /^cannot read .*s\.jsonl: ENOENT$/);
    assert.equal(f.model.turns.length, 2); // and what was read of it is still there
  } finally { rmSync(dir, { recursive: true }); }
});

test("the folder is looked at cheaply: a full listing now and then, a few stats between, and at once when a session is added", async () => {
  const home = scratch(), folder = path.join(home, "work", "app");
  try {
    const dir = path.join(home, "claude", "projects", encoded(folder));
    mkdirSync(dir, { recursive: true });
    mkdirSync(folder, { recursive: true });
    const line = (text: string) => `${JSON.stringify({ type: "user", cwd: folder, sessionId: "s", timestamp: "2026-11-24T10:00:00.000Z", message: { content: text } })}\n`;
    for (let i = 0; i < NEWEST + 5; i++) writeFileSync(path.join(dir, `s${String(i).padStart(2, "0")}.jsonl`), line("go"));
    const scan = new Scan(folder, { claude: path.join(home, "claude"), codex: path.join(home, "codex") });
    assert.equal((await scan.look(1_000_000)).length, NEWEST + 5);
    const newest = scan.found[0]!.file, oldest = scan.found.at(-1)!.file;
    appendFileSync(newest, line("more"));
    appendFileSync(oldest, line("more"));
    const quick = await scan.look(1_002_000); // two seconds on: only the newest few are asked their size
    assert.ok(quick.find((f) => f.file === newest)!.size > line("go").length);
    assert.equal(quick.find((f) => f.file === oldest)!.size, line("go").length); // not asked, until the next full listing
    writeFileSync(path.join(dir, "new.jsonl"), line("a new session")); // a session begins: its directory says something was added
    assert.ok((await scan.look(1_004_000)).some((f) => f.id === "new"));
    assert.ok((await scan.look(1_004_000 + 31_000)).find((f) => f.file === oldest)!.size > line("go").length); // the full listing catches up
    // a folder whose directory holds no session of its own yet (another folder's, under the same name) is watched all the same
    const bare = path.join(home, "work", "bare"), its = path.join(home, "claude", "projects", encoded(bare));
    mkdirSync(its, { recursive: true });
    mkdirSync(bare, { recursive: true });
    writeFileSync(path.join(its, "other.jsonl"), line("go")); // its lines say another folder
    const empty = new Scan(bare, { claude: path.join(home, "claude"), codex: path.join(home, "codex") });
    assert.deepEqual(await empty.look(2_000_000), []);
    writeFileSync(path.join(its, "first.jsonl"), line("go").replace(JSON.stringify(folder), JSON.stringify(bare)));
    assert.deepEqual((await empty.look(2_002_000)).map((f) => f.id), ["first"], "found at the next look, not at the next full listing");
  } finally { rmSync(home, { recursive: true }); }
});

test("a session at a glance: its start and its end, and never the megabytes between", async () => {
  const dir = scratch(), file = path.join(dir, "big.jsonl");
  try {
    const line = (n: number) => `${JSON.stringify({ n, pad: "x".repeat(2000) })}\n`;
    let text = "";
    for (let n = 0; text.length < 3 * (GLANCE.head + GLANCE.tail); n++) text += line(n);
    writeFileSync(file, text);
    const lines = (await glance({ agent: "claude", file, id: "big", cwd: "/w", mtime: 0, size: text.length })).filter(Boolean);
    assert.equal(lines.filter((l) => l === GAP).length, 1, "what was left out is marked, once, between the two ends");
    const got = lines.filter((l) => l !== GAP).map((l) => JSON.parse(l).n as number);
    assert.ok(got[lines.indexOf(GAP)]! - got[lines.indexOf(GAP) - 1]! > 100, "the megabytes between were not read");
    assert.equal(got[0], 0);
    assert.equal(got.at(-1), text.split("\n").length - 2); // the last whole line
    assert.ok(got.length < (GLANCE.head + GLANCE.tail) / 2000, "only the two ends are read"); // and every line read is whole: JSON.parse did not throw
    assert.deepEqual(await glance({ agent: "claude", file: path.join(dir, "none"), id: "x", cwd: "/w", mtime: 0, size: 9 }), []);
  } finally { rmSync(dir, { recursive: true }); }
});

test("a reply's tokens are counted once, on the thread that spent them, with what they would cost", () => {
  const m = empty("claude", "x", "s1"), u = { input: 10, cacheWrite: 0, cacheRead: 1_000_000, output: 1000 };
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  for (let i = 0; i < 3; i++) fold(m, { k: "use", at: "2026-11-24T10:00:01.000Z", side: "", msg: "msg_1", model: "claude-opus-5-5", usage: u, hour: 0, fast: false }); // a line a block
  fold(m, { k: "use", at: "2026-11-24T10:00:02.000Z", side: "a1", msg: "msg_1", model: "claude-sonnet-5-5", usage: u, hour: 0, fast: false }); // an agent's own reply
  assert.deepEqual(m.turns[0]!.spend.usage, u);
  assert.equal(m.turns[0]!.spend.n, 1);
  assert.ok(Math.abs(m.turns[0]!.spend.usd! - 0.22004) < 1e-9);
  assert.deepEqual([m.sides.get("a1")!.spend.n, m.sides.get("a1")!.model], [1, "claude-sonnet-5-5"]);
  fold(m, { k: "use", at: "2026-11-24T10:00:03.000Z", side: "", msg: "msg_2", model: "a-model-with-no-price", usage: u, hour: 0, fast: false });
  assert.deepEqual([m.turns[0]!.spend.n, m.turns[0]!.spend.usd], [2, null]); // no row: no figure, never a guess
});

test("a reply whose lines say a growing usage (an older Claude Code) counts once, by its last line", () => {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  for (const output of [8, 8, 269]) fold(m, { k: "use", at: "2026-11-24T10:00:01.000Z", side: "", msg: "msg_1", model: "claude-opus-5-5", usage: { input: 10, cacheWrite: 0, cacheRead: 0, output }, hour: 0, fast: false });
  assert.deepEqual([m.turns[0]!.spend.n, m.turns[0]!.spend.usage.output, m.turns[0]!.spend.usage.input], [1, 269, 10]);
});

test("an agent that hands back is over, and what it handed back is kept; its replies do not change the session's model", () => {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  fold(m, { k: "say", at: "2026-11-24T10:00:00.500Z", text: "On it.", side: "", model: "claude-fable-5-2" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: "a", name: "Agent", input: { description: "Count", prompt: "wc -l" }, side: "" });
  fold(m, { k: "result", at: "2026-11-24T10:00:01.500Z", id: "a", error: false, out: "", err: "", interrupted: false, exit: 0, more: { isAsync: true, status: "async_launched", agentId: "z" } });
  fold(m, { k: "say", at: "2026-11-24T10:00:02.000Z", text: "Counting.", side: "z", model: "claude-haiku-5-5" });
  const s = m.subs[0]!;
  assert.equal(subOver(m, s), false);
  fold(m, { k: "tool", at: "2026-11-24T10:00:03.000Z", id: "h", name: "SubagentHandback", input: { message: "## 12 lines\n\nin all." }, side: "z" });
  assert.equal(subOver(m, s), true);
  assert.deepEqual([m.sides.get("z")!.returned, m.sides.get("z")!.first, m.model], ["## 12 lines\n\nin all.", "2026-11-24T10:00:02.000Z", "claude-fable-5-2"]);
});

test("an agent its note says finished is over, though its last line says nothing of it", () => {
  const m = empty("claude", "x", "s1");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "go", side: "" });
  fold(m, { k: "tool", at: "2026-11-24T10:00:01.000Z", id: "a", name: "Agent", input: { prompt: "p" }, side: "" });
  fold(m, { k: "result", at: "2026-11-24T10:00:01.500Z", id: "a", error: false, out: "", err: "", interrupted: false, exit: 0, more: { isAsync: true, agentId: "z" } });
  fold(m, { k: "tool", at: "2026-11-24T10:00:02.000Z", id: "b", name: "Bash", input: { command: "ls" }, side: "z" });
  assert.equal(subOver(m, m.subs[0]!), false);
  m.sides.get("z")!.meta = { type: "general-purpose", description: "", model: "", effort: "", background: true, finished: true, parent: "", call: "a" };
  assert.equal(subOver(m, m.subs[0]!), true);
});

test("an agent's note is read until it says finished; with none, its transcript alone says what it did", async () => {
  const dir = scratch(), file = path.join(dir, "s9.jsonl"), sub = path.join(dir, "s9", "subagents");
  mkdirSync(sub, { recursive: true });
  const line = (o: object) => `${JSON.stringify({ sessionId: "s9", cwd: "/work/app", timestamp: "2026-11-24T10:00:00.000Z", ...o })}\n`;
  writeFileSync(file, line({ type: "user", message: { role: "user", content: "go" } })
    + line({ type: "assistant", message: { id: "m1", stop_reason: "tool_use", content: [{ type: "tool_use", id: "c1", name: "Agent", input: { description: "Look", prompt: "look around" } }] } })
    + line({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "launched" }] }, toolUseResult: { isAsync: true, status: "async_launched", agentId: "q1" } }));
  writeFileSync(path.join(sub, "agent-q1.jsonl"), line({ type: "user", isSidechain: true, agentId: "q1", message: { role: "user", content: "look around" } })
    + line({ type: "assistant", isSidechain: true, agentId: "q1", message: { id: "m2", stop_reason: "tool_use", content: [{ type: "tool_use", id: "b1", name: "Bash", input: { command: "ls" } }] } }));
  const f = new Follow({ agent: "claude", file, id: "s9", cwd: "/work/app", mtime: 0, size: 1 });
  await f.read();
  const side = f.model.sides.get("q1")!;
  assert.deepEqual([side.meta, side.prompt, side.touched > 0, subOver(f.model, f.model.subs[0]!)], [null, "look around", true, false]); // a missing note: not finished, not lost
  writeFileSync(path.join(sub, "agent-q1.meta.json"), JSON.stringify({ agentType: "Explore", description: "Look", toolUseId: "c1", requestShape: "background", model: "haiku", effort: "low", finished: false }));
  assert.ok(await f.read());
  assert.deepEqual([side.meta?.type, side.meta?.effort, side.meta?.background, side.call, subOver(f.model, f.model.subs[0]!)], ["Explore", "low", true, "c1", false]);
  writeFileSync(path.join(sub, "agent-q1.meta.json"), JSON.stringify({ agentType: "Explore", toolUseId: "c1", finished: true }));
  assert.ok(await f.read());
  assert.equal(subOver(f.model, f.model.subs[0]!), true);
  rmSync(dir, { recursive: true });
});

test("a workflow whose agent was cut off is over once its run's record says so: completed, or killed and stopped", async () => {
  const dir = scratch(), file = path.join(dir, "s8.jsonl"), runs = path.join(dir, "s8", "workflows");
  const line = (o: object) => `${JSON.stringify({ sessionId: "s8", cwd: "/work/app", timestamp: "2026-11-24T10:00:00.000Z", ...o })}\n`;
  const launch = (id: string, run: string) => line({ type: "assistant", message: { id: `m${id}`, stop_reason: "tool_use", content: [{ type: "tool_use", id, name: "Workflow", input: { name: `flow ${id}` } }] } })
    + line({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "launched" }] }, toolUseResult: { isAsync: true, status: "async_launched", runId: run } });
  writeFileSync(file, line({ type: "user", message: { role: "user", content: "go" } }) + launch("c1", "wf_a-1") + launch("c2", "wf_b-2") + line({ type: "system", subtype: "turn_duration" }));
  for (const [run, agent] of [["wf_a-1", "w1"], ["wf_b-2", "w2"]]) {
    mkdirSync(path.join(dir, "s8", "subagents", "workflows", run!), { recursive: true });
    writeFileSync(path.join(dir, "s8", "subagents", "workflows", run!, `agent-${agent}.jsonl`), line({ type: "user", isSidechain: true, agentId: agent, message: { role: "user", content: "check" } })
      + line({ type: "assistant", isSidechain: true, agentId: agent, message: { id: `m${agent}`, stop_reason: "tool_use", content: [{ type: "tool_use", id: `b${agent}`, name: "Bash", input: { command: "ls" } }] } }));
  }
  const f = new Follow({ agent: "claude", file, id: "s8", cwd: "/work/app", mtime: 0, size: 1 }), later = Date.parse("2026-11-25T10:00:00.000Z");
  // a scratch file is one just written: its time says nothing here, the run's record does
  const says = () => { f.model.touched = 0; for (const x of f.model.sides.values()) x.touched = 0; return snapshot([f.model], later).tasks.map((t) => [t.title, t.card!.says]); };
  await f.read();
  assert.deepEqual(says(), [["go", "done"], ["flow c1", "not finished, quiet"], ["check", "not finished, quiet"], ["flow c2", "not finished, quiet"], ["check", "not finished, quiet"]]);
  mkdirSync(runs);
  writeFileSync(path.join(runs, "wf_a-1.json"), JSON.stringify({ runId: "wf_a-1", status: "completed" }));
  writeFileSync(path.join(runs, "wf_b-2.json"), JSON.stringify({ runId: "wf_b-2", status: "killed" }));
  assert.ok(await f.read());
  assert.deepEqual(f.model.subs.map((s) => [s.status, subOver(f.model, s)]), [["completed", true], ["killed", true]]);
  assert.deepEqual(says(), [["go", "done"], ["flow c1", "done"], ["check", "done"], ["flow c2", "stopped"], ["check", "stopped"]]);
  rmSync(dir, { recursive: true });
});

test("an agent's file read again from its start keeps its tokens, its calls and its note", async () => {
  const dir = scratch(), file = path.join(dir, "s7.jsonl"), sub = path.join(dir, "s7", "subagents"), agent = path.join(sub, "agent-q2.jsonl");
  mkdirSync(sub, { recursive: true });
  const line = (o: object) => `${JSON.stringify({ sessionId: "s7", cwd: "/work/app", timestamp: "2026-11-24T10:00:00.000Z", ...o })}\n`;
  const reply = (id: string) => line({ type: "assistant", isSidechain: true, agentId: "q2", message: { id, model: "claude-opus-5-5", stop_reason: "tool_use",
    content: [{ type: "tool_use", id: `b${id}`, name: "Bash", input: { command: "ls" } }], usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 } } });
  const first = line({ type: "user", isSidechain: true, agentId: "q2", message: { role: "user", content: "look" } });
  writeFileSync(file, line({ type: "user", message: { role: "user", content: "go" } }));
  writeFileSync(agent, first + reply("m1") + reply("m2"));
  writeFileSync(path.join(sub, "agent-q2.meta.json"), JSON.stringify({ agentType: "Explore", finished: true }));
  const f = new Follow({ agent: "claude", file, id: "s7", cwd: "/work/app", mtime: 0, size: 1 });
  const side = () => f.model.sides.get("q2")!, now = () => [side().spend.usage.output, side().calls.length, side().meta?.type, side().file === agent];
  await f.read();
  assert.deepEqual(now(), [200, 2, "Explore", true]);
  writeFileSync(agent, first + reply("m1")); // shorter: read from its start
  await f.read();
  assert.deepEqual(now(), [100, 1, "Explore", true]);
  rmSync(dir, { recursive: true });
});

test("Cursor: a subagent's own file beside the session is its thread, tied to the call that launched it by its prompt", async () => {
  const dir = scratch(), home = path.join(dir, "c1"), sub = path.join(home, "subagents");
  mkdirSync(sub, { recursive: true });
  copyFileSync(path.join(FIX, "cursor.jsonl"), path.join(home, "c1.jsonl"));
  const user = (text: string) => `${JSON.stringify({ role: "user", message: { content: [{ type: "text", text: `<timestamp>Tuesday, Nov 24, 2026, 12:42 PM (UTC-5)</timestamp>\n<user_query>\n${text}\n</user_query>` }] } })}\n`;
  const tool = (name: string, input: object) => `${JSON.stringify({ role: "assistant", message: { content: [{ type: "tool_use", name, input }] } })}\n`;
  writeFileSync(path.join(sub, "aa11.jsonl"), user("Read count.py and say what is wrong.") + tool("Read", { path: "/work/app/count.py" }));
  writeFileSync(path.join(sub, "bb22.jsonl"), user("A prompt no call of this session sent.")); // its call is not in the file: drawn loose, not lost
  const f = new Follow({ agent: "cursor", file: path.join(home, "c1.jsonl"), id: "c1", cwd: "/work/app", mtime: 0, size: 1 });
  await f.read();
  const m = f.model, review = m.subs.find((s) => s.title === "Review the counter")!;
  assert.deepEqual([...m.sides.keys()].sort(), ["aa11", "bb22"]); // the session's own file is not one of them
  assert.deepEqual(sidesOf(m, review).map((x) => [x.id, x.prompt, x.first, x.calls.map((c) => c.name), x.ended, x.file]),
    [["aa11", "Read count.py and say what is wrong.", "2026-11-24T17:42:00.000Z", ["Read"], false, path.join(sub, "aa11.jsonl")]]);
  assert.ok(m.sides.get("aa11")!.touched > 0); // its file's last write: the only clock it has
  // it grows, and ends on its turn's end
  appendFileSync(path.join(sub, "aa11.jsonl"), `${tool("Shell", { command: "python -m pytest -q" })}${JSON.stringify({ role: "assistant", message: { content: [{ type: "text", text: "Two spaces count as a word." }] } })}\n{"type":"turn_ended","status":"success"}\n`);
  assert.ok(await f.read());
  const side = m.sides.get("aa11")!;
  assert.deepEqual([side.calls.map((c) => c.name), side.said, side.ended], [["Read", "Bash"], ["Two spaces count as a word."], true]);
  rmSync(dir, { recursive: true });
});

test("two subagents sent the same words each have a thread of their own, by the order they began", () => {
  const m = empty("cursor", "x");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "check both", side: "" });
  for (const id of ["c1", "c2"]) fold(m, { k: "tool", at: "", id, name: "Agent", input: { description: "Check", prompt: "Check the tests." }, side: "" });
  fold(m, { k: "ask", at: "2026-11-24T10:01:00.000Z", text: "Check the tests.", side: "late" });
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "Check the tests.", side: "early" });
  assert.deepEqual(m.subs.map((s) => sidesOf(m, s).map((x) => x.id)), [["early"], ["late"]]);
});

test("a call of the same words as one whose file its note already names takes the other file, not none", () => {
  const m = empty("claude", "x");
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "check both", side: "" });
  for (const id of ["c1", "c2"]) fold(m, { k: "tool", at: "", id, name: "Agent", input: { description: "Check", prompt: "Check the tests." }, side: "" });
  fold(m, { k: "ask", at: "2026-11-24T10:00:01.000Z", text: "Check the tests.", side: "a" });
  fold(m, { k: "ask", at: "2026-11-24T10:00:02.000Z", text: "Check the tests.", side: "b" });
  m.sides.get("b")!.call = "c1"; // b's note came first and names c1; a's has not been read yet
  assert.deepEqual(m.subs.map((s) => sidesOf(m, s).map((x) => x.id)), [["b"], ["a"]]);
});

test("Cursor: two same-prompt subagent files of one minute are read in the order they were made, not by their names", async () => {
  const dir = scratch(), home = path.join(dir, "c1"), sub = path.join(home, "subagents");
  mkdirSync(sub, { recursive: true });
  copyFileSync(path.join(FIX, "cursor.jsonl"), path.join(home, "c1.jsonl"));
  const line = `${JSON.stringify({ role: "user", message: { content: [{ type: "text", text: "<timestamp>Tuesday, Nov 24, 2026, 12:42 PM (UTC-5)</timestamp>\n<user_query>\nCheck.\n</user_query>" }] } })}\n`;
  writeFileSync(path.join(sub, "ffe-first.jsonl"), line);
  const t = Date.now(); while (Date.now() - t < 20) { /* a later birth time */ }
  writeFileSync(path.join(sub, "0aa-second.jsonl"), line);
  const [a, b] = ["ffe-first", "0aa-second"].map((n) => statSync(path.join(sub, `${n}.jsonl`)).birthtimeMs);
  const f = new Follow({ agent: "cursor", file: path.join(home, "c1.jsonl"), id: "c1", cwd: "/work/app", mtime: 0, size: 1 });
  await f.read();
  if (a! && b! > a!) assert.deepEqual([...f.model.sides.keys()], ["ffe-first", "0aa-second"]); // a disk with no birth time: readdir's order
  rmSync(dir, { recursive: true });
});

test("Codex: a subagent's own rollout, beside its parent's, is its thread: its prompt, its calls, its end and its last words", async () => {
  const home = scratch(), day = path.join(home, "sessions", "2026", "11", "24"), next = path.join(home, "sessions", "2026", "11", "25");
  mkdirSync(day, { recursive: true });
  mkdirSync(next, { recursive: true });
  const parent = path.join(day, ROLLOUT), sub = path.join(next, "rollout-2026-11-25T00-00-01-01a20f92-0000-7000-8000-000000000002.jsonl"); // past midnight: the next day's
  copyFileSync(path.join(FIX, ROLLOUT), parent);
  const rec = (type: string, payload: object) => `${JSON.stringify({ timestamp: "2026-11-25T00:00:01.000Z", type, payload })}\n`;
  const meta = (id: string, of: string, at: string) => rec("session_meta", { id, cwd: "/work/app", source: { subagent: { thread_spawn: { parent_thread_id: of, depth: 1, agent_path: at } } }, thread_source: "subagent", parent_thread_id: of, agent_path: at });
  const item = (it: object) => rec("event_msg", { type: "item_completed", item: it });
  writeFileSync(sub, meta("01a20f92-0000-7000-8000-000000000002", "01a20f92-0000-7000-8000-000000000001", "/root/check the docs")
    + rec("turn_context", { model: "gpt-5.6-terra" }) + item({ type: "UserMessage", id: "u", content: [{ type: "text", text: "Read README.md" }] })
    + item({ type: "CommandExecution", id: "e1", command: ["/bin/zsh", "-lc", "cat README.md"], aggregated_output: "# app", exit_code: 0 }));
  writeFileSync(path.join(day, "rollout-2026-11-24T10-00-30-0000.jsonl"), meta("0000", "another-session", "/root/check the docs")); // another session's agent
  const f = new Follow({ agent: "codex", file: parent, id: "01a20f92-0000-7000-8000-000000000001", cwd: "/work/app", mtime: 0, size: 1 });
  await f.read();
  const m = f.model, s = m.subs[0]!;
  assert.deepEqual([...m.sides.keys()], ["check the docs"]);
  assert.deepEqual(sidesOf(m, s).map((x) => [x.prompt, x.calls.map((c) => c.input.command), x.ended, x.file]), [["Read README.md", ["cat README.md"], false, sub]]);
  assert.equal(m.model, "gpt-5.6-sol"); // the session's own model: its agent's turn_context is the agent's
  assert.ok(!subOver(m, s)); // its rollout has not ended: at work behind the request that is over
  appendFileSync(sub, item({ type: "AgentMessage", id: "m", content: [{ type: "Text", text: "README.md says nothing of slug()." }], phase: "final_answer" }) + rec("event_msg", { type: "task_complete" }));
  assert.ok(await f.read());
  assert.ok(subOver(m, s));
  const card = snapshot([m], Date.parse("2026-11-25T00:00:05.000Z")).tasks.find((t) => t.card!.kind === "subagent")!;
  assert.deepEqual([card.card!.says, card.card!.side, card.card!.sent!.returned, card.card!.sent!.file], ["done", "check the docs", "README.md says nothing of slug().", sub]);
  rmSync(home, { recursive: true });
});

test("Codex: its parent's file saying a subagent was interrupted stands, though the agent's own rollout, read after it, was cut off at work", async () => {
  const home = scratch(), day = path.join(home, "sessions", "2026", "11", "24");
  mkdirSync(day, { recursive: true });
  const parent = path.join(day, ROLLOUT), sub = path.join(day, "rollout-2026-11-24T10-00-14-01a20f92-0000-7000-8000-000000000002.jsonl");
  const rec = (at: string, type: string, payload: object) => `${JSON.stringify({ timestamp: at, type, payload })}\n`;
  const item = (at: string, it: object) => rec(at, "event_msg", { type: "item_completed", item: it });
  // the parent's file says the agent was cut off at 10:00:20, after the last line its own rollout has
  writeFileSync(parent, readFileSync(path.join(FIX, ROLLOUT), "utf8") + item("2026-11-24T10:00:20.000Z", { type: "SubAgentActivity", id: "s1", kind: "interrupted", agent_thread_id: "t", agent_path: "/root/check the docs" }));
  const of = "01a20f92-0000-7000-8000-000000000001";
  writeFileSync(sub, rec("2026-11-24T10:00:14.000Z", "session_meta", { id: "01a20f92-0000-7000-8000-000000000002", cwd: "/work/app", source: { subagent: { thread_spawn: { parent_thread_id: of, depth: 1, agent_path: "/root/check the docs" } } } })
    + item("2026-11-24T10:00:14.000Z", { type: "UserMessage", id: "u", content: [{ type: "text", text: "Read README.md" }] })
    + item("2026-11-24T10:00:15.000Z", { type: "AgentMessage", id: "m", content: [{ type: "Text", text: "reading" }] })
    + item("2026-11-24T10:00:16.000Z", { type: "CommandExecution", id: "e1", command: ["/bin/zsh", "-lc", "cat README.md"], aggregated_output: "# app", exit_code: 0 }));
  const f = new Follow({ agent: "codex", file: parent, id: of, cwd: "/work/app", mtime: 0, size: 1 });
  await f.read();
  const m = f.model, now = Date.parse("2026-11-24T10:00:25.000Z");
  assert.deepEqual(sidesOf(m, m.subs[0]!).map((x) => [x.file, x.ended, x.stopped]), [[sub, true, true]]);
  assert.deepEqual([status(m, now), snapshot([m], now).tasks.filter((t) => t.card!.kind === "subagent").map((t) => t.card!.says)], ["idle", ["stopped"]]);
  // sent more later, it is at work again: a line from after the end said of it
  appendFileSync(sub, item("2026-11-24T10:00:30.000Z", { type: "AgentMessage", id: "m2", content: [{ type: "Text", text: "reading on" }] }));
  await f.read();
  assert.deepEqual(sidesOf(m, m.subs[0]!).map((x) => [x.ended, x.stopped]), [[false, false]]);
  rmSync(home, { recursive: true });
});
