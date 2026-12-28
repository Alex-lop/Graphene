// The hooks a session Graphene starts is given, and the file of lines they and Graphene write (src/runs/hooks.ts).
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { EVENTS, hookSettings, note, parseEvents, quote } from "../src/runs/hooks.ts";

const hookOf = (file: string) => (hookSettings(file).hooks.Stop as any)[0].hooks[0].command as string;

test("a hook appends what Claude Code gives it as one line, with the time, to a path that needs quoting", () => {
  const dir = mkdtempSync(join(tmpdir(), "gr-hooks-it's "));
  const file = join(dir, "events.jsonl");
  const stdin = JSON.stringify({ session_id: "s-1", hook_event_name: "Notification", notification_type: "permission_prompt", message: "Claude needs your permission" });
  execFileSync("sh", ["-c", hookOf(file)], { input: stdin });
  execFileSync("sh", ["-c", hookOf(file)], { input: JSON.stringify({ session_id: "s-1", hook_event_name: "Stop", last_assistant_message: "All 3 tests pass." }) });
  const evs = parseEvents(readFileSync(file, "utf8"));
  assert.deepEqual(evs.map((e: any) => [e.hook, e.session, (e as any).type, (e as any).last]), [["Notification", "s-1", "permission_prompt", ""], ["Stop", "s-1", "", "All 3 tests pass."]]);
  assert.match(evs[0]!.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
});

test("a tool's long output is cut from the line, and the line still says its event and session", () => {
  const dir = mkdtempSync(join(tmpdir(), "gr-hooks-"));
  const file = join(dir, "events.jsonl");
  const stdin = JSON.stringify({ session_id: "s-2", transcript_path: "/t.jsonl", hook_event_name: "PostToolUse", tool_name: "Read", tool_response: "é".repeat(50_000) });
  execFileSync("sh", ["-c", hookOf(file)], { input: stdin });
  const text = readFileSync(file, "utf8");
  assert.ok(text.length < 5000);
  assert.deepEqual(parseEvents(text).map((e: any) => [e.hook, e.session, e.type]), [["PostToolUse", "s-2", ""]]);
});

test("a Stop line cut short keeps as much of its last words as the cut kept, for a Retry's prompt", () => {
  const dir = mkdtempSync(join(tmpdir(), "gr-hooks-"));
  const file = join(dir, "events.jsonl");
  const words = `All "done".\n${"x".repeat(6000)}`;
  execFileSync("sh", ["-c", hookOf(file)], { input: JSON.stringify({ session_id: "s-3", hook_event_name: "Stop", last_assistant_message: words, background_tasks: [] }) });
  const [e] = parseEvents(readFileSync(file, "utf8")) as any[];
  assert.deepEqual([e.hook, e.session], ["Stop", "s-3"]);
  assert.ok(e.last.length > 3000 && words.startsWith(e.last), `kept ${e.last.length}`);
});

test("hooks that write at the same moment never write into each other's lines: every event is there", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "gr-hooks-")), "events.jsonl"), n = 60;
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((done) => {
    const p = spawn("sh", ["-c", hookOf(file)], { stdio: ["pipe", "ignore", "ignore"] });
    p.on("close", done);
    p.stdin.end(JSON.stringify({ session_id: `s-${i}`, hook_event_name: "Stop", last_assistant_message: "y".repeat(3500) }));
  })));
  const text = readFileSync(file, "utf8");
  assert.equal(text.split("\n").filter((l) => l && !l.startsWith('{"at":')).length, 0, "no line begins in the middle of another");
  assert.deepEqual(parseEvents(text).map((e: any) => `${e.session} ${e.last.length}`).sort(), Array.from({ length: n }, (_, i) => `s-${i} 3500`).sort());
});

test("a hook that cannot write still exits 0, so it never stops the session", () => {
  const r = spawnSync("sh", ["-c", hookOf("/nonexistent/dir/events.jsonl")], { input: "{}" });
  assert.deepEqual([r.status, String(r.stderr)], [0, ""]);
});

test("every event this version has that says what a session is doing gets one hook; none of the person's", () => {
  assert.deepEqual(Object.keys(hookSettings("/x").hooks), [...EVENTS]);
  assert.ok(EVENTS.includes("PermissionRequest") && !(EVENTS as readonly string[]).includes("SubagentStop"));
});

test("Graphene's own lines read back; a line cut short is passed over", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gr-hooks-"));
  const file = join(dir, "e.jsonl");
  await note(file, { kind: "start", step: "s1", session: "u1", worktree: "/w", branch: "b" }, "2026-11-28T10:00:00Z");
  await note(file, { kind: "check", session: "u1", ok: false, line: "1 failed" }, "2026-11-28T10:01:00Z");
  const evs = parseEvents(readFileSync(file, "utf8") + '{"at":"x","e":{"hook_ev');
  assert.deepEqual(evs.map((e: any) => e.kind ?? e.hook), ["start", "check"]);
  assert.equal(quote("it's"), `'it'\\''s'`);
});

test("a Stop with an agent still at work in the background says so, even when its last words are cut", () => {
  const dir = mkdtempSync(join(tmpdir(), "gr-hooks-"));
  const file = join(dir, "events.jsonl");
  const stop = (tasks: object[], words = "Waiting for the agent.") => execFileSync("sh", ["-c", hookOf(file)], { input: JSON.stringify({ session_id: "s-4", hook_event_name: "Stop", last_assistant_message: words, background_tasks: tasks }) });
  stop([{ id: "a1", type: "subagent", status: "running" }], `"status":"running" ${"x".repeat(6000)}`);
  stop([{ id: "a1", type: "subagent", status: "completed" }]);
  stop([], 'It said "status":"running" once.');
  assert.deepEqual(parseEvents(readFileSync(file, "utf8")).map((e: any) => e.busy === true), [true, false, false]);
});
