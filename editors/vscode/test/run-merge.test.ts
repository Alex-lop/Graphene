// Review with a real git in a temporary folder: a step's diff, a merge that goes, one that conflicts, and a check
// run as a child process (src/runs/merge.ts).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diffOf, mergeBranch, runCheck, withMissing } from "../src/runs/merge.ts";
import { git, worktreeFor } from "../src/runs/worktree.ts";

Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
const commit = (cwd: string, file: string, text: string) => {
  writeFileSync(join(cwd, file), text);
  execFileSync("git", ["add", "-A"], { cwd });
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-qm", `write ${file}`], { cwd });
};
function repo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "gr-merge-")));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  commit(dir, "app.py", "x = 1\n");
  return dir;
}

test("a step's diff against the base, its merge into the base, and a second step that conflicts: one line, the folder clean", async () => {
  const dir = repo();
  const a = await worktreeFor(dir, "r1", "s1", "main", []);
  const b = await worktreeFor(dir, "r1", "s2", "main", []);
  commit(a.path, "app.py", "x = 2\n");
  commit(a.path, "new.py", "y = 1\n");
  commit(b.path, "app.py", "x = 3\n");
  assert.deepEqual(await diffOf(dir, "main", a.branch), {
    files: [{ path: "app.py", status: "M" }, { path: "new.py", status: "A" }],
    stat: "2 files changed, 2 insertions(+), 1 deletion(-)",
  });
  assert.equal(await mergeBranch(dir, "main", a.branch), "");
  assert.equal(readFileSync(join(dir, "app.py"), "utf8"), "x = 2\n");
  assert.match((await git(dir, ["log", "-1", "--format=%s %p"])).out, /^Merge branch 'graphene\/r1\/s1' \w+ \w+/); // --no-ff: a merge commit
  assert.equal(await mergeBranch(dir, "main", b.branch), `conflicts in app.py: merge ${b.branch} by hand in a terminal, then Merge all`);
  assert.equal((await git(dir, ["status", "--porcelain"])).out, "");
  assert.equal(readFileSync(join(dir, "app.py"), "utf8"), "x = 2\n");
});

test("a step's files are its own work: not the base's, whether the base moved on beside it or the step merged it in", async () => {
  const dir = repo();
  const a = await worktreeFor(dir, "r1", "s1", "main", []);
  commit(a.path, "own.py", "z = 1\n");
  commit(dir, "base.py", "b = 1\n"); // the base moves on after the step began
  const own = { files: [{ path: "own.py", status: "A" }], stat: "1 file changed, 1 insertion(+)" };
  assert.deepEqual(await diffOf(dir, "main", a.branch, a.from), own);
  execFileSync("git", ["merge", "-q", "--no-edit", "main"], { cwd: a.path }); // its session takes the base in
  assert.deepEqual(await diffOf(dir, "main", a.branch, a.from), own);
  commit(a.path, "own.py", "z = 2\n");
  commit(a.path, "app.py", "x = 5\n"); // after the merge: its own again
  commit(dir, "late.py", "l = 1\n");
  execFileSync("git", ["merge", "-q", "--no-edit", "main"], { cwd: a.path }); // and the base once more
  assert.deepEqual((await diffOf(dir, "main", a.branch, a.from)).files, [{ path: "app.py", status: "M" }, { path: "own.py", status: "A" }]);
  assert.equal((await git(dir, ["status", "--porcelain"])).out, "");
  assert.equal((await git(dir, ["branch", "--list"])).out.split("\n").filter(Boolean).length, 2); // no branch of its own
});

test("a merge over the person's own changes to a file the step touched says what to do, and leaves the folder as it was", async () => {
  const dir = repo();
  const a = await worktreeFor(dir, "r1", "s1", "main", []);
  commit(a.path, "app.py", "x = 2\n");
  commit(a.path, "new.py", "y = 1\n");
  writeFileSync(join(dir, "app.py"), "x = 9\n");
  assert.equal(await mergeBranch(dir, "main", a.branch), "your changes to app.py would be overwritten: commit or stash them, then merge");
  assert.equal((await git(dir, ["status", "--porcelain"])).out, " M app.py\n");
  execFileSync("git", ["checkout", "-q", "app.py"], { cwd: dir });
  writeFileSync(join(dir, "new.py"), "mine\n");
  assert.equal(await mergeBranch(dir, "main", a.branch), "the untracked new.py would be overwritten: move or remove it, then merge");
  assert.equal((await git(dir, ["status", "--porcelain"])).out, "?? new.py\n");
});

test("a merge is only onto the branch the run started from", async () => {
  const dir = repo();
  execFileSync("git", ["switch", "-q", "-c", "other"], { cwd: dir });
  assert.equal(await mergeBranch(dir, "main", "graphene/r1/s1"), "the folder is on other, not main: switch back to merge");
});

test("a check keeps its last line, says a failure, and is killed by its pid after the limit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gr-check-"));
  assert.deepEqual(await runCheck("echo one; echo '3 passed in 0.1s'", dir), { ok: true, line: "3 passed in 0.1s", tail: ["one", "3 passed in 0.1s"], missing: false });
  assert.deepEqual((await runCheck("echo '1 failed' >&2; exit 1", dir)).line, "1 failed");
  // node --test ends on the time it took: the line that shows it is its counts (run as a person's would be, not as
  // a child of this test runner, which would take its report). Its counts wear the reporter's mark: ℹ from spec, # from
  // tap, which Node 22 picks when nothing reads its output on a terminal (CI's) and Node 23 on no longer does
  const ctx = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  writeFileSync(join(dir, "a.test.mjs"), 'import { test } from "node:test";\ntest("one", () => {});\n');
  const node = await runCheck("node --test && test -f a.test.mjs", dir);
  assert.match(node.line, /^([ℹ#]) pass 1, \1 fail 0$/);
  assert.match(node.tail.at(-1)!, /duration_ms/);
  writeFileSync(join(dir, "b.test.mjs"), 'import { test } from "node:test";\ntest("two", () => { throw new Error("no"); });\n');
  assert.match((await runCheck("node --test a.test.mjs && test -f CHANGELOG.md", dir)).line, /^it exited 1, though its tests say ([ℹ#]) pass 1, \1 fail 0$/,
               "a check that failed after its tests passed never reads as a pass");
  assert.match((await runCheck("node --test", dir)).line, /^[ℹ#] fail 1$/);
  if (ctx !== undefined) process.env.NODE_TEST_CONTEXT = ctx;
  const t0 = Date.now();
  const slow = await runCheck("sleep 30 & sleep 30", dir, 300);
  assert.deepEqual([slow.ok, slow.line], [false, "sleep 30 & sleep 30: stopped after 0 s"]);
  assert.ok(Date.now() - t0 < 5000);
});

test("a step's check that failed on what is not installed says so, as a guess: its copy has no installed dependencies", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "gr-deps-")));
  writeFileSync(join(dir, "a.test.mjs"), "import ms from 'ms';\n");
  const guess = / · a guess: its copy has no installed dependencies$/;
  for (const command of ["no-such-tool-here --run", "echo 'sh: 1: no-such-tool-here: not found' >&2; exit 127", "node a.test.mjs", "node -e \"require('ms')\"", "python3 -c 'import no_such_module_here'"]) {
    const r = await runCheck(command, dir);
    assert.deepEqual([r.ok, r.missing], [false, true], command);
    assert.match(withMissing(r), guess, command);
  }
  const failed = await runCheck("echo 'AssertionError: 1 != 2'; echo '1 failed in 0.1s'; exit 1", dir);
  assert.equal(withMissing(failed), "1 failed in 0.1s", "a test that failed is not a guess about what is installed");
  assert.equal((await runCheck("echo 'No module named x, but it passed'", dir)).missing, false, "nor is a check that passed");
  // the step's own module it never wrote is its own miss, not an install: a relative import, a package of the folder's own
  writeFileSync(join(dir, "own.test.mjs"), "import { parse } from './src/parser.js';\n");
  mkdirSync(join(dir, "mypkg"));
  writeFileSync(join(dir, "mypkg", "__init__.py"), "");
  const ctx = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  for (const command of ["node --test own.test.mjs", "node -e \"require('./src/parser.js')\"", "python3 -c 'import mypkg.newmod'"]) {
    const r = await runCheck(command, dir);
    assert.deepEqual([r.ok, r.missing], [false, false], command);
  }
  if (ctx !== undefined) process.env.NODE_TEST_CONTEXT = ctx;
  // a check that installs its dependencies itself has them: what it cannot find is not declared, not missing from the copy
  writeFileSync(join(dir, "package.json"), '{"name":"x","version":"1.0.0"}\n');
  writeFileSync(join(dir, "package-lock.json"), '{"name":"x","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"x","version":"1.0.0"}}}\n');
  const ci = await runCheck("npm ci --offline --no-audit --no-fund && node a.test.mjs", dir);
  assert.deepEqual([ci.ok, ci.missing], [false, false], ci.tail.join("\n"));
});

test("a step's files are its own whatever way its session took the base in: a fast-forward, a rebase, a pull --rebase", async () => {
  const own = { files: [{ path: "mine.txt", status: "A" }], stat: "1 file changed, 1 insertion(+)" };
  for (const how of [["merge", "-q", "main"], ["rebase", "-q", "main"], ["pull", "-q", "--rebase", ".", "main"]]) {
    const dir = repo();
    const a = await worktreeFor(dir, "r1", "s1", "main", []);
    if (how[0] !== "merge") commit(a.path, "mine.txt", "m\n"); // a rebase moves the step's own commit onto the base
    commit(dir, "base.txt", "b\n");
    execFileSync("git", how, { cwd: a.path }); // the step had no commit: a fast-forward, no merge commit
    if (how[0] === "merge") commit(a.path, "mine.txt", "m\n");
    assert.deepEqual(await diffOf(dir, "main", a.branch, a.from), own, how.join(" "));
  }
});

test("a merge of the step's own side branch is its own work, the base taken in twice is not, and the diff leaves no commit behind", async () => {
  const dir = repo();
  const a = await worktreeFor(dir, "r1", "s1", "main", []);
  execFileSync("git", ["switch", "-q", "-c", "wip"], { cwd: a.path });
  writeFileSync(join(a.path, "mine.txt"), "m\n");
  execFileSync("git", ["add", "-A"], { cwd: a.path });
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-qm", "mine"], { cwd: a.path });
  execFileSync("git", ["switch", "-q", a.branch], { cwd: a.path });
  execFileSync("git", ["-c", "commit.gpgsign=false", "merge", "-q", "--no-ff", "--no-edit", "wip"], { cwd: a.path });
  assert.deepEqual((await diffOf(dir, "main", a.branch, a.from)).files, [{ path: "mine.txt", status: "A" }]);
  commit(dir, "one.txt", "1\n");
  execFileSync("git", ["-c", "commit.gpgsign=false", "merge", "-q", "--no-edit", "main"], { cwd: a.path });
  commit(dir, "two.txt", "2\n");
  execFileSync("git", ["-c", "commit.gpgsign=false", "merge", "-q", "--no-edit", "main"], { cwd: a.path });
  const objects = (await git(dir, ["rev-list", "--all", "--count"])).out;
  assert.deepEqual((await diffOf(dir, "main", a.branch, a.from)).files, [{ path: "mine.txt", status: "A" }], "the base taken in twice is the base's");
  assert.equal((await git(dir, ["fsck", "--unreachable", "--no-reflogs"])).out.includes("commit"), false, "no commit left behind");
  assert.equal((await git(dir, ["rev-list", "--all", "--count"])).out, objects);
});
