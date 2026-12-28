// The run's walk, on real sessions (DONE MEANS in dev/prompts/runs.md): a real editor in a throwaway profile with
// only the extension installed and no `graphene` on its PATH, a new git repository under /tmp holding a small Python
// project with tests, and a bare repository beside it as its `origin`. Home, New run, the goal below; the plan is
// edited and run; each step is a real Claude Code session in one of the editor's terminals, on haiku, in the default
// permission mode, so every write asks and the walk answers in the step's terminal as a person would. It runs on the
// subscription of whoever runs it.
//   node runs.mjs [--app code|cursor] [--vsix FILE] [--out DIR] [--width 1440] [--height 900] [--scale css|device] [--video DIR] [--prefix /tmp/gr-] [--keep]
//   node runs.mjs --short --app cursor --width 1360 --height 860     steps 1 to 4, and the keyboard kept by a file
//   node runs.mjs --beside --app cursor --width 1360 --height 860    all eight steps, the page beside that file
// It fails when a step does not show what it should, and keeps a picture of each step under --out
// (dev/process/runs/walk by default): <app>-01-plan.png and so on. The folders are scratch ones of its own
// (/tmp/gr-walk-<n>): for Cursor, close() deletes the folder's entry under ~/.cursor/projects.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as L from "./lib.mjs";

/** The goal, as it is typed: three steps or more, two at once, one that uses a subagent, a question with a default,
 *  and a push to origin last. */
export const GOAL = "Grow this calculator, with tests that run with python3 -m unittest. Two steps can run at the same time: " +
  "one adds subtract(a, b) in a new file subtract.py with its tests in test_subtract.py; the other adds multiply(a, b) and " +
  "divide(a, b) in a new file muldiv.py, and that step must launch a subagent (the Agent tool) to write its tests in test_muldiv.py. " +
  "Ask me whether divide by zero raises ValueError or returns None, with raising ValueError as the default. " +
  "Then a step that waits for both writes README.md listing every function. Last, as its own step, push the branch main to the remote origin.";
/** The Claude Code a run starts here: haiku, and the default permission mode, so a write asks first. */
const CLAUDE = "command claude --model haiku --permission-mode default";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const appName = arg("--app", "code"), short = process.argv.includes("--short"), beside = short || process.argv.includes("--beside");
const out = path.resolve(arg("--out", path.join(L.ROOT, "dev", "process", "runs", "walk")));
const vsix = arg("--vsix", null) ? path.resolve(arg("--vsix")) : L.findVsix();
const width = Number(arg("--width", 1440)), height = Number(arg("--height", 900));
const t0 = Date.now(), say = (l) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${l}`);
// at the window's own size (CSS pixels, not the display's two to one): a picture of the pull request stays under 400 KB;
// --scale device keeps the display's pixels, for a README's picture cropped from one
const scale = arg("--scale", "css");
const video = arg("--video", null) ? path.resolve(arg("--video")) : undefined; // the window recorded (a .webm in that folder, finished when the editor closes): dev/launch/runs-clip.md cuts it
const shot = async (page, name) => { mkdirSync(out, { recursive: true }); await page.screenshot({ path: path.join(out, `${appName}-${name}.png`), scale }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tending = null; // what is done between looks while the walk waits: answer what the steps ask
const until = async (what, fn, timeout = 60000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(500)) {
    const v = await fn();
    if (v) return v;
    if (tending) await tending();
  }
  throw new Error(`waited ${timeout / 1000} s for ${what}`);
};
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const app = await L.findApp(appName);
if (!app) { console.error(`no ${appName} here`); process.exit(1); }
const claude = execFileSync("/bin/sh", ["-c", "command -v claude"], { encoding: "utf8" }).trim(); // found before the PATH loses graphene's directory

// the folders: /tmp/gr-walk-<n>, its origin beside it, the profile in /tmp/gr-wp-<n> (a socket path must be short);
// --prefix /tmp/gr-x- names them /tmp/gr-x-walk-<n> and so on
const prefix = arg("--prefix", "/tmp/gr-");
if (!/^\/tmp\/gr-[\w-]*$/.test(prefix)) throw new Error(`--prefix must be a scratch name under /tmp/gr-: ${prefix}`);
let n = 1;
while (existsSync(`${prefix}walk-${n}`) || existsSync(`${prefix}wp-${n}`)) n++;
const dir = `${prefix}walk-${n}`, origin = `${prefix}walk-${n}-origin.git`, base = `${prefix}wp-${n}`;
mkdirSync(path.join(base, "bin"), { recursive: true });
symlinkSync(claude, path.join(base, "bin", "claude"));
process.env.PATH = `${path.join(base, "bin")}${path.delimiter}${L.noGraphene(process.env.PATH)}`;
// every terminal names the folder at its prompt, not whose machine it is: the pictures go in a pull request
mkdirSync(path.join(base, "zsh"));
writeFileSync(path.join(base, "zsh", ".zshrc"), "PROMPT='%1~ %# '\n");
const profile = L.makeProfile(base, { graphene: undefined, settings: {
  "graphene.runs.claude": CLAUDE,
  "chat.disableAIFeatures": true, // no Sign In in the title bar: the pictures show this walk's own things
  "terminal.integrated.gpuAcceleration": "off", "terminal.integrated.shellIntegration.enabled": false, // the terminal's rows as text
  "terminal.integrated.env.osx": { ZDOTDIR: path.join(base, "zsh") }, "terminal.integrated.env.linux": { ZDOTDIR: path.join(base, "zsh") },
} });
L.installVsix(app, profile, vsix);

/** The repository: a calculator, its test and a .gitignore (a step's check leaves nothing untracked), one commit on
 *  main, and a bare repository under /tmp as its origin. */
function repository() {
  mkdirSync(dir);
  writeFileSync(path.join(dir, "calc.py"), 'def add(a, b):\n    """a plus b."""\n    return a + b\n');
  writeFileSync(path.join(dir, "test_calc.py"), 'import unittest\n\nfrom calc import add\n\n\nclass Add(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(add(2, 3), 5)\n\n\nif __name__ == "__main__":\n    unittest.main()\n');
  writeFileSync(path.join(dir, ".gitignore"), "__pycache__/\n*.pyc\n");
  writeFileSync(path.join(dir, "notes.md"), "# Notes\n\n");
  const git = (...a) => sh("git", a, dir);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Scratch");
  git("config", "user.email", "scratch@example.com");
  git("add", "-A");
  git("commit", "-qm", "a calculator that adds, and its test");
  sh("git", ["init", "-q", "--bare", origin]);
  git("remote", "add", "origin", origin);
}
const refs = () => sh("git", ["--git-dir", origin, "for-each-ref", "--format=%(refname)"]).trim();

/** The run's page: its frame, found by its content. */
async function runFrame(page) {
  for (const f of page.frames()) if (await f.evaluate(() => document.body?.hasAttribute("data-run") && Boolean(document.querySelector("#svg"))).catch(() => false)) return f;
  return null;
}
/** The run's page as a person reads it: the stage it is at, the totals, the header's act, its cards (each its title,
 *  its state as its mark and class say it, its verdict, and its line as its label reads; a lane row in a narrow tab says
 *  the same as its card), the question badges, the regions. */
const read = (f) => f.evaluate(() => {
  const lanes = document.querySelector("#lanes:not([hidden])");
  const card = (g) => ({ id: g.dataset.id ?? "", label: g.getAttribute("aria-label") ?? "", mark: g.dataset.mark ?? "", cls: g.getAttribute("class") ?? "", tests: g.dataset.tests ?? "" });
  return {
    stages: [...document.querySelectorAll("#pipe .stage")].map((s) => ({ text: s.textContent.trim().replace(/^\d+/, "").replace(/\s+/g, " "), on: s.classList.contains("on") || s.getAttribute("aria-current") === "step" })),
    totals: document.querySelector("#totals")?.textContent.trim().replace(/\s+/g, " ") ?? "",
    main: document.querySelector("#b-run:not([hidden])")?.textContent.trim() ?? "",
    view: lanes ? "lanes" : "graph",
    cards: lanes ? [...lanes.querySelectorAll(".lane[data-id]")].map((r) => ({ id: r.dataset.id, label: r.getAttribute("aria-label") || r.textContent.trim(), mark: r.dataset.mark ?? "", cls: r.getAttribute("class") ?? "", tests: r.dataset.tests ?? "" }))
      : [...document.querySelectorAll("#view g.task")].map(card),
    badges: [...document.querySelectorAll(".q-badge > text")].map((b) => b.textContent.trim()),
    regions: [...document.querySelectorAll(".region-label")].map((r) => r.textContent.trim()),
    pane: document.querySelector("#details:not([hidden])") ? (document.querySelector("#details h2, #details .d-title")?.textContent ?? "open") : "",
  };
});
const planned = new Set(); // the plan's steps, as it was drawn: any other card but the planner's and the goal's is an agent
const isStep = (c) => planned.size ? planned.has(c.id) : /^[^/]+\/[^/]+$/.test(c.id) && !/\/(plan|check)$/.test(c.id);
const isAgent = (c) => !isStep(c) && !/\/(plan|check)$/.test(c.id);
const steps = (g) => g.cards.filter(isStep);
const titleOf = (c) => c.label.split(": ")[0];
const working = (c) => c.mark === "working";
const needsYou = (c) => c.mark === "you" && /running/.test(c.cls);
const asks = (c) => c.mark === "you" && /ready/.test(c.cls);
const done = (c) => c.mark === "over" || c.mark === "landed";
const brief = (g) => steps(g).map((c) => `${titleOf(c)} [${c.mark}]`).join(", ");

/** A card clicked, as a person clicks it: on the canvas, or its row in a narrow tab's lanes. */
/** A card off the canvas (under the pane, past the view): the pane closed and the whole plan fitted first, as a
 *  person does with the zoom's fit button. */
async function clickCard(f, id) {
  const card = f.locator(`#view g.task[data-id="${id}"], #lanes:not([hidden]) .lane[data-id="${id}"]`).first();
  if (await card.click({ timeout: 3000 }).then(() => true, () => false)) return;
  await f.locator("#details button.close").first().click({ timeout: 2000 }).catch(() => {});
  await f.locator("#zoom-fit").click({ timeout: 2000 }).catch(() => {});
  await sleep(600);
  await card.click({ timeout: 10000 });
}
/** The terminal in front, as text: its rows, its name, and the names of all of them. */
const terminal = (page) => page.evaluate(() => {
  const names = [...document.querySelectorAll(".terminal-tabs-entry .monaco-icon-label, .panel .composite.title .single-terminal-tab")].map((e) => e.textContent.trim());
  const on = document.querySelector(".terminal-tabs-entry.is-active .monaco-icon-label, .terminal-tabs-entry[aria-selected=true] .monaco-icon-label, .monaco-list-row.selected .terminal-tabs-entry .monaco-icon-label, .panel .composite.title .single-terminal-tab");
  return { rows: [...document.querySelectorAll(".terminal-wrapper.active .xterm-rows > div")].map((r) => r.textContent.replace(/ /g, " ").trimEnd()).filter(Boolean),
           name: on?.textContent.trim() ?? "", names };
});
/** The pane's buttons. */
const paneButton = (f, label) => f.locator("#details .d-acts button", { hasText: label }).first();

/** The run's files in the extension's storage: its record and its events (hook lines and Graphene's own). */
function storeFiles() {
  const ws = path.join(profile.userDataDir, "User", "workspaceStorage");
  for (const h of existsSync(ws) ? readdirSync(ws) : []) {
    const runs = path.join(ws, h, "alex-lop.graphene-vscode", "runs");
    const alt = existsSync(runs) ? runs : readdirSync(path.join(ws, h)).map((e) => path.join(ws, h, e, "runs")).find(existsSync);
    if (alt) {
      const id = readdirSync(alt).find((f) => /^r[^.]+\.json$/.test(f))?.replace(/\.json$/, "");
      if (id) return { run: path.join(alt, `${id}.json`), events: path.join(alt, `${id}.events.jsonl`) };
    }
  }
  return null;
}
/** A step's session, as the run's record has it. */
const sessionOf = (id) => { const s = storeFiles(); return s ? JSON.parse(readFileSync(s.run, "utf8")).steps?.find((x) => id.endsWith(`/${x.id}`))?.session ?? "" : ""; };
/** The events file's lines; a hook's line cut at its 4000 bytes (hooks.ts) read by its fields, as the extension does. */
const line = (l) => { try { return JSON.parse(l); } catch { const f = (k) => new RegExp(`"${k}":"([^"]*)"`).exec(l)?.[1]; return { at: f("at"), e: { hook_event_name: f("hook_event_name"), session_id: f("session_id") } }; } };
const events = () => { const s = storeFiles(); return s && existsSync(s.events) ? readFileSync(s.events, "utf8").split("\n").filter(Boolean).map(line) : []; };

/** What a step's terminal asks, answered as a person does there: Claude Code's question about trusting the folder
 *  (a new folder asks it before any hook can say so) and each permission prompt. A step is looked at once its
 *  terminal opens, again whenever its card says it needs you. */
const trusted = new Set();
let answered = 0;
async function answer(page, f, c) {
  await clickCard(f, c.id);
  const t = await until(`the terminal of ${titleOf(c)} in front`, async () => { const t = await terminal(page); return t.name.includes(titleOf(c)) || t.names.length === 1 ? t : null; }, 15000).catch(() => null);
  if (!t) return false;
  const text = t.rows.join("\n");
  const keys = /Yes, I trust this (folder|repository)/.test(text) ? ["ArrowDown", "Enter"] : /Do you want to|Yes, and don|❯ 1\. Yes/.test(text) ? ["Enter"] : null;
  if (!keys) return false;
  await page.locator(".terminal-wrapper.active .xterm").first().click();
  for (const k of keys) { await page.keyboard.press(k); await sleep(150); }
  if (keys.length === 2) trusted.add(c.id); else answered++;
  await sleep(800);
  return true;
}
async function tend(page) {
  const f = await runFrame(page);
  if (!f) return;
  const g = await read(f).catch(() => null);
  for (const c of g ? steps(g) : []) {
    if (needsYou(c) || (working(c) && !trusted.has(c.id))) {
      const did = await answer(page, f, c).catch(() => false);
      // a working card whose terminal asks no trust question is past it
      if (!did && working(c)) { const t = await terminal(page); if (t.rows.some((r) => /esc to interrupt|⏺|\? for shortcuts/.test(r))) trusted.add(c.id); }
    }
  }
}

/** What the file in front holds, and whether the keyboard is in it. */
const typed = (page) => page.evaluate(() => ({
  text: [...document.querySelectorAll(".editor-group-container.active .monaco-editor .view-line")].map((l) => l.textContent.replace(/ /g, " ")).join("\n"),
  inEditor: Boolean(document.activeElement?.closest(".monaco-editor")),
}));

const result = {}; // each step: what passed, or the one line that says what did not
let session = null, failed = "";
try {
  repository();
  if (refs()) throw new Error("the bare repository has refs before anything ran");
  session = await L.launch(app, profile, dir, { width, height, video, args: beside ? [path.join(dir, "notes.md")] : [] });
  const page = session.page;
  say(`launched ${appName} ${session.size.width}x${session.size.height} on ${dir}, origin ${origin}`);

  // 1. Home, New run, the goal: the plan draws in Plan, drafted, with a question and its default
  await L.openSidebar(page);
  const home = await L.homeFrame(page, 30000);
  await home.locator(".new-run button", { hasText: "New run" }).first().click();
  const input = page.locator(".quick-input-widget .quick-input-box input");
  await input.waitFor({ timeout: 10000 });
  await input.fill(GOAL);
  await page.keyboard.press("Enter");
  await page.locator(".quick-input-list .monaco-list-row", { hasText: "Default" }).first().click(); // its model: the setting's
  const asked = Date.now();
  const f = await until("the run's page", () => runFrame(page), 20000);
  let typing = null, keys = 0;
  if (beside) {
    // the page beside the file, half the window each (the side bar shut), and the file typed in the whole time the
    // plan is made and drawn there: the page must not take the keyboard
    await L.palette(page, "View: Move Editor into Right Group");
    await L.palette(page, "View: Toggle Primary Side Bar Visibility");
    await page.locator(".editor-group-container", { has: page.locator(".tab", { hasText: "notes.md" }) }).locator(".monaco-editor .view-lines").first().click();
    await page.keyboard.press("Meta+ArrowDown");
    await page.keyboard.type("typed while the plan was made. ");
    typing = setInterval(() => { keys++; void page.keyboard.type("k").catch(() => {}); }, 300);
  }
  await until("the plan drawn", async () => { const g = await read(f); return steps(g).length >= 3 && steps(g).every((c) => c.mark === "suggested") ? g : null; }, 240000);
  const planSecs = Math.round((Date.now() - asked) / 1000);
  await sleep(1200);
  if (beside) {
    clearInterval(typing);
    await sleep(500);
    const file = await typed(page), landed = (file.text.match(/k/g) ?? []).length;
    const wide = await f.evaluate(() => innerWidth);
    if (!file.inEditor || !file.text.includes("typed while the plan was made.") || landed < keys) throw new Error(`the file lost the keyboard while the plan drew beside it: ${landed} of ${keys} keys, ${JSON.stringify(file)}`);
    say(`the page, ${wide} px wide beside the file: the file kept the keyboard while the plan was made and drawn, all ${landed} keys typed in it`);
    result.keyboard = `page ${wide} px beside notes.md; all ${landed} keys typed while the plan was made and drawn landed in the file, which kept the keyboard`;
  }
  const g1 = await read(f);
  for (const c of steps(g1)) planned.add(c.id);
  const free = steps(g1).filter((c) => !/waits for/.test(c.label)), waiting = steps(g1).filter((c) => /waits for/.test(c.label));
  say(`the plan drew in ${planSecs} s: ${steps(g1).length} steps (${brief(g1)}); ${free.length} wait for nothing; badges ${JSON.stringify(g1.badges)}; regions ${JSON.stringify(g1.regions)}; stages ${JSON.stringify(g1.stages)}`);
  for (const c of g1.cards) say(`  ${c.id} ${c.mark} · ${c.label}`);
  if (free.length < 2) throw new Error("the plan has fewer than two steps that can run at once");
  if (!waiting.length) throw new Error("no step of the plan waits for another");
  // the question and its default: its badge over its step across; laid downward (a narrow tab) the header's chip
  const chip = await f.locator("#b-ask:not([hidden])").textContent({ timeout: 2000 }).catch(() => "");
  if (!g1.badges.length && !chip) throw new Error("the plan's question shows nowhere: no badge, no chip");
  if (chip) say(`the header's question chip: ${JSON.stringify(chip.trim())}`);
  await shot(page, "01-plan");
  result[1] = `plan in ${planSecs} s: ${steps(g1).length} steps, ${free.length} at once, ${g1.badges.length} question badge(s)`;

  // 2. a step renamed, the question answered, Run
  const renamed = free[0];
  await clickCard(f, renamed.id);
  const title = f.locator("#f-step-title");
  await title.waitFor({ timeout: 10000 });
  const newTitle = "Subtract, renamed";
  await title.fill(newTitle);
  await title.press("Enter");
  await until("the step renamed on its card", async () => (await read(f)).cards.some((c) => c.id === renamed.id && titleOf(c) === newTitle), 15000);
  say(`renamed ${titleOf(renamed)} to ${newTitle}`);
  let answerSaid = "";
  // whole cards across: its badge opens its step's pane, where an option is a click; compact cards (a plan read from
  // afar) or laid downward, a card wears the question as its own line, and the header's chip asks it
  if (await f.locator(".q-badge").count()) {
    await f.locator(".q-badge").first().click();
    const pick = f.locator('#details .pr-chips button[aria-pressed="false"]').first();
    await pick.waitFor({ timeout: 10000 });
    answerSaid = (await pick.textContent()).trim();
    await pick.click();
    await until("the question answered, in its pane and on its badge", async () => {
      const g = await read(f), chosen = await f.locator('#details .pr-chips button[aria-pressed="true"]').first().textContent().catch(() => "");
      return chosen.trim() === answerSaid && g.badges.some((b) => b.endsWith(`· ${answerSaid}`));
    }, 15000);
  } else { // the header's chip opens the question, an option a click; answered, the chip goes
    await f.locator("#b-ask").click();
    const def = (await f.locator("#asked .q-if").textContent()).replace(/^If unanswered: /, "").trim();
    const pick = f.locator("#asked .q-opts button").filter({ hasNotText: def }).filter({ hasNotText: "own words" }).first();
    answerSaid = (await pick.textContent()).trim();
    await pick.click();
    await until("the question answered: the chip gone", async () => !(await f.locator("#b-ask").isVisible()), 15000);
  }
  say(`answered the question: ${JSON.stringify(answerSaid)}; badges ${JSON.stringify((await read(f)).badges)}`);
  await shot(page, "02-edited");
  result[2] = `renamed a step to "${newTitle}", answered "${answerSaid}"`;
  await f.locator("#b-run").click();
  await until("the run at Run", async () => { const g = await read(f); return g.stages.find((s) => s.on)?.text.startsWith("Run") && steps(g).some((c) => working(c) || needsYou(c)); }, 30000); // a folder new to Claude Code: its steps need you first, for its trust question
  // the folder is new to Claude Code: Run says, once, that each step's terminal asks to trust it first
  // as a toast; Cursor keeps it in its notification centre (its bell), which is opened to read it there
  const word = (where) => page.locator(`${where} .notification-list-item-message`).filter({ hasText: "trust" }).first().textContent({ timeout: 500 }).catch(() => "");
  let told = await until("Run's word on the folder's trust", () => word(".notifications-toasts"), 6000).catch(() => "");
  if (!told) {
    await L.palette(page, "Notifications: Show Notifications");
    told = await until("Run's word on the folder's trust, in the notification centre", () => word(".notifications-center"), 6000);
    await L.palette(page, "Notifications: Hide Notifications").catch(() => {});
  }
  say(`Run pressed: ${brief(await read(f))}; it says ${JSON.stringify(told)}`);
  result.trust = told;
  tending = () => tend(page);

  // 3. two steps work at once, each in its own terminal and worktree; a click on one: its terminal; the join says it waits
  const g3 = await until("two steps at work", async () => { const g = await read(f); return steps(g).filter((c) => working(c) || needsYou(c)).length >= 2 ? g : null; }, 60000);
  const at = steps(g3).filter((c) => working(c) || needsYou(c));
  const trees = sh("git", ["worktree", "list", "--porcelain"], dir).split("\n").filter((l) => l.startsWith("worktree ") && l.includes("/.graphene/steps/"));
  if (trees.length < 2) throw new Error(`fewer than two worktrees: ${JSON.stringify(trees)}`);
  const join = steps(g3).find((c) => /waits for/.test(c.label) && c.mark === "waiting");
  if (!join) throw new Error("no step says it waits for the others");
  tending = null;
  await clickCard(f, at[1].id);
  // and Claude Code on its screen there, past the line that started it: its question about the folder, or its work
  const t3 = await until("its terminal in front, Claude Code on it", async () => { const t = await terminal(page); return t.name.includes(titleOf(at[1])) && t.rows.some((r) => /Accessing workspace|Do you want|⏺|esc to interrupt|❯/.test(r)) ? t : null; }, 20000);
  say(`two at work: ${at.map(titleOf).join(" and ")}, worktrees ${trees.map((w) => w.replace(/^.*\/\.graphene\//, ".graphene/")).join(", ")}; terminals ${JSON.stringify(t3.names)}; a click on ${titleOf(at[1])} put its terminal in front; ${titleOf(join)}: ${join.label.split(": ").slice(1).join(": ")}`);
  await shot(page, "03-two-at-once");
  result[3] = `${at.length} at work in ${trees.length} worktrees, terminals ${t3.names.join(", ")}; the join says "${join.label.match(/waits for[^;]*/)?.[0]}"`;
  tending = () => tend(page);

  // 4. a step launches an agent: its card under the step, its Prompt tab, Open in terminal shows it working
  const agent = await until("an agent's card", async () => { const g = await read(f); return g.cards.find(isAgent); }, 300000);
  say(`an agent's card: ${agent.id} ${agent.mark} · ${agent.label}`);
  tending = null;
  await clickCard(f, agent.id);
  await f.locator('#details button.tab[data-tab="prompt"]').click().catch(() => {});
  const sent = await until("its Prompt tab", () => f.evaluate(() => document.querySelector("#details pre.pr-text")?.textContent ?? ""), 10000);
  say(`its Prompt tab: ${sent.length} characters, beginning ${JSON.stringify(sent.slice(0, 80))}`);
  await shot(page, "04-agent-prompt");
  // its own transcript, as its Prompt tab names it (none yet: it is looked for again below)
  const transcript = () => f.evaluate(() => {
    for (const r of document.querySelectorAll("#details .pr-kv > *")) { const [k, ...v] = r.innerText.split("\n").map((x) => x.trim()); if (k === "Transcript") return v.join(" "); }
    return "";
  }).catch(() => "");
  const bytes = (file) => { try { return file ? statSync(file).size : 0; } catch { return 0; } };
  let file4 = await transcript();
  await paneButton(f, "Open in terminal").click();
  // its terminal may open before its transcript is written (the agent's first write waits on a prompt in its step's
  // terminal): it says so, and the loop below answers that prompt and looks again until the agent's own lines move it
  const view = await until("the agent's terminal", async () => { const t = await terminal(page); return t.name.startsWith("◆") && t.rows.length ? t : null; }, 20000);
  // the agent likely waits on a permission prompt in its step's terminal: that is answered there, and its own
  // terminal looked at again until it has moved on
  // moved: its text is not what it was, and the agent's own transcript grew since the first look that named it (a
  // redraw alone, 12 rows read as 9, moves nothing; nor does a transcript named only later, counted from nothing)
  const seen4 = view.rows.join("\n");
  let size4 = bytes(file4);
  const moved = (t) => t.name.startsWith("◆") && t.rows.join("\n") !== seen4 && !!file4 && bytes(file4) > size4;
  let later = view;
  for (const end = Date.now() + 90000; !moved(later) && Date.now() < end;) {
    await sleep(2000);
    later = await terminal(page);
    if (moved(later)) break;
    await tend(page);
    await clickCard(f, agent.id);
    if (!file4 && (file4 = await transcript())) size4 = bytes(file4);
    await paneButton(f, "Open in terminal").click();
    await sleep(1500);
    later = await terminal(page);
    if (!later.name.startsWith("◆")) later = view;
  }
  if (!moved(later)) throw new Error(`the agent's terminal never moved: its transcript ${file4 ? `${size4} → ${bytes(file4)} bytes` : "not named"}`);
  say(`Open in terminal: ${JSON.stringify(view.name)}, ${view.rows.length} rows, then ${later.rows.length}, its transcript ${size4} → ${bytes(file4)} bytes; the last ${JSON.stringify(later.rows.at(-1)?.slice(0, 80))}`);
  await shot(page, "04b-agent-terminal");
  result[4] = `agent "${titleOf(agent)}" (${agent.mark}) under its step, ${sent.length}-character prompt, terminal ${view.name} ${view.rows.length}→${later.rows.length} rows, its transcript ${size4}→${bytes(file4)} bytes`;
  tending = () => tend(page);
  if (!short) {
    // 5. a permission prompt: its card says needs you within seconds; answered in its terminal, it works again
    // what is asking now is answered first, so the next prompt is seen as it comes: looked at five times a second
    await until("no step asking", async () => !steps(await read(f)).some(needsYou), 60000).catch(() => {});
    tending = null;
    let asking = null;
    for (const end = Date.now() + 180000; !asking && Date.now() < end; await sleep(200)) asking = steps(await read(f)).find(needsYou);
    if (!asking) throw new Error("no step asked for a permission in three minutes");
    const seen = Date.now(), sid = sessionOf(asking.id);
    const mine = (name) => events().filter((e) => e.e?.hook_event_name === name && e.e?.session_id === sid).map((e) => Date.parse(e.at));
    const asked5 = mine("PermissionRequest").filter((x) => x <= seen).at(-1);
    await clickCard(f, asking.id);
    const prompt5 = await until("its permission prompt in its terminal", async () => { const t = await terminal(page); return t.name.includes(titleOf(asking)) && t.rows.some((r) => /Do you want to/.test(r)) ? t : null; }, 15000);
    const question = (t) => t.rows.slice(t.rows.findLastIndex((r) => /Do you want to/.test(r)) - 3).join("\n");
    const lag = asked5 ? ((seen - asked5) / 1000).toFixed(1) : "?"; // the hook's time is to the second
    say(`${titleOf(asking)} needs you, ${lag} s after its PermissionRequest: ${JSON.stringify(prompt5.rows.find((r) => /Do you want to/.test(r)))}`);
    await shot(page, "05-needs-you");
    await page.locator(".terminal-wrapper.active .xterm").first().click();
    const pressed = Date.now();
    await page.keyboard.press("Enter");
    // its card back at work, looked at every tenth of a second; or, as haiku often asks again in the same second (a
    // file written, then the command that tests it), the answer taken (PostToolUse) and a new question in its terminal
    let back = null, next5 = "";
    for (const end = Date.now() + 30000; !back && !next5 && Date.now() < end; await sleep(100)) {
      const c = (await read(f)).cards.find((x) => x.id === asking.id);
      if (c && !needsYou(c)) back = c;
      else if (mine("PostToolUse").some((x) => x >= pressed - 1000)) { const t = await terminal(page); if (t.rows.some((r) => /Do you want to/.test(r)) && question(t) !== question(prompt5)) next5 = t.rows.find((r) => /Do you want to/.test(r)).trim(); }
    }
    if (!back && !next5) throw new Error("its card never went back to working once answered");
    say(back ? `answered in its terminal: ${titleOf(asking)} is ${back.mark} again` : `answered in its terminal: its tool ran (PostToolUse), and it asked again in the same second: ${JSON.stringify(next5)}`);
    await shot(page, "05b-answered");
    result[5] = `"${titleOf(asking)}" needs you ${lag} s after its prompt; answered, ${back ? `${back.mark} again` : `its tool ran and it asked again at once ("${next5}")`}`;
    tending = () => tend(page);

    // 7a. the window reloaded mid-run: the run comes back
    const before = await read(f);
    await L.palette(page, "Developer: Reload Window");
    await page.waitForSelector(".monaco-workbench", { timeout: 60000 });
    // Cursor brings the window back at its own 1000x800 a moment after it reloads, not the size the walk set: the page
    // would be 500 px wide and drawn as the list. A person's window keeps its size across a reload, so the walk's is set
    // again once Cursor has moved it
    if (app.name === "cursor") { await L.cursorClassic(page, profile); await sleep(1500); await L.setSize(session.electronApp, page, width, height); } // its wall and its agent layout are back with the window
    tending = null;
    const f7 = await until("the run's page back after a reload", async () => { const x = await runFrame(page); return x && steps(await read(x)).length === steps(before).length ? x : null; }, 60000);
    const after = await read(f7);
    say(`reloaded mid-run: before ${brief(before)}; after ${brief(after)}; terminals ${JSON.stringify((await terminal(page)).names)}`);
    await shot(page, "07-reloaded-mid-run");
    result["7a"] = `mid-run: ${steps(after).length} steps back (${brief(after)})`;
    if ((await terminal(page)).names.length < 2) throw new Error("the steps' terminals did not come back with the window");
    tending = () => tend(page);

    // 6. every step on this machine done: each receipt, the totals; merged; the whole goal's check passes
    let f6 = f7;
    const g6 = await until("every step on this machine done", async () => { f6 = (await runFrame(page)) ?? f6; const g = await read(f6); return steps(g).filter((c) => !asks(c)).every(done) ? g : null; }, 900000);
    say(`done: ${brief(g6)}; stages ${JSON.stringify(g6.stages)}; totals ${JSON.stringify(g6.totals)}; main ${JSON.stringify(g6.main)}`);
    const receipts = [];
    for (const c of steps(g6).filter(done)) {
      await clickCard(f6, c.id);
      await f6.locator('#details button.tab[data-tab="changed"]').click();
      await sleep(400);
      const files = await f6.evaluate(() => [...document.querySelectorAll("#details .rc-file")].map((b) => b.querySelector("code")?.textContent ?? b.textContent));
      const hover = await f6.evaluate((id) => document.querySelector(`#view g.task[data-id="${id}"] > title`)?.textContent ?? "", c.id);
      receipts.push(`${titleOf(c)}: ${files.join(", ") || "no files"} (${hover})`);
    }
    say(`receipts: ${receipts.join(" · ")}`);
    await shot(page, "06-all-done");
    if (g6.main === "Merge all") await f6.locator("#b-run").click();
    else for (const c of steps(g6).filter(done)) { await clickCard(f6, c.id); await paneButton(f6, "Merge").click(); await sleep(1500); }
    const g6b = await until("the whole goal's check passed", async () => { const g = await read(f6); const c = g.cards.find((x) => x.id.endsWith("/check")); return c && c.mark !== "waiting" && !/checking/.test(c.label) && c.mark !== "working" ? g : null; }, 180000);
    const goalCard = g6b.cards.find((x) => x.id.endsWith("/check"));
    say(`merged; the whole goal: ${goalCard.label}`);
    const merges = sh("git", ["log", "--oneline", "--merges", "main"], dir).trim().split("\n").filter(Boolean);
    const status = sh("git", ["status", "--porcelain"], dir).trim();
    const ok = sh("python3", ["-m", "unittest"], dir);
    void ok;
    // its verdict is its border's (data-tests), its line under it empty once it ran (main.ts drawTask)
    if (goalCard.tests !== "passed") throw new Error(`the whole goal's check did not pass: ${goalCard.label} (${goalCard.tests || "no verdict"})`);
    if (status) throw new Error(`the folder is not clean after the merges: ${status}`);
    await clickCard(f6, goalCard.id);
    await sleep(500);
    await shot(page, "06b-merged-goal-passed");
    result[6] = `${receipts.length} receipts; ${merges.length} merges on main; whole goal: ${goalCard.tests}; git status clean`;

    // 8. the push step waits for its click, and pushes only after it, to the bare repository under /tmp
    const g8 = await read(f6);
    const push = steps(g8).find(asks);
    if (!push) throw new Error("no step waits for its click");
    if (refs()) throw new Error(`origin has refs before the click: ${refs()}`);
    say(`${titleOf(push)} asks; origin is empty`);
    await clickCard(f6, push.id);
    await shot(page, "08-push-asks");
    await paneButton(f6, "Let it go").click();
    await until("the push step done", async () => { const g = await read(f6); const c = g.cards.find((x) => x.id === push.id); return c && done(c); }, 600000);
    const pushed = refs();
    if (!pushed) throw new Error("origin is still empty after the push step");
    say(`after the click, origin has ${JSON.stringify(pushed.split("\n"))}`);
    const g8b = await read(f6);
    await shot(page, "08b-pushed");
    result[8] = `origin empty before the click, ${pushed.split("\n").join(", ")} after; stages ${g8b.stages.map((s) => s.text + (s.on ? "*" : "")).join(" · ")}`;

    // 7b. and reloaded once it is over: the run comes back
    tending = null;
    await L.palette(page, "Developer: Reload Window");
    await page.waitForSelector(".monaco-workbench", { timeout: 60000 });
    // Cursor brings the window back at its own 1000x800 a moment after it reloads, not the size the walk set: the page
    // would be 500 px wide and drawn as the list. A person's window keeps its size across a reload, so the walk's is set
    // again once Cursor has moved it
    if (app.name === "cursor") { await L.cursorClassic(page, profile); await sleep(1500); await L.setSize(session.electronApp, page, width, height); } // its wall and its agent layout are back with the window
    const f7b = await until("the run's page back after the second reload", async () => { const x = await runFrame(page); return x && steps(await read(x)).length === steps(g8b).length ? x : null; }, 60000);
    const end = await read(f7b);
    say(`reloaded after: ${brief(end)}; stages ${JSON.stringify(end.stages)}; totals ${JSON.stringify(end.totals)}`);
    await shot(page, "07b-reloaded-after");
    result["7b"] = `after: ${brief(end)}; ${end.stages.find((s) => s.on)?.text ?? ""}`;
  }
  writeFileSync(path.join(out, `${appName}-walk.json`), JSON.stringify({ goal: GOAL, folder: dir, origin, answered, result }, null, 1));
} catch (e) {
  failed = String(e?.stack ?? e).split("\n").filter((l) => !/^\s*(\x1b\[2m)?\s*-|waiting|retrying/.test(l)).slice(0, 12).join("\n"); // Playwright's call log left out
  if (session) await L.shot(session.page, path.join(out, `${appName}-failed.png`)).catch(() => {});
} finally {
  tending = null;
  if (session && !process.argv.includes("--keep")) await L.close(session);
}
for (const [k, v] of Object.entries(result)) say(`step ${k}: ${v}`);
if (failed) { console.error(`FAILED: ${failed}`); process.exit(1); }
say(`pictures in ${out}`);
