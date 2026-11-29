// A step's command lines and where its session's file will be (src/runs/launch.ts).
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { resumeLine, sessionFile, startLine } from "../src/runs/launch.ts";

test("a step's terminal is sent its id, its title, its hooks and its prompt from a file, each quoted for the shell", () => {
  assert.equal(startLine({ session: "u1", title: "Fix Bob's bug", settings: "/s/r1.settings.json", promptFile: "/s/u1.prompt.md" }),
    `command claude --session-id u1 -n 'Fix Bob'\\''s bug' --settings '/s/r1.settings.json' "$(cat '/s/u1.prompt.md')"`);
  assert.equal(resumeLine({ session: "u1", settings: "/s/r1.settings.json" }), "command claude --resume u1 --settings '/s/r1.settings.json'");
});

test("a session's file is known before its first line: its folder's real path, encoded, then its id", async () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "gr-file-")));
  assert.equal(await sessionFile(folder, "abc", "/home/u"), join("/home/u/.claude/projects", folder.replace(/[^A-Za-z0-9]/g, "-"), "abc.jsonl"));
});
