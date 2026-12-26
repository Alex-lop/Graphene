// The planner: Claude Code in the open folder, nothing installed, in plan mode so it changes nothing, its answer held
// to the plan's schema. Started with an argument array (no shell), its stdin closed, with the person's own
// environment and default model. Graphene picks its session id, so the planning session is a card at the run's
// start. Cancel kills this child, by its pid, and nothing else. No VS Code here.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { planOf } from "./plan.ts";
import { PLAN_SCHEMA, PLANNER, type Plan } from "./types.ts";

/** What `claude` is run with. `--effort low`: on 2.1.332 the default effort took 127 s for a three-step plan and
 *  low took 28 s for the same shape; a plan is a cut of the work, not the work. `--` before the goal, so a goal
 *  that begins with a dash is a goal. */
export const plannerArgs = (goal: string, session: string): string[] => [
  "-p", "--permission-mode", "plan", "--output-format", "json", "--json-schema", JSON.stringify(PLAN_SCHEMA),
  "--append-system-prompt", PLANNER, "--effort", "low", "--session-id", session, "--", goal,
];

/** Where `claude` is: the editor's PATH, else where its installer puts it (an editor opened from the Dock may not
 *  have the shell's PATH). "claude" when none is found, so the error names it. */
export function whereClaude(env: NodeJS.ProcessEnv = process.env, home = os.homedir(), exists: (f: string) => boolean = existsSync): string {
  const dirs = [...(env.PATH ?? "").split(path.delimiter).filter(Boolean), path.join(home, ".local", "bin"), path.join(home, ".claude", "local")];
  return dirs.map((d) => path.join(d, "claude")).find(exists) ?? "claude";
}

/** The setting `graphene.runs.claude` (a command line: `claude`, `command claude --model haiku`, a wrapper) as the
 *  planner starts it, with no shell: its program and its own flags, the shell's `command` and any permission mode
 *  left out (a planner plans, in plan mode); and as the line a step's terminal is sent, `command` before a bare
 *  `claude` so a shell function of that name is passed over. `model`: a run's own, put last: Claude Code takes the
 *  last --model it is given (2.1.358), so it wins over the setting's. */
export function claudeSetting(line: string, model?: string): { bin: string; args: string[]; line: string } {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words[0] === "command") words.shift();
  const [bin = "claude", ...own] = words, rest = [...own, ...(model ? ["--model", model] : [])], args: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--permission-mode") i++;
    else if (!rest[i]!.startsWith("--permission-mode=")) args.push(rest[i]!);
  }
  const all = [bin, ...rest].join(" ");
  return { bin: bin === "claude" ? whereClaude() : bin, args, line: bin === "claude" ? `command ${all}` : all };
}

export interface Planning { pid: number | undefined; done: Promise<Plan | string>; cancel(): void }

/** One line from what a planner that failed printed on stderr. */
export const failed = (code: number | null, stderr: string): string => {
  const line = stderr.split("\n").map((l) => l.trim()).find(Boolean);
  return `the planner stopped${code !== null ? ` (exit ${code})` : ""}${line ? `: ${line.slice(0, 160)}` : ""}`;
};

export function startPlanner(folder: string, goal: string, session: string, bin = whereClaude(), args: string[] = []): Planning {
  const child = spawn(bin, [...args, ...plannerArgs(goal, session)], { cwd: folder, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = "", cancelled = false;
  child.stdout.on("data", (b: Buffer) => { out += b; });
  child.stderr.on("data", (b: Buffer) => { err += b; if (err.length > 64_000) err = err.slice(-64_000); });
  const done = new Promise<Plan | string>((resolve) => {
    child.on("error", (e: NodeJS.ErrnoException) => resolve(e.code === "ENOENT" ? "Claude Code is not installed here: no claude on this editor's PATH or in ~/.local/bin" : `the planner did not start: ${e.message}`));
    child.on("close", (code) => resolve(cancelled ? "cancelled" : out.trim() ? planOf(out) : failed(code, err)));
  });
  return { pid: child.pid, done, cancel: () => { cancelled = true; if (child.pid && child.exitCode === null) { try { process.kill(child.pid); } catch { /* it ended */ } } } };
}
