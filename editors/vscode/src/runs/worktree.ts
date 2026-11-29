// Where a step works. In a git repository, a worktree of its own inside the folder, under Graphene's own .graphene/
// (<top>/.graphene/steps/<run>/<step>, on branch graphene/<run>/<step>), which ignores itself with a .gitignore of its
// own as the engine's store does: `git status` stays empty, so the person's changes stay theirs, and as the path is
// inside the folder they trust, Claude Code asks nothing about trust again. Not inside .git/: Claude Code 2.1.332
// treats every edit there as protected, so a person in acceptEdits mode was asked Yes/No on every file. Not
// `claude -w`: it puts the worktree in the repository's .claude/, which is the person's. Never a force flag.
import { execFile } from "node:child_process";
import { mkdir, rmdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Git in a folder: its output, its error's last line, and all it said on stderr. Never throws. */
export function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string; err: string; said: string }> {
  return new Promise((resolve) => {
    execFile("git", args, { cwd, maxBuffer: 16 << 20, timeout: 60_000 }, (e, out, err) =>
      resolve({ ok: !e, out: String(out), err: String(err).trim().split("\n").filter(Boolean).at(-1) ?? (e ? String(e.message) : ""), said: String(err) }));
  });
}

/** The branch a folder is on ("" when it is not a git repository; the commit when its HEAD is detached). */
export async function baseOf(folder: string): Promise<string> {
  const b = await git(folder, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!b.ok) return "";
  const name = b.out.trim();
  return name === "HEAD" ? (await git(folder, ["rev-parse", "HEAD"])).out.trim() : name;
}

/** One line when the folder has changes not committed: a worktree starts from the last commit, so they are not in
 *  it. "" when it is clean. */
export async function uncommitted(folder: string): Promise<string> {
  const s = await git(folder, ["status", "--porcelain"]);
  const n = s.ok ? s.out.split("\n").filter(Boolean).length : 0;
  return n ? `${n} uncommitted change${n === 1 ? "" : "s"} in the folder ${n === 1 ? "is" : "are"} not in the steps' worktrees` : "";
}

/** A run's or a step's id as one safe part of a path and a branch name: the planner writes step ids. */
const part = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, "-").replace(/^-+/, "") || "step";

export const branchOf = (run: string, step: string): string => `graphene/${part(run)}/${part(step)}`;

/** A step's worktree, made if it is not there yet (a retry works in the one it had): its branch starts from the
 *  run's base and takes in the branches of the steps it waits for, so it sees their work. A merge that does not
 *  go is undone and said in one line, as the step's failure. `from`: the commit its own work starts from. */
export async function worktreeFor(folder: string, run: string, step: string, base: string, waits: string[]):
  Promise<{ path: string; branch: string; error: string; from: string }> {
  const top = await git(folder, ["rev-parse", "--show-toplevel"]);
  const branch = branchOf(run, step);
  if (!top.ok) return { path: "", branch, error: top.err, from: "" };
  const own = join(top.out.trim(), ".graphene");
  const path = join(own, "steps", part(run), part(step));
  if (!(await stat(path).catch(() => null))) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(join(own, ".gitignore"), "*\n", { flag: "wx" }).catch(() => undefined); // one there already stays
    const exists = (await git(folder, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).ok;
    const add = await git(folder, exists ? ["worktree", "add", path, branch] : ["worktree", "add", "-b", branch, path, base]);
    if (!add.ok) return { path: "", branch, error: `no worktree: ${add.err}`, from: "" };
  }
  for (const w of waits) {
    const m = await git(path, ["merge", "--no-edit", w]);
    if (m.ok) continue;
    const files = (await git(path, ["diff", "--name-only", "--diff-filter=U"])).out.split("\n").filter(Boolean);
    await git(path, ["merge", "--abort"]);
    return { path, branch, error: files.length ? `conflict taking in ${w}: ${files.join(", ")}` : `could not take in ${w}: ${m.err}`, from: "" };
  }
  return { path, branch, error: "", from: (await git(path, ["rev-parse", "HEAD"])).out.trim() };
}

/** Takes a merged step's worktree away, its run's folder once it is empty, and its branch if git agrees it is merged
 *  (`-d`, never `-D`). A worktree with changes nobody committed stays. */
export async function removeWorktree(folder: string, path: string, branch: string): Promise<string> {
  if (!path) return "";
  // never forced: files nobody committed (a check's __pycache__/) keep it, and it says where, in one line
  if (!(await git(folder, ["worktree", "remove", path])).ok) return `its worktree stays at ${path}, with files nobody committed: git worktree remove ${path} once they can go`;
  await rmdir(dirname(path)).catch(() => undefined);
  if (branch) await git(folder, ["branch", "-d", branch]);
  return "";
}
