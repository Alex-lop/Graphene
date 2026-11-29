// Cursor's own agent's sessions found by the folder's name under ~/.cursor/projects (src/sessions/find.ts
// findCursor), in a temporary folder shaped as the real one, and read whole into a model (test/fixtures/sessions).
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { cursorNames, findAll, findCursor, readerOf, Scan } from "../src/sessions/find.ts";
import { FIX, read, scratch } from "./sessions.ts";

test("Cursor names a folder's directory by its path, each run of characters no letter or digit one dash, none first", () => {
  assert.deepEqual(cursorNames("/Users/me/work/app"), ["Users-me-work-app"]);
  assert.deepEqual(cursorNames("/Users/me/my_app.v2"), ["Users-me-my-app-v2"]);
  assert.deepEqual(cursorNames("/Users/me/a - b"), ["Users-me-a-b"]); // folded, as the one folder on this Mac whose spellings differ is
  assert.equal(readerOf("cursor").name, "Cursor");
});

test("a folder's Cursor sessions: each <id>/<id>.jsonl under its own directory, not a subagent's, not a folder's inside it", async () => {
  const home = scratch(), folder = path.join(home, "work", "app"), cursor = path.join(home, "cursor");
  try {
    mkdirSync(folder, { recursive: true });
    const name = cursorNames(folder)[0]!, root = path.join(cursor, "projects", name, "agent-transcripts");
    const session = (dir: string, id: string) => {
      mkdirSync(path.join(dir, id), { recursive: true });
      copyFileSync(path.join(FIX, "cursor.jsonl"), path.join(dir, id, `${id}.jsonl`));
    };
    session(root, "aaaa1111");
    session(root, "bbbb2222");
    mkdirSync(path.join(root, "aaaa1111", "subagents"), { recursive: true });
    copyFileSync(path.join(FIX, "cursor.jsonl"), path.join(root, "aaaa1111", "subagents", "cccc3333.jsonl")); // a subagent's: not a session
    mkdirSync(path.join(root, "empty0000")); // no transcript of its own yet
    writeFileSync(path.join(root, "bbbb2222", "notes.md"), "x");
    session(path.join(cursor, "projects", `${name}-sub`, "agent-transcripts"), "dddd4444"); // a folder inside it, opened in Cursor: its own
    const found = await findCursor(folder, cursor);
    assert.deepEqual(found.map((f) => [f.agent, f.id, f.cwd === folder || f.cwd.endsWith(path.join("work", "app"))]).sort(), [["cursor", "aaaa1111", true], ["cursor", "bbbb2222", true]]);
    assert.ok(found.every((f) => f.size > 0 && f.mtime > 0 && f.file.endsWith(path.join(f.id, `${f.id}.jsonl`))));
    assert.deepEqual(await findCursor(path.join(home, "nowhere"), cursor), []);
    assert.deepEqual(await findCursor(folder, path.join(home, "no-cursor")), []); // Cursor not installed
    const all = await findAll(folder, { claude: path.join(home, "claude"), codex: path.join(home, "codex"), cursor });
    assert.deepEqual(all.map((f) => f.agent), ["cursor", "cursor"]);
    // a new session is a new directory: the next look finds it, not the next full listing
    const scan = new Scan(folder, { claude: path.join(home, "claude"), codex: path.join(home, "codex"), cursor });
    assert.equal((await scan.look(1_000_000)).length, 2);
    session(root, "eeee5555");
    assert.ok((await scan.look(1_002_000)).some((f) => f.id === "eeee5555"));
  } finally { rmSync(home, { recursive: true }); }
});

test("a folder opened through a link (/tmp is /private/tmp): its session's folder is the spelling Cursor named it by, so its writes are inside", async () => {
  const home = scratch(), real = path.join(home, "private", "app"), link = path.join(home, "app"), cursor = path.join(home, "cursor");
  try {
    mkdirSync(real, { recursive: true });
    symlinkSync(real, link);
    const root = path.join(cursor, "projects", cursorNames(link)[0]!, "agent-transcripts", "aaaa1111");
    mkdirSync(root, { recursive: true });
    copyFileSync(path.join(FIX, "cursor.jsonl"), path.join(root, "aaaa1111.jsonl"));
    assert.deepEqual((await findCursor(link, cursor)).map((f) => f.cwd), [link]);
  } finally { rmSync(home, { recursive: true }); }
});

test("a Cursor session reads whole into the model: two requests, the first ended, a call made twice counted twice", async () => {
  const m = await read("cursor.jsonl", "cursor");
  assert.deepEqual(m.turns.map((t) => [t.n, t.ended, t.calls.length]), [[1, true, 4], [2, false, 7]]);
  assert.deepEqual(m.turns[1]!.todos.map((t) => [t.title, t.state]), [["Count hyphenated words as one", "in_progress"], ["Remove the old notes", "pending"]]);
  assert.equal(m.subs.length, 1);
  assert.equal(m.error, ""); // the truncated last line is a write in progress, kept back
});
