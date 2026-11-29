// Claude Code's transcript, Codex's rollout and Cursor's agent transcript, a line at a time, read into one vocabulary of events
// (src/sessions/claude.ts, codex.ts, cursor.ts), on hand-made files (test/fixtures/sessions).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { claudeLine } from "../src/sessions/claude.ts";
import { codexLine } from "../src/sessions/codex.ts";
import { cursorLine, stamped } from "../src/sessions/cursor.ts";
import type { Ev } from "../src/sessions/events.ts";

const lines = (name: string) => readFileSync(new URL(`./fixtures/sessions/${name}`, import.meta.url), "utf8").split("\n");
const kinds = (evs: Ev[]) => evs.map((e) => (e.k === "tool" ? `tool ${e.name}` : e.k === "ask" ? `ask ${e.text.split("\n")[0]}` : e.k));

test("a line that is not understood says nothing: another type, not JSON, cut short, not an object", () => {
  for (const line of ['{"type":"a-type-from-the-future","payload":[1]}', "not JSON {", '{"type":"user","message":{"content":[{"type":"tool_res', "[1,2]", "null", '"user"', "{}"]) {
    assert.deepEqual(claudeLine(line), [], line);
    assert.deepEqual(codexLine(line), [], line);
    assert.deepEqual(cursorLine(line), [], line);
  }
});

test("Claude Code: a request is the person's own words; a tool call and its result; an end, and an interruption", () => {
  const evs = lines("requests.jsonl").flatMap(claudeLine).filter((e) => e.k !== "meta");
  assert.deepEqual(kinds(evs), [
    "ask Fix the word counter: two spaces in a row count as a word.",
    "tool Read", "result", "say", "tool Edit", "result", "tool Write", "result", "tool Bash", "result", "say", "end", "end",
    "ask /review the counter", // a slash command as typed; its caveat, its echo and a task's notice are no requests
    "tool Bash", "result", "stop",
    "ask Now make it count hyphenated words as one.", "tool Bash", // its result is the truncated last line: not read
  ]);
  const failed = evs.find((e) => e.k === "result" && e.error);
  assert.deepEqual(failed && failed.k === "result" && [failed.exit, failed.out.split("\n")[1]], [128, "fatal: not a git repository"]); // a failed command says its code
  const passed = evs.find((e) => e.k === "result" && e.out.includes("Ran 2 tests"));
  assert.equal(passed && passed.k === "result" && passed.exit, 0);
  assert.deepEqual(claudeLine(lines("requests.jsonl")[2]!)[0], { k: "meta", id: "11111111-2222-4333-8444-555555555555", cwd: "/work/app", branch: "main" });
  assert.deepEqual(claudeLine('{"type":"ai-title","aiTitle":"Fix the word counter"}'), [{ k: "meta", title: "Fix the word counter" }]);
  // a subagent's lines carry its id
  const side = lines("subagents/subagents/agent-aaa111.jsonl").flatMap(claudeLine).filter((e) => e.k !== "meta" && e.k !== "result");
  assert.ok(side.length === 4 && side.every((e) => "side" in e && e.side === "aaa111"));
});

test("Claude Code: a command that runs on the spot is housekeeping and asks nothing; one that prompts the model is asked as typed", () => {
  const user = (content: string, more = "") => `{"type":"user","timestamp":"2026-11-24T10:00:00.000Z","message":{"role":"user","content":${JSON.stringify(content)}}${more}}`;
  const asks = (line: string) => claudeLine(line).filter((e) => e.k === "ask").map((e) => e.k === "ask" && e.text);
  // as Claude Code 2.1.332 writes them: the local command's echo starts with its name, its output is a line of its own
  for (const name of ["/clear", "/model", "/effort", "/agents"]) {
    assert.deepEqual(asks(user(`<command-name>${name}</command-name>\n<command-message>${name.slice(1)}</command-message>\n<command-args></command-args>`)), [], name);
  }
  assert.deepEqual(asks(user("<local-command-stdout>Set model to haiku</local-command-stdout>")), []);
  assert.deepEqual(asks(user("<local-command-caveat>Caveat: local commands below</local-command-caveat>", ',"isMeta":true')), []);
  // one that sends the model a prompt starts with its message, and its expanded text comes as a meta line
  assert.deepEqual(asks(user("<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>12</command-args>")), ["/review 12"]);
  assert.deepEqual(asks(user("<command-message>tools:lint</command-message>\n<command-name>/tools:lint</command-name>")), ["/tools:lint"]);
  assert.deepEqual(asks(user("Review pull request 12 and say what is wrong.", ',"isMeta":true')), []);
  // `/goal` echoes its name first too, then prompts the model: a card, titled as typed, and its meta prompt is none
  const goal = [user("<command-name>/goal</command-name>\n<command-message>goal</command-message>\n<command-args>make the counter count words</command-args>"),
                user("<local-command-stdout>Goal set</local-command-stdout>"), user("Work toward this goal: make the counter count words.", ',"isMeta":true'),
                '{"type":"assistant","timestamp":"2026-11-24T10:00:01.000Z","message":{"role":"assistant","content":[{"type":"text","text":"On it."}],"stop_reason":"end_turn"}}'];
  assert.deepEqual(goal.flatMap(claudeLine).filter((e) => e.k === "ask" || e.k === "say").map((e) => e.k === "ask" ? e.text : e.k), ["/goal make the counter count words", "say"]);
  // a line with no message tag to order by: the short list of Claude Code's own decides
  assert.deepEqual([asks(user("<command-name>/compact</command-name>")), asks(user("<command-name>/init</command-name>"))], [[], ["/init"]]);
});

test("Codex: the records of what ran, in Claude Code's names: a command by its exit code, a patch a write a file", () => {
  const evs = lines("rollout-2026-11-24T10-00-00-01a20f92-0000-7000-8000-000000000001.jsonl").flatMap(codexLine);
  assert.deepEqual(evs[0], { k: "meta", id: "01a20f92-0000-7000-8000-000000000001", cwd: "/work/app", branch: "main", head: "25af821668c07e663e06a4bba858439a3cb4fe7e" });
  assert.deepEqual(kinds(evs.slice(1)), [
    "meta", // the turn's turn_context: its model
    "ask slug() keeps punctuation. Strip it, add a test, and run the tests.", // the environment Codex writes into the person's turn is no request
    "say", "tool Bash", "result", "tool Edit", "result", "tool Write", "result", "tool Bash", "result",
    "tool Agent", "result", // a subagent is launched and left running: the call itself is answered at once
    "tool Bash", "result", "say", "end",
  ]);
  const results = evs.filter((e) => e.k === "result");
  assert.deepEqual(results.map((e) => e.k === "result" && [e.exit, e.error]), [[0, false], [null, false], [null, false], [1, true], [null, false], [0, false]]);
  const tools = evs.filter((e) => e.k === "tool");
  assert.deepEqual(tools.map((e) => e.k === "tool" && (e.input.command ?? e.input.file_path ?? e.input.description)),
                   ["cat slug.py", "/work/app/slug.py", "/work/app/test_punctuation.py", "python3 -m unittest", "check the docs", "python3 -m unittest"]);
  assert.deepEqual(codexLine('{"type":"event_msg","payload":{"type":"turn_aborted"},"timestamp":"t"}'), [{ k: "stop", at: "t", side: "" }]);
  // its model is said at each turn's start, not on its replies
  assert.deepEqual(codexLine('{"type":"turn_context","payload":{"turn_id":"t1","model":"gpt-5.6-sol","effort":"medium"},"timestamp":"t"}'), [{ k: "meta", model: "gpt-5.6-sol" }]);
});

test("a call keeps what a card reads of it, never a file's text or megabytes of output", () => {
  const big = "x".repeat(50_000);
  const line = (o: object) => JSON.stringify({ type: "assistant", timestamp: "t", sessionId: "s", message: { stop_reason: "tool_use", content: [o] } });
  const [, write] = claudeLine(line({ type: "tool_use", id: "w", name: "Write", input: { file_path: "/w/a.py", content: big } }));
  assert.deepEqual(write && write.k === "tool" && [write.input.file_path, String(write.input.content).length], ["/w/a.py", 2000]);
  const [, agent] = claudeLine(line({ type: "tool_use", id: "a", name: "Agent", input: { description: "d", prompt: big } }));
  assert.equal(agent && agent.k === "tool" && String(agent.input.prompt).length, 50_000); // a prompt stays whole: its subagent is matched by it
  const result = JSON.stringify({ type: "user", timestamp: "t", sessionId: "s", message: { content: [{ type: "tool_result", tool_use_id: "w", content: "ok" }] },
                                  toolUseResult: { stdout: `Exit code 1\n${big}\nFAILED (failures=1)`, originalFile: big, agentId: "abc", filePath: "/w/a.py" } });
  const r = claudeLine(result).find((e) => e.k === "result");
  assert.ok(r && r.k === "result" && r.out.length < 8000 && r.out.startsWith("Exit code 1") && r.out.endsWith("FAILED (failures=1)")); // its start and its end
  assert.deepEqual(r && r.k === "result" && r.more, { agentId: "abc", filePath: "/w/a.py" });
});

test("an older Claude Code's subagent lines, in the session's own file with no id, are a thread apart", () => {
  const side = JSON.stringify({ type: "user", isSidechain: true, timestamp: "t", sessionId: "s", message: { content: "Read parser.py" } });
  assert.deepEqual(claudeLine(side).filter((e) => e.k === "ask"), [{ k: "ask", at: "t", text: "Read parser.py", side: "sidechain" }]); // never a request of the person's
});

test("Claude Code: a reply's thinking and its words are two lines with one reason to stop, and the turn ends once, with the words", () => {
  const reply = (block: Record<string, unknown>, stop = "end_turn") =>
    JSON.stringify({ type: "assistant", sessionId: "s", timestamp: "2026-11-24T10:00:00.000Z", message: { id: "m1", stop_reason: stop, content: [block] } });
  const kinds = (line: string) => claudeLine(line).map((e) => e.k).filter((k) => k !== "meta");
  assert.deepEqual(kinds(reply({ type: "thinking", thinking: "" })), []); // or its terminal view says the turn ended before its last words
  assert.deepEqual(kinds(reply({ type: "text", text: "Fixed." })), ["say", "end"]);
  assert.deepEqual(kinds(reply({ type: "tool_use", id: "t1", name: "Read", input: {} }, "tool_use")), ["tool"]);
});

test("Claude Code: a reply's tokens, said on each of its lines, are counted once; a 1-hour cache write is told apart", () => {
  const usage = { input_tokens: 3, cache_creation_input_tokens: 100, cache_read_input_tokens: 2000, output_tokens: 50, cache_creation: { ephemeral_1h_input_tokens: 100, ephemeral_5m_input_tokens: 0 }, speed: "standard" };
  const line = (content: unknown[]) => JSON.stringify({ type: "assistant", timestamp: "2026-11-24T10:00:00.000Z", message: { id: "msg_1", model: "claude-opus-5-5", stop_reason: "tool_use", usage, content } });
  const evs = [line([{ type: "thinking", thinking: "" }]), line([{ type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } }])].flatMap(claudeLine);
  const uses = evs.filter((e) => e.k === "use");
  assert.equal(uses.length, 2); // a line each: the model counts the reply once (session-model.test.ts)
  assert.deepEqual(uses[0], { k: "use", at: "2026-11-24T10:00:00.000Z", side: "", msg: "msg_1", model: "claude-opus-5-5", hour: 100, fast: false,
                              usage: { input: 3, cacheWrite: 100, cacheRead: 2000, output: 50 } });
  assert.deepEqual(claudeLine(JSON.stringify({ type: "assistant", message: { id: "m", content: [] } })).filter((e) => e.k === "use"), []); // no usage: nothing counted
  const stand = claudeLine(JSON.stringify({ type: "assistant", message: { id: "m", model: "<synthetic>", usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: "text", text: "API Error" }] } }));
  assert.deepEqual(stand.map((e) => (e.k === "say" || e.k === "use") && e.model), ["", ""]); // Claude Code's stand-in reply names no model
});

test("Claude Code: an agent's prompt and what it hands back are kept whole, as written", () => {
  const prompt = "  Review parser.py.\n\n<context>\nthe whole brief\n</context>\n";
  const first = claudeLine(JSON.stringify({ type: "user", isSidechain: true, agentId: "a1", timestamp: "2026-11-24T10:00:00.000Z", message: { role: "user", content: prompt } }));
  assert.deepEqual(first.filter((e) => e.k === "ask").map((e) => e.k === "ask" && e.text), [prompt]); // not trimmed: the exact text it was sent
  const content = "x".repeat(5000);
  const back = claudeLine(JSON.stringify({ type: "assistant", isSidechain: true, agentId: "a1", message: { id: "m", content: [
    { type: "tool_use", id: "h", name: "SubagentHandback", input: { message: content } },
    { type: "tool_use", id: "s", name: "StructuredOutput", input: { content } }] } }));
  assert.deepEqual(back.map((e) => e.k === "tool" && [e.name, String(e.input.message ?? e.input.content).length]), [["SubagentHandback", 5000], ["StructuredOutput", 5000]]); // never slimmed
});

test("Codex: a model call's tokens, its cached input apart, counted once by the running total", () => {
  const line = (total: number) => JSON.stringify({ type: "event_msg", timestamp: "2026-11-24T10:00:00.000Z", payload: { type: "token_count", info: {
    total_token_usage: { input_tokens: 900, cached_input_tokens: 600, output_tokens: 90, total_tokens: total },
    last_token_usage: { input_tokens: 300, cached_input_tokens: 200, output_tokens: 30, reasoning_output_tokens: 10, total_tokens: 330 } } } });
  const evs = [line(990), line(990)].flatMap(codexLine);
  assert.deepEqual(evs.map((e) => e.k === "use" && [e.msg, e.usage]), [["total 990", { input: 100, cacheWrite: 0, cacheRead: 200, output: 30 }], ["total 990", { input: 100, cacheWrite: 0, cacheRead: 200, output: 30 }]]); // the same total twice: one call, counted once
  assert.deepEqual(codexLine(JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: null } })), []); // its first, before any call
});

test("Cursor: a request is the words inside its query, at the minute it was stamped; each call is made and its outcome not seen", () => {
  const evs = lines("cursor.jsonl").flatMap(cursorLine);
  assert.deepEqual(kinds(evs), [
    "ask Fix the word counter: two spaces in a row count as a word.",
    "say", "tool Read", "result", "tool Edit", "result", "tool Write", "result", "tool Bash", "result", "say", "end", // a kind it does not know: nothing
    "ask Now make it count hyphenated words as one, and tidy the old notes away.",
    "tool TodoWrite", "result", "tool Edit", "result", "tool Write", "result", "tool Edit", "result", "tool Agent", "result", "tool UpdateTodos", "result",
    "tool Bash", "result", // the truncated last line: not read
  ]);
  const ask = evs.find((e) => e.k === "ask");
  assert.equal(ask?.k === "ask" && ask.at, "2026-11-24T14:05:00.000Z"); // 9:05 AM at UTC-5
  // no result is in the file: a command is done with no exit code and no output, so no check can pass
  assert.ok(evs.every((e) => e.k !== "result" || (e.exit === null && !e.error && !e.out)));
  assert.ok(evs.every((e) => e.k === "ask" || !("at" in e) || e.at === "")); // only a request has a time
  // what each write changed, by Claude Code's names: a patch's files each, a deleted file as deleted
  const files = evs.flatMap((e) => (e.k === "tool" && (e.name === "Edit" || e.name === "Write") ? [`${e.name} ${String(e.input.file_path)}`] : []));
  assert.deepEqual(files, ["Edit /work/app/count.py", "Write /work/app/test_count.py", "Edit /work/app/count.py", "Write /work/app/NOTES.md", "Edit /work/app/old_notes.txt"]);
  const more = evs.flatMap((e) => (e.k === "result" && e.more.type ? [String(e.more.type)] : []));
  assert.deepEqual(more, ["create", "delete"]);
  const ids = evs.flatMap((e) => (e.k === "tool" ? [e.id] : []));
  assert.equal(new Set(ids).size, ids.length); // a call has no id of its own: two of the same words are two
});

test("Cursor: a stamp in another shape, or none, is no time", () => {
  assert.equal(stamped("<timestamp>Sunday, Nov 29, 2026, 12:15 AM (UTC+5:30)</timestamp>"), "2026-11-28T18:45:00.000Z");
  assert.equal(stamped("<timestamp>Friday, Dec 4, 2026, 11:59 PM (UTC-8)</timestamp>"), "2026-12-05T07:59:00.000Z");
  assert.equal(stamped("<timestamp>yesterday</timestamp>"), "");
  assert.deepEqual(cursorLine('{"role":"user","message":{"content":[{"type":"text","text":"<user_query>hello</user_query>"}]}}'), [{ k: "ask", at: "", text: "hello", side: "" }]);
});
