// A run going, with a stand-in for the editor's terminals and a real git in a temporary folder (src/runs/launch.ts).
// The sessions' hooks are played by writing their lines into the run's events file, as the hook would.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { goalDue } from "../src/runs/edit.ts";
import { EXITED, EXITED_AT_TRUST, MERGED_ANYWAY, SILENT, TRUST_ASK } from "../src/runs/schedule.ts";
import { type Host, Launcher, resumeLine, sessionFile, startLine, type Terminal, trusted, UNTRUSTED } from "../src/runs/launch.ts";
import { drafted, type PlanStep, type Run, type Store } from "../src/runs/types.ts";

Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
const tmp = (name: string) => realpathSync(mkdtempSync(join(tmpdir(), `gr-${name}-`)));
const commit = (cwd: string, file: string, text: string) => {
  writeFileSync(join(cwd, file), text);
  execFileSync("git", ["add", "-A"], { cwd });
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-qm", `write ${file}`], { cwd });
};
function repo(): string {
  const dir = tmp("launch");
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  commit(dir, "app.py", "x = 1\n");
  return dir;
}

type Fake = Terminal & { cwd: string; sent: string[] };
class Stand implements Host {
  made: Fake[] = [];
  private closers: ((t: Terminal) => void)[] = [];
  terminal(o: { name: string; cwd: string; session: string }): Terminal {
    const t: Fake = { ...o, sent: [], send(x) { this.sent.push(x); }, show() {}, dispose: () => { this.made = this.made.filter((m) => m !== t); for (const c of this.closers) c(t); } };
    this.made.push(t);
    return t;
  }
  terminals() { return this.made; }
  onClose(cb: (t: Terminal) => void) { this.closers.push(cb); return { dispose() {} }; }
  exits: ((t: Terminal, command: string) => void)[] = [];
  onExit(cb: (t: Terminal, command: string) => void) { this.exits.push(cb); return { dispose() {} }; }
  exit(t: Fake) { for (const c of this.exits) c(t, t.sent.at(-1) ?? ""); }
  watch() { return { dispose() {} }; }
}
class Memory implements Store {
  runs = new Map<string, Run>();
  async list() { return [...this.runs.values()]; }
  async load(id: string) { return structuredClone(this.runs.get(id) ?? null); }
  async save(r: Run) { this.runs.set(r.id, structuredClone(r)); }
  async remove(id: string) { this.runs.delete(id); }
}

const plan = (id: string, waits_for: string[] = [], more: Partial<PlanStep> = {}): PlanStep =>
  ({ id, title: `Step ${id}`, prompt: `Do ${id}.`, files: [], waits_for, check: null, questions: [], leaves: false, ...more });
const runIn = (folder: string, steps: PlanStep[]): Run => ({
  schema: 1, id: "r1", goal: "g", folder, created: "t0", stage: "plan", planner: { session: "", started: "", ended: "", error: "" },
  stopAfterPlan: true, steps: steps.map(drafted), check: "test -f a.py && test -f b.py && echo goal ok", checked: "", checkLine: "", base: "", started: "", ended: "",
});
const states = (r: Run) => Object.fromEntries(r.steps.map((s) => [s.id, s.state]));
async function until(get: () => Promise<Run>, ok: (r: Run) => boolean): Promise<Run> {
  for (let i = 0; i < 100; i++) { const r = await get(); if (ok(r)) return r; await new Promise((res) => setTimeout(res, 30)); }
  return get();
}

/** A stand-in home whose ~/.claude.json trusts the folders given (Claude Code keeps real paths). */
const home = (...trust: string[]) => {
  const h = tmp("home");
  writeFileSync(join(h, ".claude.json"), JSON.stringify({ projects: Object.fromEntries(trust.map((p) => [p, { hasTrustDialogAccepted: true }])) }));
  return h;
};
const TMP = realpathSync(tmpdir());

function setup(folder: string, steps: PlanStep[], trust = [TMP]) {
  const host = new Stand(), store = new Memory(), dir = tmp("store");
  const at = home(...trust), l = new Launcher(host, store, dir, () => {}, undefined, at);
  const hook = (session: string, hook_event_name: string, more: object = {}) =>
    appendFileSync(l.files({ id: "r1" }).events, JSON.stringify({ at: new Date().toISOString(), e: { session_id: session, hook_event_name, ...more } }) + "\n");
  return { host, store, dir, l, hook, home: at, run: runIn(folder, steps) };
}

test("Run: a fan-out starts at once, each in its terminal and worktree; the join starts on both their work; the goal's check after the merges", async () => {
  const folder = repo();
  const { host, l, hook, run } = setup(folder, [plan("s1", [], { check: "test -f a.py" }), plan("s2", [], { check: "test -f b.py" }), plan("s3", ["s1", "s2"])]);
  let r = await l.start(run);
  assert.deepEqual([r.stage, r.base, states(r)], ["run", "main", { s1: "working", s2: "working", s3: "waiting" }]);
  const [t1, t2] = host.made as Fake[];
  assert.deepEqual([t1!.name, t1!.session, t1!.cwd], ["Step s1", r.steps[0]!.session, join(folder, ".graphene/steps/r1/s1")]);
  const settings = l.files(r).settings, promptFile = join(l.files(r).events, "..", `${t1!.session}.prompt.md`);
  assert.deepEqual(t1!.sent, [startLine({ session: t1!.session, title: "Step s1", settings, promptFile, events: l.files(r).events })]);
  assert.equal(readFileSync(promptFile, "utf8"), "Do s1.\n\nOnce your turn ends, this step is checked with this command, run where you work: test -f a.py\nIt is done when that passes.\n\nThis step works in a git worktree of the folder made for it: the current directory. Read and change files here, by paths from it, and nowhere else, even where the words above name the folder by its own path. When you are done, commit your work here with git.");
  assert.match(t1!.sent[0]!, /^command claude --session-id [0-9a-f-]{36} -n 'Step s1' --settings '.+settings\.json' -- "\$\(cat '.+\.prompt\.md'\)"; printf .+ >> '.+\.events\.jsonl'$/);
  assert.ok(JSON.parse(readFileSync(settings, "utf8")).hooks.PermissionRequest);

  commit(t1!.cwd, "a.py", "a\n");
  commit(t2!.cwd, "b.py", "b\n");
  hook(t1!.session, "PermissionRequest");
  r = await l.tick("r1");
  assert.equal(r.steps[0]!.state, "needs you");
  hook(t1!.session, "PostToolUse");
  hook(t1!.session, "Stop", { last_assistant_message: "Wrote a.py." });
  hook(t2!.session, "Stop");
  r = await until(() => l.tick("r1"), (x) => x.steps[2]!.state === "working");
  assert.deepEqual([states(r), r.steps[1]!.checked], [{ s1: "done", s2: "done", s3: "working" }, "passed"]);
  const t3 = host.made[2] as Fake;
  assert.ok(existsSync(join(t3.cwd, "a.py")) && existsSync(join(t3.cwd, "b.py"))); // the join sees both
  commit(t3.cwd, "c.py", "c\n");
  hook(t3.session, "Stop");
  r = await l.tick("r1");
  assert.equal(r.stage, "review");
  assert.deepEqual((await l.diff(r, r.steps[0]!)).files, [{ path: "a.py", status: "A" }]);
  assert.deepEqual((await l.diff(r, r.steps[2]!)).files, [{ path: "c.py", status: "A" }]); // the join's own work, not what it took in

  r = await l.mergeAll(r);
  assert.deepEqual(r.steps.map((s) => [s.merged, s.conflict]), [[true, ""], [true, ""], [true, ""]]);
  assert.ok(!existsSync(t1!.cwd)); // a merged step's worktree goes
  assert.deepEqual((await l.diff(r, r.steps[0]!)).files, [{ path: "a.py", status: "A" }]); // its branch went, its diff stays
  assert.deepEqual((await l.diff(r, r.steps[2]!)).files, [{ path: "c.py", status: "A" }]);
  assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: folder }).toString(), "");
  r = await l.checkGoal(r);
  assert.deepEqual([r.checked, r.checkLine], ["passed", "goal ok"]);
  for (const t of [...host.made]) t.dispose();
  r = await l.resume(r, "s1");
  assert.equal((host.made.at(-1) as Fake).cwd, folder); // its worktree went with its merge: resumed from the folder
  hook(r.steps[0]!.session, "Stop");
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "done");
  assert.deepEqual([r.steps[0]!.checked, r.steps[0]!.worktree], ["passed", folder]); // and checked again there
});

test("a prompt answered in its terminal: the card is working again while the command still runs, from Claude Code's own record", async () => {
  const folder = repo(), { l, hook, store, home, run } = setup(folder, [plan("s1")]);
  l.lookMs = 20;
  let r = await l.start(run);
  const session = r.steps[0]!.session, dir = join(home, ".claude", "sessions");
  const record = (status: string) => writeFileSync(join(dir, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: session, cwd: folder, status, statusUpdatedAt: Date.now() + 2000 }));
  mkdirSync(dir, { recursive: true });
  hook(session, "PermissionRequest");
  record("waiting");
  assert.equal((await l.tick("r1")).steps[0]!.state, "needs you");
  record("busy"); // answered: no hook says so until the command ends
  const seen = () => store.load("r1").then((x) => x!);
  r = await until(seen, (x) => x.steps[0]!.state === "working");
  assert.equal(r.steps[0]!.state, "working");
  hook(session, "Stop");
  assert.equal((await l.tick("r1")).steps[0]!.state, "done");
  l.dispose();
});

test("a closed terminal stops its step; Retry is a new session told the old one's last words; Resume is the same session", async () => {
  const folder = repo();
  const { host, l, hook, run } = setup(folder, [plan("s1"), plan("s2")]);
  let r = await l.start(run);
  const first = r.steps[0]!.session;
  hook(first, "Stop", { last_assistant_message: "Two tests still fail." });
  hook(first, "UserPromptSubmit"); // the person kept talking to it: a done step stays done
  r = await l.tick("r1");
  assert.equal(r.steps[0]!.state, "done");
  host.made[1]!.dispose();
  r = await until(() => l.tick("r1"), (x) => x.steps[1]!.state === "stopped");
  assert.equal(r.steps[1]!.why, "its terminal closed before its turn ended");

  const old = r.steps[1]!.session;
  hook(old, "Stop", { last_assistant_message: "Half of it is done." }); // too late: it was stopped
  r = await l.retry(r, "s2");
  assert.notEqual(r.steps[1]!.session, old);
  assert.deepEqual([r.steps[1]!.attempts.length, r.steps[1]!.state], [2, "working"]);
  const prompt = readFileSync(join(l.files(r).events, "..", `${r.steps[1]!.session}.prompt.md`), "utf8");
  assert.match(prompt, /An earlier try at this step ended with these words:\nHalf of it is done\./);

  hook(r.steps[1]!.session, "SessionStart"); // it began: there is a conversation to take up
  host.made.at(-1)!.dispose();
  r = await until(() => l.tick("r1"), (x) => x.steps[1]!.state === "stopped");
  r = await l.resume(r, "s2");
  const t = host.made.at(-1) as Fake;
  assert.deepEqual([t.sent, r.steps[1]!.state, r.steps[1]!.attempts.length], [[resumeLine({ session: r.steps[1]!.session, settings: l.files(r).settings })], "working", 2]);
});

test("a step that leaves asks for its click at Review and starts only after it, watched even after a reload", async () => {
  const { host, store, dir, l, hook, run } = setup(repo(), [plan("s1"), plan("s2", ["s1"], { leaves: true })]);
  let r = await l.start(run);
  hook(r.steps[0]!.session, "Stop");
  r = await l.tick("r1");
  assert.deepEqual([states(r), r.stage, host.made.length], [{ s1: "done", s2: "asks" }, "review", 1]);
  // the window reloaded: a run at Review is not taken up again, and the click must start following it
  const watched: string[] = [], again = new Launcher(Object.assign(new Stand(), { watch: (f: string) => { watched.push(f); return { dispose() {} }; } }), store, dir, () => {}, undefined, home(TMP));
  r = await again.approve(r, "s2");
  assert.deepEqual([r.steps[1]!.state, r.stage, watched], ["working", "run", [again.files(r).events]]);
});

test("a step that leaves, let go after the work it waits for was merged (its branch gone), starts from the base that has it", async () => {
  const folder = repo();
  const { host, l, hook, run } = setup(folder, [plan("s1"), plan("s2", ["s1"], { leaves: true })]);
  let r = await l.start(run);
  commit((host.made[0] as Fake).cwd, "a.py", "a\n");
  hook(r.steps[0]!.session, "Stop");
  r = await l.tick("r1");
  r = await l.merge(r, "s1");
  assert.deepEqual([r.steps[0]!.merged, r.steps[1]!.state], [true, "asks"]);
  r = await l.approve(r, "s2");
  assert.deepEqual([r.steps[1]!.state, r.steps[1]!.why], ["working", ""]);
  assert.ok(existsSync(join((host.made.at(-1) as Fake).cwd, "a.py"))); // the merged work, from the base
  hook(r.steps[1]!.session, "Stop");
  r = await l.mergeAll(await l.tick("r1"));
  assert.deepEqual([r.steps[1]!.state, r.steps[1]!.merged], ["done", false]); // what left the machine is not merged back
});

test("a folder that is not a git repository runs its steps one at a time, in the folder, told not to make it one", async () => {
  const folder = tmp("plain");
  const { host, l, hook, run } = setup(folder, [plan("s1"), plan("s2")]);
  let r = await l.start(run);
  assert.deepEqual([r.base, states(r), (host.made[0] as Fake).cwd], ["", { s1: "working", s2: "waiting" }, folder]);
  assert.equal(readFileSync(join(l.files(r).events, "..", `${r.steps[0]!.session}.prompt.md`), "utf8"), "Do s1.\n\nThis folder is not a git repository: change its files in place. Do not run git init and do not commit.");
  hook(r.steps[0]!.session, "Stop");
  r = await l.tick("r1");
  assert.deepEqual(states(r), { s1: "done", s2: "working" });
});

test("a step that ran in a folder that is not a git repository has no copy: a check that cannot find a module makes no guess about one", async () => {
  const folder = tmp("plain-missing");
  const { l, hook, run } = setup(folder, [plan("s1", [], { check: "python3 -c 'import no_such_module_here'" })]);
  let r = await l.start(run);
  hook(r.steps[0]!.session, "Stop");
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "failed");
  assert.match(r.steps[0]!.checkLine, /No module named/);
  assert.doesNotMatch(r.steps[0]!.checkLine, /a guess/);
});

test("a reload in the middle: a new launcher on the same storage gives the same run back, and runs the check its turn was waiting for", async () => {
  const folder = repo();
  const { host, store, dir, l, hook, run } = setup(folder, [plan("s1", [], { check: "echo '1 passed'" }), plan("s2")]);
  let r = await l.start(run);
  hook(r.steps[1]!.session, "PermissionRequest");
  hook(r.steps[0]!.session, "Stop");
  l.dispose();
  for (const t of host.made) (t as { session: string }).session = ""; // a reload keeps a terminal's name, not its environment
  const again = new Launcher(host, store, dir, () => {}, undefined, home(TMP));
  r = await until(() => again.restore("r1"), (x) => x.steps[0]!.state === "done");
  assert.deepEqual([states(r), r.steps[0]!.checkLine], [{ s1: "done", s2: "needs you" }, "1 passed"]);
  host.made[1]!.dispose(); // closed after the reload: found by its name
  r = await until(() => again.tick("r1"), (x) => x.steps[1]!.state === "stopped");
  assert.equal(r.steps[1]!.why, "its terminal closed before its turn ended");
});

test("uncommitted changes are said on the run in one line, and nothing is refused", async () => {
  const folder = repo();
  writeFileSync(join(folder, "app.py"), "x = 5\n");
  const { l, run } = setup(folder, [plan("s1"), plan("s2")]);
  const r = await l.start(run);
  assert.deepEqual([r.note, states(r)], ["app.py is changed and not committed: the steps' worktrees start from the last commit, without it", { s1: "working", s2: "working" }]);
});

test("a folder Claude Code was never told to trust (nor any folder above it) is said on the run: each terminal asks first", async () => {
  const folder = repo();
  assert.equal(await trusted(join(folder, "sub"), home(TMP)), true); // a parent's answer holds below it
  assert.equal(await trusted(folder, home(join(TMP, "elsewhere"))), false);
  writeFileSync(join(folder, "app.py"), "x = 5\n");
  const { l, hook, run } = setup(folder, [plan("s1")], []);
  let r = await l.start(run);
  assert.deepEqual([r.note, states(r), r.steps[0]!.why], [`app.py is changed and not committed: the steps' worktrees start from the last commit, without it; ${UNTRUSTED}`, { s1: "needs you" }, TRUST_ASK]);
  hook(r.steps[0]!.session, "SessionStart"); // answered Yes: its session's first line
  r = await l.tick("r1");
  assert.deepEqual([states(r), r.steps[0]!.why], [{ s1: "working" }, ""]);
});

test("a step's terminal is sent its id, its title, its hooks and its prompt from a file after --, each quoted for the shell", () => {
  assert.equal(startLine({ session: "u1", title: "Fix Bob's bug", settings: "/s/r1.settings.json", promptFile: "/s/u1.prompt.md", events: "/s/r1.events.jsonl" }),
    `command claude --session-id u1 -n 'Fix Bob'\\''s bug' --settings '/s/r1.settings.json' -- "$(cat '/s/u1.prompt.md')"` +
    `; printf '{"at":"%s","g":{"kind":"exited","session":"u1"}}\\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> '/s/r1.events.jsonl'`);
  assert.equal(resumeLine({ session: "u1", settings: "/s/r1.settings.json" }), "command claude --resume u1 --settings '/s/r1.settings.json'");
});

test("a session's file is known before its first line: its folder's real path, encoded, then its id", async () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "gr-file-")));
  assert.equal(await sessionFile(folder, "abc", "/home/u"), join("/home/u/.claude/projects", folder.replace(/[^A-Za-z0-9]/g, "-"), "abc.jsonl"));
});

test("Resume on a step whose check failed is its open terminal, never typed into; told more there, it is checked again", async () => {
  const folder = tmp("again");
  const { host, l, hook, run } = setup(folder, [plan("s1", [], { check: "test -f ok.txt && echo found" }), plan("s2", ["s1"])]);
  let r = await l.start(run);
  hook(r.steps[0]!.session, "Stop");
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "failed");
  assert.deepEqual([r.steps[0]!.checked, r.steps[0]!.why, r.stage], ["failed", "exit 1", "run"]); // a step that failed keeps the run at Run, its Retry the way on
  r = await l.resume(r, "s1");
  assert.deepEqual([host.made.length, (host.made[0] as Fake).sent.length], [1, 1]);
  writeFileSync(join(folder, "ok.txt"), "");
  hook(r.steps[0]!.session, "UserPromptSubmit");
  r = await l.tick("r1");
  assert.equal(r.stage, "run");
  hook(r.steps[0]!.session, "Stop");
  r = await until(() => l.tick("r1"), (x) => x.steps[1]!.state === "working");
  assert.deepEqual([r.steps[0]!.state, r.steps[0]!.checkLine], ["done", "found"]);
});

test("Retry on a step whose check failed tells the new session that check and its line, after the old one's last words", async () => {
  const folder = tmp("retry-check");
  const { l, hook, run } = setup(folder, [plan("s1", [], { check: "echo 'FAILED (failures=1)'; exit 1" })]);
  let r = await l.start(run);
  hook(r.steps[0]!.session, "Stop", { last_assistant_message: "Done: the tests pass." });
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "failed");
  r = await l.retry(r, "s1");
  const prompt = readFileSync(join(l.files(r).events, "..", `${r.steps[0]!.session}.prompt.md`), "utf8");
  assert.match(prompt, /ended with these words:\nDone: the tests pass\.\n\nThen its check, echo 'FAILED \(failures=1\)'; exit 1, failed: FAILED \(failures=1\)\n/);
});

test("a step whose check failed, merged on the person's click, is taken as it is: done, its check still failed, and the run at Review", async () => {
  const folder = repo();
  const { l, hook, run } = setup(folder, [plan("s1", [], { check: "python -c 'import nothing_here'" })]);
  let r = await l.start(run);
  writeFileSync(join(r.steps[0]!.worktree, "a.py"), "");
  execFileSync("git", ["add", "-A"], { cwd: r.steps[0]!.worktree });
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-qm", "a"], { cwd: r.steps[0]!.worktree });
  hook(r.steps[0]!.session, "Stop");
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "failed");
  assert.equal(r.stage, "run");
  r = await l.merge(r, "s1");
  assert.deepEqual([r.steps[0]!.state, r.steps[0]!.checked, r.steps[0]!.merged, r.stage, r.steps[0]!.why], ["done", "failed", true, "review", MERGED_ANYWAY]);
  assert.ok(existsSync(join(folder, "a.py")));
  assert.equal(goalDue(r), true, "the whole goal's check runs after, as for any merge");
});

test("Stop ends each working step's Claude Code before its terminal closes, and the step is stopped", async () => {
  const folder = repo();
  const { host, l, run } = setup(folder, [plan("s1"), plan("s2")]);
  let r = await l.start(run);
  const stopped: string[] = [];
  for (const t of host.made) t.stop = () => { stopped.push(t.session); t.dispose(); };
  const sessions = r.steps.map((s) => s.session);
  r = await l.stop(r);
  assert.deepEqual([stopped, states(r), host.made.length], [sessions, { s1: "stopped", s2: "stopped" }, 0]);
});

test("Retry after Stop tells the new session its try was cut off and its work kept, never \"ended with these words: stopped\"", async () => {
  const folder = repo();
  const { hook, l, run } = setup(folder, [plan("s1")]);
  let r = await l.start(run);
  hook(r.steps[0]!.session, "PreToolUse"); // in a long Bash call, as in a real VS Code: no Stop line, no last words
  r = await l.retry(await l.stop(r), "s1");
  const prompt = readFileSync(join(l.files(r).events, "..", `${r.steps[0]!.session}.prompt.md`), "utf8");
  assert.match(prompt, /An earlier try at this step was cut off before its turn ended \(stopped\): what it changed so far is still where you work\./);
  assert.doesNotMatch(prompt, /ended with these words/);
});

test("a step whose Claude Code exited before its turn ended is stopped with Retry, said in one line; another command ending in its terminal is not its end", async () => {
  const folder = repo();
  const { host, l, hook, run } = setup(folder, [plan("s1"), plan("s2")]);
  let r = await l.start(run);
  const [t1, t2] = host.made as Fake[];
  for (const c of host.exits) c(t2!, "ls -la"); // not its command
  host.exit(t1!); // the trust question answered No: Claude Code exits, no hook ever ran
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "stopped");
  assert.deepEqual([states(r), r.steps[0]!.why], [{ s1: "stopped", s2: "working" }, EXITED]);
  hook(r.steps[1]!.session, "Stop");
  host.exit(t2!); // its turn ended first: the person left it after, nothing changes
  r = await until(() => l.tick("r1"), (x) => x.steps[1]!.state === "done");
  assert.equal(r.steps[1]!.state, "done");
});

test("No to the trust question: the step is stopped, its line says where it exited and how to get on, and it offers Retry alone", async () => {
  const folder = repo();
  const { host, l, run } = setup(folder, [plan("s1"), plan("s2")], []);
  let r = await l.start(run);
  host.exit(host.made[0] as Fake); // "No, exit", its highlighted answer: Claude Code exits before any hook ran
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "stopped");
  assert.deepEqual([states(r), r.steps[0]!.why, r.steps[0]!.began, r.stage], [{ s1: "stopped", s2: "needs you" }, EXITED_AT_TRUST, false, "run"]);
  r = await l.retry(r, "s1"); // its line is the page's, never words the session said: the new session is not told it
  const prompt = readFileSync(join(l.files(r).events, "..", `${r.steps[0]!.session}.prompt.md`), "utf8");
  assert.doesNotMatch(prompt, /earlier try|trust/);
});

test("in a folder not trusted, any exit before a line is said as a guess at the trust question, never as fact: a missing claude ends the same way", async () => {
  const folder = repo();
  const { host, l, run } = setup(folder, [plan("s1")], []);
  let r = await l.start(run);
  execFileSync("sh", ["-c", `${(host.made[0] as Fake).sent[0]!.replace(/^command claude /, "no-such-claude-here ")} 2>/dev/null`], { cwd: r.steps[0]!.worktree });
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "stopped");
  assert.equal(r.steps[0]!.why, EXITED_AT_TRUST);
  assert.match(EXITED_AT_TRUST, /^Claude Code exited before it wrote a line, most likely at its question .+\(its terminal says why\): if so, Retry/);
});

test("a step's start line notes its Claude Code's exit itself, once it has run, in a real shell: in any editor, the step is stopped", async () => {
  const folder = repo();
  const { host, l, run } = setup(folder, [plan("s1"), plan("s2")]);
  let r = await l.start(run);
  // a shell slow to read its startup files has not run the line yet: nothing is noted, the step works on
  assert.deepEqual([states(r), r.steps[0]!.why], [{ s1: "working", s2: "working" }, ""]);
  const line = (host.made[0] as Fake).sent[0]!.replace(/^command claude /, "false "); // Claude Code exiting at once, as at No
  for (const shell of ["sh", "bash", "zsh"]) {
    try { execFileSync("which", [shell]); } catch { continue; }
    execFileSync(shell, ["-c", line], { cwd: r.steps[0]!.worktree });
  }
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "stopped");
  assert.deepEqual([states(r), r.steps[0]!.why], [{ s1: "stopped", s2: "working" }, EXITED]);
});

test("where no shell integration sees it end, a session with no line and no file a while after its start says so, and is working at its first line", async () => {
  const folder = repo();
  const { l, hook, run } = setup(folder, [plan("s1"), plan("s2")]);
  l.silentMs = 20;
  let r = await l.start(run);
  hook(r.steps[1]!.session, "SessionStart");
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "needs you");
  assert.deepEqual([states(r), r.steps[0]!.why], [{ s1: "needs you", s2: "working" }, SILENT]);
  hook(r.steps[0]!.session, "SessionStart");
  r = await l.tick("r1");
  assert.deepEqual([states(r), r.steps[0]!.why], [{ s1: "working", s2: "working" }, ""]);
});

test("a step that began and whose Claude Code exited is resumed by Resume in a new terminal", async () => {
  const folder = repo();
  const { host, l, hook, run } = setup(folder, [plan("s1")]);
  let r = await l.start(run);
  hook(r.steps[0]!.session, "UserPromptSubmit");
  host.exit(host.made[0] as Fake); // a crash or a kill: no SessionEnd
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "stopped");
  assert.equal(r.steps[0]!.began, true);
  r = await l.resume(r, "s1");
  const t = host.made.at(-1) as Fake;
  assert.deepEqual([host.made.length, t.sent], [1, [resumeLine({ session: r.steps[0]!.session, settings: l.files(r).settings })]]);
});

test("Resume on a step whose session never began is a Retry: a new session, never claude --resume of one Claude Code has not heard of", async () => {
  const folder = repo();
  const { host, l, run } = setup(folder, [plan("s1"), plan("s2")]);
  let r = await l.start(run);
  host.exit(host.made[0] as Fake);
  r = await until(() => l.tick("r1"), (x) => x.steps[0]!.state === "stopped");
  assert.equal(r.steps[0]!.began, false);
  const old = r.steps[0]!.session;
  r = await l.resume(r, "s1");
  const t = host.made.at(-1) as Fake;
  assert.ok(r.steps[0]!.session !== old && t.sent[0]!.includes(`--session-id ${r.steps[0]!.session}`) && !t.sent[0]!.includes("--resume"), t.sent[0]);
});

test("a step's terminal starts Claude Code as the setting says when it starts, not as it said when the window opened, with the run's own model", async () => {
  const host = new Stand(), store = new Memory(), dir = tmp("store");
  let setting = "command claude";
  const l = new Launcher(host, store, dir, () => {}, (r) => `${setting}${r.model ? ` --model ${r.model}` : ""}`, home(TMP));
  setting = "command claude --verbose";
  await l.start({ ...runIn(tmp("plain"), [plan("s1", [])]), model: "haiku" });
  assert.match((host.made as Fake[])[0]!.sent[0]!, /^command claude --verbose --model haiku --session-id /);
  l.dispose();
});
