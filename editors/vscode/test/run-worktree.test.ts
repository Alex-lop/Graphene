// A step's worktree, with a real git in a temporary folder (src/runs/worktree.ts).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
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

test("a step's worktree is in the folder's own .graphene/, not in .git/, on its own branch, and the person's git status stays empty", async () => {
  const dir = repo();
  assert.equal(await baseOf(dir), "main");
  const w = await worktreeFor(dir, "r1", "s1", "main", []);
  assert.deepEqual([w.path, w.branch, w.error], [join(dir, ".graphene", "steps", "r1", "s1"), "graphene/r1/s1", ""]);
  const common = (await git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).out.trim();
  assert.ok(!w.path.startsWith(common)); // Claude Code takes every edit under .git/ for a protected one
  assert.ok(existsSync(join(w.path, "app.py")));
  commit(w.path, "a.py", "a\n");
  writeFileSync(join(w.path, "loose.py"), "\n");
  assert.equal((await git(dir, ["status", "--porcelain"])).out, "");
  assert.equal((await git(dir, ["status", "--porcelain", "--ignored"])).out, "!! .graphene/\n"); // ignored as a whole, never listed as a change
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
  assert.deepEqual([w.path, w.branch, w.error], [join(dir, ".graphene", "steps", "r1", "x-y"), "graphene/r1/x-y", ""]);
});

test("uncommitted files are named one by one and as they are spelt, so the step that touches one is named: not `src/` or caf\\303\\251", async () => {
  const dir = repo();
  commit(dir, "café.js", "a\n");
  writeFileSync(join(dir, "café.js"), "b\n");
  assert.equal(await uncommitted(dir, [{ title: "Accents", files: ["café.js"] }]),
               "café.js is changed and not committed: the steps' worktrees start from the last commit, without it; “Accents” will change café.js: commit or stash it before that step's merge");
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-qam", "b"], { cwd: dir });
  mkdirSync(join(dir, "newdir"));
  writeFileSync(join(dir, "newdir", "a.js"), "\n");
  assert.equal(await uncommitted(dir, [{ title: "New dir", files: ["newdir/a.js"] }]),
               "newdir/a.js is changed and not committed: the steps' worktrees start from the last commit, without it; “New dir” will change newdir/a.js: commit or stash it before that step's merge");
});

test("uncommitted changes are said in one line; a merged worktree and its branch go, a dirty one stays", async () => {
  const dir = repo();
  writeFileSync(join(dir, "app.py"), "x = 9\n");
  writeFileSync(join(dir, "new.py"), "\n");
  assert.equal(await uncommitted(dir), "app.py and new.py are changed and not committed: the steps' worktrees start from the last commit, without them");
  assert.equal(await uncommitted(dir, [{ title: "Docs", files: ["README.md"] }, { title: "Tune x", files: ["*.py"] }]),
               "app.py and new.py are changed and not committed: the steps' worktrees start from the last commit, without them; “Tune x” will change app.py: commit or stash it before that step's merge");
  const w = await worktreeFor(dir, "r1", "s1", "main", []);
  writeFileSync(join(w.path, "left.py"), "\n");
  assert.equal(await removeWorktree(dir, w.path, w.branch), `its worktree stays at ${w.path}, with files nobody committed: git worktree remove ${w.path} once they can go`);
  assert.ok(existsSync(w.path));
  const clean = await worktreeFor(dir, "r2", "s1", "main", []);
  assert.equal(await removeWorktree(dir, clean.path, clean.branch), "");
  assert.ok(!existsSync(join(dir, ".graphene", "steps", "r2"))); // a run's folder goes with its last worktree
  assert.equal(await baseOf(mkdtempSync(join(tmpdir(), "gr-nogit-"))), "");
});
