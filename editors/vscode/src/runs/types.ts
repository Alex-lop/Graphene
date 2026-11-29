// A run: a goal, its plan of steps, and the sessions Graphene started for them (dev/VISION.md). These are the
// run's own shapes: the plan as Claude Code returns it, and the run as the extension keeps it in its own storage
// (never in the person's repository). The plan is structure, never a fence: nothing here refuses or holds.
// Pure: no VS Code, no file system.

/** A question the planner could not settle from the folder, with the answer it will go by if nobody says
 *  otherwise (`CSV or Excel · default CSV`). `answer`: what the person chose; null: the default stands. */
export interface PlanQuestion { text: string; options: string[]; default: string; answer?: string | null }

/** One step of a plan, as the planner writes it. `id`: short and unique in the plan (`s1`). `title`: at most five
 *  words. `prompt`: what its agent is sent, whole. `files`: what it will likely touch (paths or globs, a guess).
 *  `waits_for`: the steps that must be done before it starts. `check`: a command that shows it worked, or null.
 *  `leaves`: it pushes, or opens a pull request: it waits for a click, as nothing leaves the machine without one. */
export interface PlanStep {
  id: string;
  title: string;
  prompt: string;
  files: string[];
  waits_for: string[];
  check: string | null;
  questions: PlanQuestion[];
  leaves: boolean;
}

/** A plan: two to seven steps, and the command that checks the whole goal once every step has landed. `unasked`: the
 *  goal asked the person a question and no step carries one, in one line (plan.ts `unasked`); absent when not. */
export interface Plan { steps: PlanStep[]; check: string | null; unasked?: string }

export const MIN_STEPS = 2, MAX_STEPS = 7, TITLE_WORDS = 5;

/** The schema the planner's answer is held to (`claude -p --json-schema`). Kept to what a schema can say: that a
 *  step waits only for steps that exist, and that nothing waits in a ring, is checked after (plan.ts). */
export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["steps"],
  properties: {
    steps: {
      type: "array", minItems: MIN_STEPS, maxItems: MAX_STEPS,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "title", "prompt", "files", "waits_for"],
        properties: {
          id: { type: "string", description: "Short and unique: s1, s2, …" },
          title: { type: "string", description: "At most five words, as a person would name the step." },
          prompt: { type: "string", description: "The whole prompt for the agent that does this step: what to change, where, and how it will know it worked. It sees nothing but this and the folder." },
          files: { type: "array", items: { type: "string" }, description: "The files it will likely touch: paths from the folder's root, or globs." },
          waits_for: { type: "array", items: { type: "string" }, description: "The ids of the steps that must be done before this one starts. Empty when it can start at once." },
          check: { type: ["string", "null"], description: "One shell command that shows this step worked, or null." },
          questions: {
            type: "array",
            items: {
              type: "object", additionalProperties: false, required: ["text", "options", "default"],
              properties: { text: { type: "string" }, options: { type: "array", items: { type: "string" }, minItems: 2 }, default: { type: "string" } },
            },
            description: "Only what the folder cannot answer and a person would want to choose. Each with the default you will go by.",
          },
          leaves: { type: "boolean", description: "True only for a step that pushes, opens a pull request or publishes. A step whose prompt or check says so leaves whatever this says." },
        },
      },
    },
    check: { type: ["string", "null"], description: "One shell command that checks the whole goal in the folder once the work of every step is merged, before any step that leaves runs: so the work itself, never a push, a fetch or a remote; or null." },
  },
} as const;

/** What the planner is told, before the goal. It plans and changes nothing (`--permission-mode plan`). */
export const PLANNER = [
  "You are planning a piece of work in this folder for a person who will read your plan as a graph and then press Run.",
  "Look at the folder first: what it is, how its tests run, where the change belongs. Change nothing.",
  `Cut the goal into ${MIN_STEPS} to ${MAX_STEPS} steps. A step is one agent's work: it gets its own Claude Code session, and steps that wait for nothing run at the same time, each in its own git worktree.`,
  "So make steps that can run at once touch different files, and say what waits for what: a step waits for another only when it needs that step's work to exist.",
  "A step that needs the work of two others waits for both. Do not chain steps that could run side by side.",
  `Title each step in at most ${TITLE_WORDS} words. Write its prompt in full, for an agent that sees only that prompt and the folder: what to change, in which files, and how to check it. Do not tell it to commit, or to run git init: Graphene says that itself, where the folder is a git repository.`,
  "Name files by their paths from the folder's root, never by an absolute path: each step works in a copy of the folder of its own, elsewhere.",
  "Give a step a check command where one exists (the test that covers it), run from the folder's root with no absolute path. Give the plan the one command that checks the whole goal: it runs in the folder once every step's work is merged and before any step that leaves, so it checks the work, never a push or a remote.",
  "A step sees only the folder's last commit and the work of the steps it waits for, never that of a step running beside it: so its check must pass on that alone (its own test file, not a whole suite another step makes pass), and the whole suite is the plan's check. Changes in the folder that are not committed are not in its copy either: write no prompt that counts on them.",
  "A step's copy holds only what git tracks: no node_modules, no .venv, nothing the folder ignores. So a step's check that needs installed dependencies says how they come, in the same command (`npm ci && npm test`, `uv run pytest`, `python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt && .venv/bin/python -m pytest`), never the machine's own python. The plan's check runs in the folder itself, where they are installed: it uses them there (`npm test`, `uv run pytest`, `.venv/bin/python -m pytest`), never the machine's own python either.",
  "Ask a question only where the folder cannot answer and the choice changes the work, with two or more options and the default you will go by. Most plans have none or one.",
  "When the goal asks you to ask the person something, that is a question of the plan, on the step it changes, with the default the goal names: never settle it in the step's prompt, which is sent the answer.",
  "Never plan a push or a pull request unless the goal asks for one; if it does, make it its own last step and mark it leaves.",
  "Answer with the plan only.",
].join("\n");

/** What a step is doing, in a run's words. `drafted`: planned, the run not started. `waiting`: the run is going
 *  and a step it waits for is not done. `asks`: ready, and it leaves the machine: it waits for the person's click.
 *  `working`: its session runs. `needs you`: its session waits on the person (a permission prompt, a question).
 *  `done`: its session ended its turn and its check, if it has one, passed. `failed`: its check failed, or its
 *  session could not start. `stopped`: the person stopped it, or its terminal closed before its turn ended. */
export type StepState = "drafted" | "waiting" | "asks" | "working" | "needs you" | "done" | "failed" | "stopped";

/** One try at a step: the session Graphene started for it. A retry is a new one, with the old one's last words
 *  in its prompt. */
export interface Attempt { session: string; at: string }

/** A step of a run: the plan's step, and what happened to it. `session`: the id Graphene picked for the session
 *  going now, so its file is known before its first line ("" before it starts). `worktree` and `branch`: where
 *  it works when it has a worktree of its own ("" when it runs in the folder itself). `checked` and `checkLine`:
 *  its own check's last result and the line that shows it. `merged`: its work is back on the run's branch;
 *  `conflict`: a merge that did not go, in one line. `why`: one line for a step that failed or stopped. */
export interface Step extends PlanStep {
  state: StepState;
  session: string;
  attempts: Attempt[];
  worktree: string;
  branch: string;
  started: string;
  ended: string;
  checked: "" | "running" | "passed" | "failed";
  checkLine: string;
  merged: boolean;
  conflict: string;
  why: string;
  /** Its session has written a line (a hook ran): false for one that never began, which has nothing to resume. */
  began?: boolean;
  /** A merged step's worktree that git would not remove, in one line with its path; absent when it went. */
  left?: string;
}

/** A run, as it is kept. `folder`: the folder it was started in. `stage`: Plan until Run is pressed, Run until
 *  every step is over, then Review. `planner`: the planning session (its id is picked too, so it is a card at the
 *  run's start), when it began and ended, and in one line why a plan did not come or did not parse. `base`: the
 *  branch the run started from ("" for a folder that is not a git repository: its steps run one at a time).
 *  `check`: the whole goal's command; `checked`, `checkLine`: its result after the merges. `note`: one line the run
 *  says on its own (uncommitted changes in the folder are not in its worktrees); absent when there is none. */
export interface Run {
  schema: 1;
  id: string;
  goal: string;
  folder: string;
  created: string;
  stage: "plan" | "run" | "review";
  planner: { session: string; started: string; ended: string; error: string };
  stopAfterPlan: boolean;
  steps: Step[];
  check: string | null;
  checked: "" | "running" | "passed" | "failed";
  checkLine: string;
  base: string;
  started: string;
  ended: string;
  note?: string;
  /** Claude Code had not been told to trust the folder when Run was pressed (launch.ts `trusted`): each step's
   *  terminal asks first, before any hook can say so. Absent: it had, or it could not be read. */
  untrusted?: boolean;
}

/** A plan's step as a run's step, before anything ran. */
export const drafted = (p: PlanStep): Step => ({
  ...p, state: "drafted", session: "", attempts: [], worktree: "", branch: "", started: "", ended: "", checked: "", checkLine: "", merged: false, conflict: "", why: "",
});

/** Where runs are kept: the extension's own storage for the workspace, a file a run. Read whole, written whole. */
export interface Store {
  list(): Promise<Run[]>;
  load(id: string): Promise<Run | null>;
  save(run: Run): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The steps that can start now: the run is going, every step each waits for is done, and it has not started. */
export function ready(run: Run): Step[] {
  if (run.stage !== "run") return [];
  const done = new Set(run.steps.filter((s) => s.state === "done").map((s) => s.id));
  return run.steps.filter((s) => (s.state === "waiting" || s.state === "drafted") && s.waits_for.every((id) => done.has(id)));
}
