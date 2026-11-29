// A step's worktree, with a real git in a temporary folder (src/runs/worktree.ts).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { baseOf, git, removeWorktree, uncommitted, worktreeFor } from "../src/runs/worktree.ts";

// Git's merges in the code under test need a name, as on a machine with none set (CI).
Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
const ID = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"];
export function repo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "gr-wt-")));
  const g = (...a: string[]) => execFileSync("git", [...ID, ...a], { cwd: dir });
  g("init", "-q", "-b", "main");
  writeFileSync(join(dir, "app.py"), "x = 1\n");
  g("add", "-A"); g("commit", "-qm", "init");
  return dir;
}
export const commit = (cwd: string, file: string, text: string) => {
  writeFileSync(join(cwd, file), text);
  execFileSync("git", [...ID, "add", "-A"], { cwd });
  execFileSync("git", [...ID, "commit", "-qm", `write ${file}`], { cwd });
};

test("a step's worktree is inside the git folder, on its own branch, and the person's git status stays empty", async () => {
  const dir = repo();
  assert.equal(await baseOf(dir), "main");
  const w = await worktreeFor(dir, "r1", "s1", "main", []);
  assert.deepEqual([w.path, w.branch, w.error], [join(dir, ".git", "graphene", "r1", "s1"), "graphene/r1/s1", ""]);
  assert.ok(existsSync(join(w.path, "app.py")));
  commit(w.path, "a.py", "a\n");
  assert.equal((await git(dir, ["status", "--porcelain", "--ignored"])).out, "");
  assert.equal(await uncommitted(dir), "");
  const again = await worktreeFor(dir, "r1", "s1", "main", []);
  assert.deepEqual([again.path, again.branch, again.error], [w.path, w.branch, ""]); // a retry works where the first try did
});

test("a step that waits for two others starts with both their work; a conflict between them fails it in one line", async () => {
  const dir = repo();
  const a = await worktreeFor(dir, "r1", "s1", "main", []);
  const b = await worktreeFor(dir, "r1", "s2", "main", []);
  commit(a.path, "a.py", "a\n");
  commit(b.path, "b.py", "b\n");
  const c = await worktreeFor(dir, "r1", "s3", "main", [a.branch, b.branch]);
  assert.equal(c.error, "");
  assert.ok(existsSync(join(c.path, "a.py")) && existsSync(join(c.path, "b.py")));
  commit(a.path, "app.py", "x = 2\n");
  commit(b.path, "app.py", "x = 3\n");
  const d = await worktreeFor(dir, "r1", "s4", "main", [a.branch, b.branch]);
  assert.equal(d.error, "conflict taking in graphene/r1/s2: app.py");
  assert.equal((await git(d.path, ["status", "--porcelain"])).out, ""); // the merge was undone
});

test("a step id the planner wrote stays one part of the path and the branch", async () => {
  const dir = repo();
  const w = await worktreeFor(dir, "r1", "../../x y", "main", []);
  assert.deepEqual([w.path, w.branch, w.error], [join(dir, ".git", "graphene", "r1", "x-y"), "graphene/r1/x-y", ""]);
});

test("uncommitted changes are said in one line; a merged worktree and its branch go, a dirty one stays", async () => {
  const dir = repo();
  writeFileSync(join(dir, "app.py"), "x = 9\n");
  writeFileSync(join(dir, "new.py"), "\n");
  assert.equal(await uncommitted(dir), "2 uncommitted changes in the folder are not in the steps' worktrees");
  const w = await worktreeFor(dir, "r1", "s1", "main", []);
  writeFileSync(join(w.path, "left.py"), "\n");
  await removeWorktree(dir, w.path, w.branch);
  assert.ok(existsSync(w.path));
  assert.equal(await baseOf(mkdtempSync(join(tmpdir(), "gr-nogit-"))), "");
});
