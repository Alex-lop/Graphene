// Where a step works. In a git repository, a worktree of its own inside the repository's git folder
// (<git dir>/graphene/<run>/<step>, on branch graphene/<run>/<step>): git's status never lists what is under its
// own folder, so the person's changes stay theirs, and as the path is inside the folder they trust, Claude Code
// asks no question about trust (`claude -w` was tried on 2.1.332: it puts the worktree in .claude/worktrees/,
// which `git status` then lists, so it is not used). Never a force flag.
import { execFile } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";

/** Git in a folder: its output, or its error's last line. Never throws. */
export function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile("git", args, { cwd, maxBuffer: 16 << 20, timeout: 60_000 }, (e, out, err) =>
      resolve({ ok: !e, out: String(out), err: String(err).trim().split("\n").filter(Boolean).at(-1) ?? (e ? String(e.message) : "") }));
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
  const common = await git(folder, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const branch = branchOf(run, step);
  if (!common.ok) return { path: "", branch, error: common.err, from: "" };
  const path = join(common.out.trim(), "graphene", part(run), part(step));
  if (!(await stat(path).catch(() => null))) {
    await mkdir(join(common.out.trim(), "graphene", part(run)), { recursive: true });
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

/** Takes a merged step's worktree away, and its branch if git agrees it is merged (`-d`, never `-D`). A worktree
 *  with changes nobody committed stays. */
export async function removeWorktree(folder: string, path: string, branch: string): Promise<void> {
  if (path && (await git(folder, ["worktree", "remove", path])).ok && branch) await git(folder, ["branch", "-d", branch]);
}
