// A Codex session, drawn in a real VS Code or Cursor window: a throwaway profile with only the extension installed, a
// scratch git folder, and a session written by hand in the shape Codex writes one, under a CODEX_HOME of the script's
// own (<home>/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl: session_meta, turn_context, task_started, item_completed
// records of what ran, token_count, task_complete; a subagent in a rollout of its own whose session_meta names its
// parent). Codex is not run, and nothing is written under ~/.codex: the editor is given CODEX_HOME, and its terminals
// a `codex` that only prints what it was asked. The content is this script's own.
//   node codex.mjs [--app code|cursor] [--vsix FILE] [--out DIR] [--width 1360] [--height 860] [--prefix /tmp/gr-codex-] [--keep]
// It checks, with the page beside a file (680 px) and at full width: Home lists the session as Codex's, once (its
// subagent's rollout is no session of its own); its page draws its three requests and its subagent; the files its
// patch changed open their diff; its Checks say failed for the run that failed and passed for the one that passed; its
// model is in the Prompt tab; the subagent's Prompt is its message word for word, with no Talk; Open in terminal on
// the subagent shows its own rollout; lines appended to the rollouts while the page is open take the subagent from
// working to done and the request to needs you, then done; Resume in terminal types `codex resume <id>`. It fails
// when one does not hold, and keeps a picture of each width under --out.
// Not in CI's e2e job: it has not run under xvfb, and Cursor needs /Applications/Cursor.app (or CURSOR_EXECUTABLE).
// It writes only under its --prefix (/tmp/gr-…): the folder, the profile, CODEX_HOME. With --app cursor, close()
// deletes the folder's entry under ~/.cursor/projects, and the script fails if that entry is still there afterwards.
import { randomUUID } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import * as L from "./lib.mjs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const appName = arg("--app", "code"), prefix = arg("--prefix", "/tmp/gr-codex-");
const out = path.resolve(arg("--out", "codex-shots"));
const vsix = arg("--vsix", null) ? path.resolve(arg("--vsix")) : L.findVsix();
const width = Number(arg("--width", 1360)), height = Number(arg("--height", 860));
const t0 = Date.now(), say = (l) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${l}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, timeout = 30000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(250)) { const v = await fn(); if (v) return v; }
  throw new Error(`waited ${timeout / 1000} s for ${what}`);
};
const shot = (page, name) => L.shot(page, path.join(out, `codex-${appName}-${name}.png`));

if (!/^\/tmp\/gr-[\w-]*$/.test(prefix)) throw new Error(`--prefix must be a scratch name under /tmp/gr-: ${prefix}`);
const app = await L.findApp(appName);
if (!app) { console.error(`no ${appName} here`); process.exit(1); }
let n = 1;
while (existsSync(`${prefix}${n}`) || existsSync(`${prefix}${n}p`)) n++;
const dir = `${prefix}${n}`, base = `${prefix}${n}p`, codexHome = path.join(base, "codex");
const projects = L.cursorProjectDir(dir); // Cursor's entry for the folder, which close() removes
if (appName === "cursor" && existsSync(projects)) throw new Error(`${projects} is there already`);
mkdirSync(path.join(base, "zsh"), { recursive: true });
writeFileSync(path.join(base, "zsh", ".zshrc"), "PROMPT='%1~ %# '\n"); // a terminal names the folder, not whose machine it is
// the terminals' `codex`: it says what it was asked and runs nothing. Every other directory with a codex in it is left off
mkdirSync(path.join(base, "bin"));
writeFileSync(path.join(base, "bin", "codex"), "#!/bin/sh\necho \"(codex.mjs's stand-in, Codex is not run) codex $*\"\n");
chmodSync(path.join(base, "bin", "codex"), 0o755);
const PATH = [path.join(base, "bin"), ...(process.env.PATH ?? "").split(":").filter((d) => d && !existsSync(path.join(d, "codex")))].join(":");
const profile = L.makeProfile(base, { graphene: undefined, settings: {
  ...(appName === "cursor" ? { "chat.disableAIFeatures": true } : {}),
  "terminal.integrated.gpuAcceleration": "off", "terminal.integrated.shellIntegration.enabled": false, // the terminal's rows as text
  "terminal.integrated.env.osx": { ZDOTDIR: path.join(base, "zsh"), PATH, CODEX_HOME: codexHome },
} });
L.installVsix(app, profile, vsix);

// the folder: a word counter in git, then the patch's two files as the session leaves them
mkdirSync(dir);
const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
writeFileSync(path.join(dir, "count.py"), 'def count_words(text):\n    return len(text.split(" "))\n');
writeFileSync(path.join(dir, "notes.md"), "# Notes\n\n");
writeFileSync(path.join(dir, "README.md"), "# count\n\nCounts the words in a colour of text.\n");
git("init", "-q", "-b", "main");
git("-c", "user.name=codex.mjs", "-c", "user.email=codex@example.invalid", "add", ".");
git("-c", "user.name=codex.mjs", "-c", "user.email=codex@example.invalid", "commit", "-q", "-m", "a word counter");
const head = git("rev-parse", "HEAD").toString().trim();
const cwd = realpathSync(dir); // Codex writes its process's directory: /private/tmp/…, not /tmp/…

// ---- the session, as Codex 0.170 writes one ----
const id = randomUUID().replace(/^.{8}/, Date.now().toString(16).slice(-8)), sub = randomUUID(); // Codex's ids begin with the time
const now = new Date(), day = path.join(codexHome, "sessions", String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0"));
const fileTime = (d) => d.toISOString().slice(0, 19).replace(/:/g, "-");
const file = path.join(day, `rollout-${fileTime(now)}-${id}.jsonl`), subFile = path.join(day, `rollout-${fileTime(new Date(now.getTime() + 5000))}-${sub}.jsonl`);
let clock = now.getTime() - 60_000, ord = 0; // its lines 0.4 s apart, from a minute ago: none stamped later than now, as Codex stamps none
const line = (type, payload) => `${JSON.stringify({ timestamp: new Date((clock += 400)).toISOString(), ordinal: ord++, type, payload })}\n`;
const meta = (thread, more = {}) => line("session_meta", { session_id: thread, id: thread, timestamp: new Date(clock).toISOString(), cwd, originator: "codex-tui", cli_version: "0.170.0",
  source: "cli", thread_source: "user", model_provider: "openai", history_mode: "paginated", git: { commit_hash: head, branch: "main" }, ...more });
const MODEL = "gpt-5.6-sol";
const context = (turn) => line("turn_context", { turn_id: turn, cwd, approval_policy: "on-request", model: MODEL, effort: "medium", summary: "auto", current_date: now.toISOString().slice(0, 10) });
const item = (turn, it) => line("event_msg", { type: "item_completed", thread_id: id, turn_id: turn, item: it, started_at_ms: clock, completed_at_ms: clock + 300 });
const ask = (turn, text) => line("event_msg", { type: "task_started", turn_id: turn, started_at: Math.floor(clock / 1000), model_context_window: 272000 }) + context(turn)
  + item(turn, { type: "UserMessage", id: `u-${turn}`, content: [{ type: "text", text, text_elements: [] }], client_id: null });
const says = (turn, text, phase = "commentary", more = {}) => item(turn, { type: "AgentMessage", id: `m-${ord}`, content: [{ type: "Text", text }], phase, ...more });
let total = 0;
const tokens = (input, output) => line("event_msg", { type: "token_count", info: {
  total_token_usage: { input_tokens: input, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: output, reasoning_output_tokens: 0, total_tokens: (total += input + output) },
  last_token_usage: { input_tokens: input, cached_input_tokens: Math.floor(input / 2), cache_write_input_tokens: 0, output_tokens: output, reasoning_output_tokens: 0, total_tokens: input + output },
  model_context_window: 272000 }, rate_limits: null });
let exec = 0;
const run = (turn, command, output, exit) => {
  const call = `call-${++exec}`;
  return line("response_item", { type: "custom_tool_call", id: `x-${exec}`, status: "completed", call_id: call, name: "exec", input: `text(await tools.exec_command({cmd:${JSON.stringify(command)}}));\n` })
    + item(turn, { type: "CommandExecution", id: `exec-${exec}`, process_id: String(exec), command: ["/bin/zsh", "-lc", command], cwd: `file://${cwd}`, parsed_cmd: [{ type: "unknown", cmd: command }],
                   source: "unified_exec_startup", status: exit ? "failed" : "completed", aggregated_output: output, exit_code: exit, duration: { secs: 0, nanos: 4e8 }, stdout: output, stderr: "" })
    + line("response_item", { type: "custom_tool_call_output", id: `x-${exec}`, call_id: call, output: `Exit code: ${exit}\n${output}` });
};
const patch = (turn, changes) => item(turn, { type: "FileChange", id: `exec-${++exec}`, changes, status: "completed", stdout: "Success.", stderr: "" });
const ended = (turn, last) => line("event_msg", { type: "task_complete", turn_id: turn, root_turn_id: turn, last_agent_message: last, started_at: Math.floor(clock / 1000) - 5, completed_at: Math.floor(clock / 1000), duration_ms: 5000 });

const ASK1 = "count_words in count.py counts two spaces in a row as a word. Fix it, add a test and run the tests.";
const ASK2 = "Have a helper check README.md for British spellings, then ask me which spelling to keep.";
const ASK3 = "Keep color, the American spelling.";
const AGENT = { task_name: "check_readme", model: "gpt-5.6-terra", reasoning_effort: "low",
  message: "Read README.md and list every British spelling in it, one a line, with its line number.\nChange nothing." };
const QUESTION = { title: "README.md says colour. Keep colour, or change it to color?", options: ["colour", "color"] };
const FAIL = "F.\n======================================================================\nFAIL: test_two_spaces (test_count.TestCount.test_two_spaces)\n----------------------------------------------------------------------\nAssertionError: 3 != 2\n\n----------------------------------------------------------------------\nRan 2 tests in 0.001s\n\nFAILED (failures=1)\n";
const RFAIL = "E\n======================================================================\nERROR: test_readme (unittest.loader._FailedTest.test_readme)\n----------------------------------------------------------------------\nImportError: Failed to import test module: test_readme\n\n----------------------------------------------------------------------\nRan 1 test in 0.000s\n\nFAILED (errors=1)\n";
const PASS = "..\n----------------------------------------------------------------------\nRan 2 tests in 0.001s\n\nOK\n";

function writeSession() {
  mkdirSync(day, { recursive: true });
  writeFileSync(file, meta(id)
    + ask("t1", ASK1) + says("t1", "I'll read the counter first.") + run("t1", "cat count.py", 'def count_words(text):\n    return len(text.split(" "))\n', 0) + tokens(4200, 180)
    + patch("t1", { [path.join(cwd, "count.py")]: { type: "update", unified_diff: '@@ -1,2 +1,2 @@\n def count_words(text):\n-    return len(text.split(" "))\n+    return len(text.split())\n', move_path: null },
                    [path.join(cwd, "test_count.py")]: { type: "add", content: "import unittest\n" } })
    + run("t1", "python3 -m unittest", FAIL, 1) + tokens(5100, 240)
    + patch("t1", { [path.join(cwd, "test_count.py")]: { type: "update", unified_diff: "@@ -6 +6 @@\n-        self.assertEqual(count_words(\"a  b\"), 3)\n+        self.assertEqual(count_words(\"a  b\"), 2)\n", move_path: null } })
    + run("t1", "python3 -m unittest", PASS, 0) + tokens(5600, 120)
    + says("t1", "count_words now splits on any run of whitespace, and test_count.py says so: 2 tests, OK.", "final_answer") + ended("t1", "count_words now splits on any run of whitespace.")
    + ask("t2", ASK2) + says("t2", "I'll have a helper read the README.")
    + line("response_item", { type: "function_call", id: "f-1", name: "spawn_agent", namespace: "collaboration", arguments: JSON.stringify({ task_name: AGENT.task_name, fork_turns: "0", model: AGENT.model, reasoning_effort: AGENT.reasoning_effort, message: AGENT.message }), call_id: "call-spawn" })
    + line("response_item", { type: "function_call_output", id: "f-1", call_id: "call-spawn", output: JSON.stringify({ task_name: `/root/${AGENT.task_name}` }) })
    + item("t2", { type: "SubAgentActivity", id: "sa-1", kind: "started", agent_thread_id: sub, agent_path: `/root/${AGENT.task_name}` })
    + line("response_item", { type: "function_call", id: "f-2", name: "wait_agent", namespace: "collaboration", arguments: JSON.stringify({ timeout_ms: 600000 }), call_id: "call-wait" }));
  // the subagent's own rollout: its session_meta names the thread that spawned it
  const subMeta = { source: { subagent: { thread_spawn: { parent_thread_id: id, depth: 1, agent_path: `/root/${AGENT.task_name}`, agent_nickname: "Reader", agent_role: null } } },
                    thread_source: "subagent", parent_thread_id: id, agent_path: `/root/${AGENT.task_name}`, agent_nickname: "Reader" };
  writeFileSync(subFile, meta(sub, subMeta) + ask("s1", AGENT.message).replaceAll(`"thread_id":"${id}"`, `"thread_id":"${sub}"`)
    + run("s1", "cat -n README.md", "     1\t# count\n     2\t\n     3\tCounts the words in a colour of text.\n", 0).replaceAll(`"thread_id":"${id}"`, `"thread_id":"${sub}"`));
}
/** The subagent ends, in its own file and in its parent's; then the parent asks the person, and its turn is over. */
const subDone = () => {
  appendFileSync(subFile, says("s1", "One British spelling: line 3, colour.", "final_answer").replaceAll(`"thread_id":"${id}"`, `"thread_id":"${sub}"`) + ended("s1", "One British spelling: line 3, colour."));
  appendFileSync(file, item("t2", { type: "SubAgentActivity", id: "sa-2", kind: "completed", agent_thread_id: sub, agent_path: `/root/${AGENT.task_name}` }));
};
const asks = () => appendFileSync(file, line("response_item", { type: "function_call", id: "f-3", name: "request_user_input_async", arguments: JSON.stringify({ questions: [QUESTION] }), call_id: "call-ask" })
  + line("response_item", { type: "function_call_output", id: "f-3", call_id: "call-ask", output: JSON.stringify({ accepted: true }) })
  + says("t2", "The helper found one: line 3 says colour.", "final_answer", { delivery: "async", questions: [QUESTION] }) + tokens(3900, 90) + ended("t2", "The helper found one: line 3 says colour."));
const answered = () => {
  writeFileSync(path.join(dir, "README.md"), "# count\n\nCounts the words in a color of text.\n");
  appendFileSync(file, ask("t3", ASK3) + patch("t3", { [path.join(cwd, "README.md")]: { type: "update", unified_diff: "@@ -3 +3 @@\n-Counts the words in a colour of text.\n+Counts the words in a color of text.\n", move_path: null } })
    + run("t3", "python3 -m unittest test_readme", RFAIL, 1)
    + says("t3", "README.md says color now; test_readme does not exist, so it could not run.", "final_answer") + tokens(2100, 40) + ended("t3", "README.md says color now."));
};

// ---- what the page shows ----
async function sessionPage(page) {
  for (const f of await L.graphFrames(page)) {
    const g = await L.readGraph(f).catch(() => null);
    if (g && g.tasks.length && g.goal.startsWith(ASK1.slice(0, 20))) return { frame: f, ...g, width: await f.evaluate(() => innerWidth) };
  }
  return null;
}
const card = (p, title) => p?.tasks.find((t) => t.title.replace(/\s+/g, " ").startsWith(title.slice(0, 12)));
const isWorking = (t) => t?.mark === "working" || /running/.test(t?.state ?? "");
const isDone = (t) => t && !isWorking(t) && /done/.test(`${t.state} ${t.sub} ${t.mark}`) || t?.mark === "over";
const needsYou = (t) => t && (t.mark === "you" || /needs you/.test(`${t.sub} ${t.state}`));
// by its title, not its status line: a request's says the subagent it launched
// (a card under the pane's edge, or still gliding, takes the click as a person's would: dispatched to it)
const clickCard = (p, title) => {
  const c = p.frame.locator("#view g.task, #lanes:not([hidden]) .lane").filter({ has: p.frame.locator("text.title, .l-title", { hasText: title.slice(0, 12) }) }).first();
  return c.click({ timeout: 5000 }).catch(() => c.dispatchEvent("click"));
};
const tab = async (p, name) => { await p.frame.locator(`#details button.tab[data-tab="${name}"]`).click().catch(() => {}); await sleep(300); };
const pane = (p) => p.frame.evaluate(() => ({
  prompt: document.querySelector("#details pre.pr-text")?.textContent ?? null,
  kv: Object.fromEntries([...document.querySelectorAll("#details .pr-kv > *")].map((r) => r.innerText.split("\n").map((s) => s.trim())).filter((x) => x.length > 1).map((x) => [x[0], x.slice(1).join(" ")])),
  buttons: [...document.querySelectorAll("#details button")].map((b) => b.textContent.trim()).filter(Boolean),
  checks: [...document.querySelectorAll("#details .checkrow")].map((r) => r.textContent.trim()),
  files: [...document.querySelectorAll("#details .rc-file")].map((b) => b.querySelector("code")?.textContent ?? b.textContent),
  text: document.querySelector("#details")?.innerText ?? "",
}));
const terminal = (page) => page.evaluate(() => {
  const on = document.querySelector(".terminal-tabs-entry.is-active .monaco-icon-label, .terminal-tabs-entry[aria-selected=true] .monaco-icon-label, .monaco-list-row.selected .terminal-tabs-entry .monaco-icon-label, .panel .composite.title .single-terminal-tab");
  return { rows: [...document.querySelectorAll(".terminal-wrapper.active .xterm-rows > div")].map((r) => r.textContent.replace(/ /g, " ").trimEnd()).filter(Boolean), name: on?.textContent.trim() ?? "" };
});
const pageTab = (page) => page.locator(".tabs-container .tab", { hasText: ASK1.slice(0, 12) }).first().click().catch(() => {});

const result = {};
let session = null, failed = "";
try {
  writeSession();
  say(`wrote the session ${id} under ${codexHome}: 2 requests so far, a patch of 2 files, a test that fails then passes, a subagent at work in a rollout of its own`);
  session = await L.launch(app, profile, dir, { width, height, args: [path.join(dir, "notes.md")], env: { CODEX_HOME: codexHome } });
  const page = session.page;
  say(`launched ${appName} ${session.size.width}x${session.size.height} on ${dir}, CODEX_HOME ${codexHome}`);

  // Home lists it as Codex's, once: the subagent's rollout is no session of its own
  await L.openSidebar(page);
  const homeF = await L.homeFrame(page, 30000);
  const pick = homeF.locator("button.pick.session", { hasText: ASK1.slice(0, 30) }).first();
  await pick.waitFor({ timeout: 30000 });
  const note = (await pick.locator(".pick-note").textContent()).trim();
  const listed = await homeF.locator("button.pick.session").allTextContents();
  say(`Home lists ${listed.length}: ${JSON.stringify(listed.map((x) => x.replace(/\s+/g, " ").trim().slice(0, 70)))}`);
  if (!/^Codex · /.test(note)) throw new Error(`Home lists it, but not as Codex's: ${note}`);
  if (listed.length !== 1) throw new Error(`Home lists the subagent's rollout as a session of its own: ${JSON.stringify(listed)}`);
  result.home = note;
  await pick.click();

  // 680 px: the page beside the file, the side bar shut
  await until("its page drawn", () => sessionPage(page));
  await L.palette(page, "View: Close Primary Side Bar").catch(() => {});
  if ((await sessionPage(page)).width > 760) await L.palette(page, "View: Move Editor into Right Group");
  const narrow = await until("its page beside the file", async () => { const p = await sessionPage(page); return p && p.width < 760 ? p : null; }, 15000);
  say(`beside notes.md, ${narrow.width} px, ${narrow.view}: ${JSON.stringify(narrow.tasks.map((t) => [t.title, t.mark || t.state, t.sub]))}`);
  const r1 = card(narrow, ASK1), r2 = card(narrow, ASK2), ag = card(narrow, "check_readme");
  if (narrow.tasks.length < 3 || !r1 || !r2 || !ag) throw new Error(`its page does not draw both requests and the subagent: ${JSON.stringify(narrow.tasks.map((t) => t.title))}`);
  if (!isDone(r1)) throw new Error(`the first request is not done: ${JSON.stringify(r1)}`);
  if (!isWorking(ag)) throw new Error(`the subagent, at work, is not working: ${JSON.stringify(ag)}`);
  // the first request: its model, its receipt, its two files' diffs
  await clickCard(narrow, ASK1);
  const p1 = await until("its Prompt tab", async () => { const x = await pane(narrow); return x.prompt !== null ? x : null; }, 10000);
  say(`${ASK1.slice(0, 30)}…: Asked ${p1.prompt === ASK1 ? "word for word" : JSON.stringify(p1.prompt)}; ${JSON.stringify(p1.kv)}`);
  if (p1.prompt !== ASK1) throw new Error("its Asked is not the request word for word");
  if (p1.kv.Model !== MODEL) throw new Error(`its model is not shown: ${JSON.stringify(p1.kv)}`);
  await tab(narrow, "checks");
  const c1 = await pane(narrow);
  say(`its Checks: ${JSON.stringify(c1.checks)}`);
  // a suite's last result, with the line that shows it: the run that passed after the one that failed
  if (c1.checks.length !== 1 || !/unittest passed: its output says Ran 2 tests.*OK/.test(c1.checks[0])) throw new Error(`its Checks do not say the pass that was seen: ${JSON.stringify(c1.checks)}`);
  result.checks = c1.checks.join(" | ");
  await tab(narrow, "changed");
  const ch = await pane(narrow);
  say(`its Changed: ${JSON.stringify(ch.files)}`);
  if (!["count.py", "test_count.py"].every((f) => ch.files.some((x) => x.includes(f)))) throw new Error(`its Changed does not hold the patch's two files: ${JSON.stringify(ch.files)}`);
  for (const f of ["count.py", "test_count.py"]) {
    await narrow.frame.locator("#details .rc-file", { hasText: f }).first().click();
    await page.waitForSelector(".monaco-diff-editor, .multiDiffEditor, .multi-diff-editor", { timeout: 20000 }).catch(() => { throw new Error(`${f} opened no diff`); });
    const tabTitle = await until(`${f}'s diff in a tab`, async () => (await page.locator(".tabs-container .tab").allTextContents()).find((x) => x.startsWith(`${f} `)), 10000);
    say(`${f} opened its diff: ${JSON.stringify(tabTitle.trim())}`);
    await sleep(500);
    if (f === "count.py") await shot(page, "680-diff");
    await pageTab(page);
    await until("the page in front again", async () => narrow.frame.locator("#details").isVisible().catch(() => false), 15000);
    await tab(narrow, "changed");
  }
  result.diffs = "count.py and test_count.py each opened a diff";
  // the subagent: its Prompt word for word, its model, no Talk
  await clickCard(narrow, "check_readme");
  await tab(narrow, "prompt");
  const pa = await until("its Prompt tab", async () => { const x = await pane(narrow); return x.prompt !== null ? x : null; }, 10000);
  say(`check_readme: Prompt ${pa.prompt === AGENT.message ? "word for word" : JSON.stringify(pa.prompt)}; ${JSON.stringify(pa.kv)}; buttons ${JSON.stringify(pa.buttons)}`);
  if (pa.prompt !== AGENT.message) throw new Error("its Prompt tab is not the message it was sent");
  if (pa.kv.Model !== AGENT.model) throw new Error(`its model is not shown: ${JSON.stringify(pa.kv)}`);
  if (pa.buttons.some((b) => /Talk/.test(b))) throw new Error(`a Codex subagent's pane offers Talk: ${JSON.stringify(pa.buttons)}`);
  await narrow.frame.evaluate(() => document.querySelector("#details pre.pr-text")?.scrollIntoView({ block: "center" }));
  await sleep(600);
  await shot(page, "680-prompt");
  result[680] = `${narrow.width} px beside notes.md, ${narrow.view}, ${narrow.tasks.length} cards; model ${MODEL}; check_readme's Prompt word for word, no Talk`;

  // full width: the page alone in the editor area
  await L.palette(page, "View: Join All Editor Groups");
  const full = await until("its page at full width", async () => { const p = await sessionPage(page); return p && p.width > 900 ? p : null; }, 15000);
  say(`its page, ${full.width} px: ${JSON.stringify(full.tasks.map((t) => [t.title, t.mark || t.state]))}`);
  // Open in terminal on the subagent: its own rollout, not the session's
  await clickCard(full, "check_readme");
  const acts = await pane(full);
  say(`check_readme's acts: ${JSON.stringify(acts.buttons.filter((b) => /terminal|Talk|Resume/i.test(b)))}`);
  await full.frame.locator("#details .d-acts button", { hasText: "Open in terminal" }).first().click();
  const tv = await until("its terminal", async () => { const t = await terminal(page); return t.rows.some((r) => r.includes("cat -n README.md")) ? t : null; }, 20000);
  say(`Open in terminal: ${JSON.stringify(tv.name)}, ${tv.rows.length} rows`);
  if (tv.rows.some((r) => r.includes("python3 -m unittest") || r.includes(ASK1.slice(0, 30)))) throw new Error("its terminal shows the session's lines, not the subagent's own");
  result.terminal = `${JSON.stringify(tv.name)}: the subagent's own rollout`;

  // it ends: lines appended to both rollouts while the page is open
  subDone();
  const after = await until("the subagent done", async () => { const p = await sessionPage(page); return p && isDone(card(p, "check_readme")) ? p : null; }, 30000);
  say(`its rollout said its end: ${JSON.stringify(card(after, "check_readme"))}`);
  const tv2 = await until("its terminal at its end", async () => { const t = await terminal(page); return t.rows.some((r) => r.includes("line 3, colour")) ? t : null; }, 20000);
  say(`its terminal followed: ${tv.rows.length} → ${tv2.rows.length} rows, the last ${JSON.stringify(tv2.rows.at(-1))}`);
  await clickCard(after, "check_readme");
  await tab(after, "prompt");
  const back = await pane(after);
  if (!/line 3, colour/.test(back.text)) throw new Error(`its Returned does not hold its last words: ${JSON.stringify(back.text.slice(-200))}`);
  await sleep(600);
  await shot(page, "full-terminal");
  result.agent = "working, then done once its rollout said task_complete and its parent's said completed; its Returned its last words";
  // the parent asks the person: its request needs you; answered, it is done
  asks();
  const asked = await until("the request needs you", async () => { const p = await sessionPage(page); return p && needsYou(card(p, ASK2)) ? p : null; }, 30000);
  say(`it asked which spelling to keep: ${JSON.stringify(card(asked, ASK2))}`);
  answered();
  const last = await until("the answer drawn, every card done", async () => { const p = await sessionPage(page); const t = p && card(p, ASK3); return t && isDone(t) && !needsYou(card(p, ASK2)) ? p : null; }, 30000);
  say(`answered: ${JSON.stringify(last.tasks.map((t) => [t.title, t.mark || t.state]))}`);
  result.question = `${ASK2.slice(0, 20)}… needs you while its question is open, done once answered`;
  // the answer's run failed: its Checks say so
  await clickCard(last, ASK3);
  await tab(last, "checks");
  const c3 = await pane(last);
  say(`${ASK3}: its Checks ${JSON.stringify(c3.checks)}`);
  if (!c3.checks.some((r) => /unittest failed/.test(r))) throw new Error(`the run that failed does not say failed: ${JSON.stringify(c3.checks)}`);
  result.checks += ` | ${c3.checks.join(" | ")}`;

  // Resume in terminal: once nothing has written for fifteen seconds, `codex resume <id>` (the stand-in prints it)
  await sleep(17000);
  const ready = await sessionPage(page);
  await clickCard(ready, ASK3);
  const resume = ready.frame.locator("#details .d-acts button", { hasText: "Resume in terminal" });
  await resume.waitFor({ timeout: 10000 });
  await resume.click();
  const typed = await until("codex resume in a terminal", async () => { const t = await terminal(page); return t.rows.find((r) => r.includes(`codex resume ${id}`) && r.includes("stand-in")) ? t : null; }, 20000)
    .catch(async (e) => { throw new Error(`${e.message}; the editor said ${JSON.stringify(await page.locator(".notifications-toasts").allInnerTexts())}, the terminal ${JSON.stringify((await terminal(page)).rows.slice(-4))}, the terminals ${JSON.stringify(await page.locator(".terminal-tabs-entry .monaco-icon-label").allTextContents())}, the button ${await resume.isDisabled().catch(() => "gone")}`); });
  say(`Resume in terminal: ${JSON.stringify(typed.name)}, ${JSON.stringify(typed.rows.find((r) => r.includes("stand-in")).trim())}`);
  result.resume = `${JSON.stringify(typed.name)} typed codex resume ${id}`;
} catch (e) {
  failed = String(e?.stack ?? e).split("\n").slice(0, 8).join("\n");
  if (session) await L.shot(session.page, path.join(out, `codex-${appName}-failed.png`)).catch(() => {});
} finally {
  if (session && !process.argv.includes("--keep")) await L.close(session);
}
for (const [k, v] of Object.entries(result)) say(`${k}: ${v}`);
if (appName === "cursor" && session && !process.argv.includes("--keep") && existsSync(projects)) failed ||= `${projects} is still there after close()`;
if (failed) { console.error(`FAILED: ${failed}`); process.exit(1); }
say(`pictures in ${out}`);
