// An agent's conversation made a session of its own, for `claude --resume` (src/sessions/fork.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { forkLines } from "../src/sessions/fork.ts";

const text = readFileSync(new URL("./fixtures/sessions/agent-talk.jsonl", import.meta.url), "utf8");
const NEW = "77777777-6666-4555-8444-333333333333";

test("an agent's lines become a main conversation: its id gone, the new session's id, its chain and its folder kept", () => {
  const was = text.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  const out = forkLines(text.split("\n"), NEW).map((l) => JSON.parse(l) as Record<string, unknown>);
  const talk = was.filter((o) => typeof o.uuid === "string");
  assert.equal(out.length, talk.length); // the request log and the data-flow records stay behind
  assert.deepEqual(out.map((o) => [o.uuid, o.parentUuid]), talk.map((o) => [o.uuid, o.parentUuid]));
  for (const o of out) {
    assert.equal(o.sessionId, NEW);
    assert.equal(o.isSidechain, false);
    assert.equal("agentId" in o, false);
    assert.equal("attributionAgent" in o, false);
    assert.equal(o.cwd, "/work/app");
  }
  assert.equal((out[0]!.message as { content: string }).content.split("\n")[0], "Count the words in notes.txt."); // its prompt, the conversation's first ask
  assert.deepEqual(out.at(-1)!.message, talk.at(-1)!.message); // what it said, word for word
});

test("an agent still writing forks as far as its last whole line, and nothing that is not a line of the conversation goes in", () => {
  const lines = text.split("\n").filter(Boolean), half = lines.at(-1)!.slice(0, 50);
  assert.equal(forkLines([...lines.slice(0, -1), half], NEW).length, forkLines(lines, NEW).length - 1);
  assert.deepEqual(forkLines(["", "not json", "[1,2]", "null", '{"type":"api-request","id":"r"}', '{"uuid":7}'], NEW), []);
});
