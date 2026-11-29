// Review: what each step changed against the run's base, the merge that brings it back to the branch the run
// started from (in the person's folder, `--no-ff`, never a force flag; a conflict undone and said in one line), and
// a check command run as Graphene's own child process: its last lines kept, the line that shows its result picked
// from them, whether it reads like something not installed, killed by its pid after a limit.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { summary } from "../sessions/receipt.ts";
import { git } from "./worktree.ts";

/** A step's work against the base: each file with git's letter for it (A, M, D, R…), and git's summary line. */
export interface StepDiff { files: { path: string; status: string }[]; stat: string }

/** `from`: the commit the step's worktree started at (after the work it took in from the steps it waited for), so its
 *  diff is its own. `branch`: its branch, or the commit it was at when it was merged. */
export async function diffOf(folder: string, base: string, branch: string, from = ""): Promise<StepDiff> {
  const range = from ? [await takenIn(folder, base, from, branch), branch] : [`${base}...${branch}`];
  const [names, stat] = await Promise.all([git(folder, ["diff", "--name-status", ...range]), git(folder, ["diff", "--shortstat", ...range])]);
  const files = names.out.split("\n").filter(Boolean).map((l) => {
    const [status = "", ...paths] = l.split("\t");
    return { path: paths.at(-1) ?? "", status: status.slice(0, 1) };
  });
  return { files, stat: stat.out.trim() };
}

/** What a step's branch holds that is not its own work: the commit it started at, with the newest commit of the base's
 *  own line (its first parents) that the branch holds merged in, as git would merge them. However its session took the
 *  base in (a merge, a fast-forward, a rebase, a pull), those commits are the base's, which `from..branch` would count
 *  as the step's; a side branch of its own is not on the base's line, so its work stays the step's. Once the step is
 *  merged (`--no-ff`), its merge commit is on that line but not in its tip, so the tip's work stays its own too. The
 *  merge is a tree with no ref (`merge-tree`), no commit: nothing in the folder or its branches changes. */
async function takenIn(folder: string, base: string, from: string, branch: string): Promise<string> {
  const held = new Set((await git(folder, ["rev-list", branch, `^${from}`])).out.split("\n"));
  // ponytail: two lists of the history since the step began; one `merge-base` per commit if they ever grow too long
  const line = (await git(folder, ["rev-list", "--first-parent", base, `^${from}`])).out.split("\n").filter(Boolean);
  const newest = line.find((c) => held.has(c));
  if (!newest) return from;
  // exit 1 is a conflict, its tree with the markers: the step's resolution of them is its own work
  const tree = (await git(folder, ["merge-tree", "--write-tree", from, newest])).out.split("\n")[0]!.trim();
  return /^[0-9a-f]{40,64}$/.test(tree) ? tree : from; // ponytail: git before 2.38 has no --write-tree; the old range, base files and all
}

/** Merges a step's branch into the folder, which must be on the run's base. "" when it went; else one line, and a
 *  conflict is undone so the folder is as it was. */
export async function mergeBranch(folder: string, base: string, branch: string): Promise<string> {
  const on = (await git(folder, ["rev-parse", "--abbrev-ref", "HEAD"])).out.trim();
  if (on !== base) return `the folder is on ${on || "no branch"}, not ${base}: switch back to merge`;
  const m = await git(folder, ["merge", "--no-ff", "--no-edit", branch]);
  if (m.ok) return "";
  const files = (await git(folder, ["diff", "--name-only", "--diff-filter=U"])).out.split("\n").filter(Boolean);
  if (files.length) {
    await git(folder, ["merge", "--abort"]);
    return `conflicts in ${files.join(", ")}: merge ${branch} by hand in a terminal, then Merge all`;
  }
  return overwritten(m.said) || m.err || "the merge did not go";
}

/** Git's refusal to merge over the person's own changes, as what to do: "error: Your local changes to the following
 *  files would be overwritten by merge:" (or "untracked working tree files"), then the files, each on a tab. */
function overwritten(said: string): string {
  const lines = said.split("\n");
  const at = lines.findIndex((l) => l.includes("would be overwritten"));
  if (at < 0) return "";
  const files: string[] = [];
  for (const l of lines.slice(at + 1)) if (l.startsWith("\t")) files.push(l.trim()); else break;
  return lines[at]!.includes("untracked")
    ? `the untracked ${files.join(", ")} would be overwritten: move or remove ${files.length === 1 ? "it" : "them"}, then merge`
    : `your changes to ${files.join(", ")} would be overwritten: commit or stash them, then merge`;
}

/** A check that installs what it needs itself: what it then cannot find was never declared, not left out of a copy. */
const INSTALLS = /\b(?:npm (?:ci|install|i)|pnpm (?:install|i)|yarn install|bun install|uv (?:run|sync)|pip3? install|poetry (?:install|run))\b/;

/** Whether a check's output reads like what it runs is not installed: a shell's `command not found` (dash, Linux's sh, says `sh: 1: tool: not found`), node's `Cannot find
 *  module` or `package` (an ES module's), Python's `No module named`. Not a module of the folder's own, which the step
 *  forgot to write: a path (`./src/parser.js`, or the absolute one an ES module names), or a Python package whose top
 *  is in the folder or its src/. Not after the check installed its dependencies. */
function missingDeps(command: string, out: string, cwd: string): boolean {
  if (INSTALLS.test(command)) return false;
  if (/command not found|^(?:\S*\/)?(?:sh|dash): \d+: .+: not found$/m.test(out)) return true;
  const node = [...out.matchAll(/Cannot find (?:module|package) '([^']+)'/g)].filter((m) => !/^(?:[./]|file:|[A-Za-z]:)/.test(m[1]!));
  const py = [...out.matchAll(/No module named '([^'.]+)/g)].filter((m) => ![cwd, join(cwd, "src")].some((d) => existsSync(join(d, m[1]!)) || existsSync(join(d, `${m[1]}.py`))));
  return node.length + py.length > 0;
}

/** A step's check that failed on a line like those, as its failed line: said as the guess it is, for a step's copy of
 *  the folder holds only what git tracks, no node_modules or .venv. */
export const withMissing = (r: { line: string; missing: boolean }): string =>
  r.missing ? `${r.line} · a guess: its copy has no installed dependencies` : r.line;

export const CHECK_LIMIT_MS = 10 * 60_000, KEPT_LINES = 20;

/** Runs a check in a folder through the shell. `line`: the last line it printed (or that it timed out); `tail`: its
 *  last lines. Killed with its children (its process group, by pid) once the limit passes. */
export function runCheck(command: string, cwd: string, limitMs = CHECK_LIMIT_MS): Promise<{ ok: boolean; line: string; tail: string[]; missing: boolean }> {
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", command], { cwd, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", timedOut = false;
    const keep = (b: Buffer) => { out = (out + b.toString()).slice(-64_000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      timedOut = true;
      try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ }
    }, limitMs);
    const done = (code: number | null) => {
      clearTimeout(timer);
      const tail = out.split("\n").map((l) => l.trimEnd()).filter(Boolean).slice(-KEPT_LINES);
      // the line that shows it: its test runner's own summary where it has one (node --test ends on its time taken),
      // and never a pass for a check that failed (`npm test && test -f CHANGELOG.md`: its tests passed, then it failed)
      const ok = code === 0 && !timedOut, said = summary(command, out);
      const line = timedOut ? `${command}: stopped after ${Math.round(limitMs / 1000)} s`
        : ok ? said.passed || (tail.at(-1) ?? "passed")
        : said.failed || (said.passed ? `it exited ${code}, though its tests say ${said.passed}` : tail.at(-1) ?? `exit ${code}`);
      resolve({ ok, line, tail, missing: !ok && missingDeps(command, out, cwd) });
    };
    child.on("error", () => done(127));
    child.on("close", done);
  });
}
