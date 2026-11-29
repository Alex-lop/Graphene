// A session of Cursor's own agent, drawn in a real Cursor window: a throwaway profile with only the extension
// installed, a scratch folder, and beside it a session written by hand in the shape Cursor writes one
// (~/.cursor/projects/<the folder's name>/agent-transcripts/<id>/<id>.jsonl, compact JSON a line: requests, tool calls,
// turn_ended; its subagents each in <id>/subagents/<subagent id>.jsonl, their first line the prompt they were sent).
// Cursor's agent is not run: the profile is signed in to nothing. The content is this script's own.
//   node cursor.mjs [--vsix FILE] [--out DIR] [--width 1360] [--height 860] [--prefix /tmp/gr-cursor-] [--keep]
// It checks, at full width and with the page beside a file (680 px): Home lists the session; its page draws its two
// requests and both subagents, the foreground one done and the background one working; a subagent's Prompt tab
// holds its prompt word for word; Open in terminal follows the background subagent's own file; no Talk to this
// agent; and lines appended to that file while the page is open take its card from working to done. It fails when
// one does not hold, and keeps a picture of each width under --out.
// Not in CI's e2e job: it needs Cursor (/Applications/Cursor.app, or CURSOR_EXECUTABLE), and has not run under xvfb.
// The folder is a scratch one of its own; close() deletes the folder's entry under ~/.cursor/projects, the one this
// script writes into, and the script fails if that entry is still there afterwards.
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as L from "./lib.mjs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg("--out", "cursor-shots")), prefix = arg("--prefix", "/tmp/gr-cursor-");
const vsix = arg("--vsix", null) ? path.resolve(arg("--vsix")) : L.findVsix();
const width = Number(arg("--width", 1360)), height = Number(arg("--height", 860));
const t0 = Date.now(), say = (l) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${l}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, timeout = 30000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(250)) { const v = await fn(); if (v) return v; }
  throw new Error(`waited ${timeout / 1000} s for ${what}`);
};
const shot = (page, name) => L.shot(page, path.join(out, `cursor-${name}.png`));

if (!/^\/tmp\/gr-[\w-]*$/.test(prefix)) throw new Error(`--prefix must be a scratch name under /tmp/gr-: ${prefix}`);
const app = await L.findApp("cursor");
if (!app) { console.error("no Cursor here"); process.exit(1); }
let n = 1;
while (existsSync(`${prefix}${n}`) || existsSync(`${prefix}${n}p`)) n++;
const dir = `${prefix}${n}`, base = `${prefix}${n}p`;
const projects = L.cursorProjectDir(dir); // Cursor's entry for the folder: the only place under ~/.cursor this writes
if (existsSync(projects)) throw new Error(`${projects} is there already`);
mkdirSync(path.join(base, "zsh"), { recursive: true });
writeFileSync(path.join(base, "zsh", ".zshrc"), "PROMPT='%1~ %# '\n"); // a terminal names the folder, not whose machine it is
const profile = L.makeProfile(base, { graphene: undefined, settings: {
  "chat.disableAIFeatures": true,
  "terminal.integrated.gpuAcceleration": "off", "terminal.integrated.shellIntegration.enabled": false, // the terminal's rows as text
  "terminal.integrated.env.osx": { ZDOTDIR: path.join(base, "zsh") },
} });
L.installVsix(app, profile, vsix);

// the folder: a word counter and a notes file
mkdirSync(dir);
writeFileSync(path.join(dir, "count.py"), 'def count_words(text):\n    return len(text.split(" "))\n');
writeFileSync(path.join(dir, "notes.md"), "# Notes\n\n");

// ---- the session, as Cursor writes one ----
/** A request's stamp as Cursor writes it: "Sunday, Nov 29, 2026, 4:15 AM (UTC-5)", the minute it was typed. */
function stamp(d = new Date()) {
  const day = d.toLocaleDateString("en-US", { weekday: "long" }), mon = d.toLocaleDateString("en-US", { month: "short" });
  const h = d.getHours(), off = -d.getTimezoneOffset(), oh = Math.trunc(Math.abs(off) / 60), om = Math.abs(off) % 60;
  return `${day}, ${mon} ${d.getDate()}, ${d.getFullYear()}, ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} (UTC${off < 0 ? "-" : "+"}${oh}${om ? `:${String(om).padStart(2, "0")}` : ""})`;
}
const j = (o) => `${JSON.stringify(o)}\n`;
const user = (words) => j({ role: "user", message: { content: [{ type: "text", text: `<timestamp>${stamp()}</timestamp>\n<user_query>\n${words}\n</user_query>` }] } });
const says = (text) => j({ role: "assistant", message: { content: [{ type: "text", text }] } });
const call = (name, input, text) => j({ role: "assistant", message: { content: [...(text ? [{ type: "text", text }] : []), { type: "tool_use", name, input }] } });
const ended = j({ type: "turn_ended", status: "success" });

const ASK1 = "count_words in count.py counts two spaces in a row as a word. Fix it and add a test.";
const ASK2 = "Have one agent review count.py while another writes edge-case tests in the background.";
const REVIEW = { description: "Review the counter", subagent_type: "explore", run_in_background: false,
  prompt: "Read count.py and say, in two lines at most, whether count_words is right now.\nCheck these three:\n- \"a  b\" (two spaces)\n- a tab between words\n- an empty string\nChange nothing." };
const EDGES = { description: "Write edge-case tests", subagent_type: "generalPurpose", run_in_background: true,
  prompt: "Write test_count_edges.py with unittest: an empty string, only spaces, a tab and a newline between words. Run it with python3 -m unittest test_count_edges and say how it ended." };
const id = randomUUID(), review = randomUUID(), edges = randomUUID();
const home = path.join(projects, "agent-transcripts", id), file = path.join(home, `${id}.jsonl`);
const subs = path.join(home, "subagents"), edgesFile = path.join(subs, `${edges}.jsonl`);
function writeSession() {
  mkdirSync(subs, { recursive: true });
  writeFileSync(path.join(subs, `${review}.jsonl`), user(REVIEW.prompt) + call("Read", { path: path.join(dir, "count.py") })
    + says("count_words splits on any run of whitespace now: all three cases count right.") + ended);
  writeFileSync(edgesFile, user(EDGES.prompt) + call("Read", { path: path.join(dir, "count.py") })
    + call("Write", { path: path.join(dir, "test_count_edges.py"), contents: "import unittest\n" }, "Writing the four cases."));
  writeFileSync(file, user(ASK1)
    + call("Read", { path: path.join(dir, "count.py") }, "I'll read the counter first.")
    + call("StrReplace", { path: path.join(dir, "count.py"), old_string: 'text.split(" ")', new_string: "text.split()" })
    + call("Write", { path: path.join(dir, "test_count.py"), contents: "import unittest\n" })
    + call("Shell", { command: "python3 -m unittest", description: "Run the tests" })
    + says("count_words now splits on any run of whitespace, and test_count.py says so.") + ended
    + user(ASK2) + call("Subagent", REVIEW) + call("Subagent", EDGES)
    + says("The review found count_words right; the edge-case tests are being written in the background.") + ended);
}
/** The background subagent goes on, then ends: lines appended to its own file while the page is open. */
const goOn = () => appendFileSync(edgesFile, call("Shell", { command: "python3 -m unittest test_count_edges", description: "Run the edge cases" }));
const finish = () => appendFileSync(edgesFile, says("Four edge cases, all passed.") + ended);

// ---- what the page shows ----
async function sessionPage(page) {
  for (const f of await L.graphFrames(page)) {
    const g = await L.readGraph(f).catch(() => null);
    if (g && g.tasks.length && g.goal.startsWith(ASK1.slice(0, 20))) return { frame: f, ...g, width: await f.evaluate(() => innerWidth) };
  }
  return null;
}
const card = (p, title) => p.tasks.find((t) => t.title.replace(/\s+/g, " ").startsWith(title.slice(0, 12)));
const isWorking = (t) => t?.mark === "working" || /running/.test(t?.state ?? "");
const isDone = (t) => t && !isWorking(t) && /done/.test(`${t.state} ${t.sub} ${t.mark}`) || t?.mark === "over";
const clickCard = (p, title) => p.frame.locator("#view g.task").filter({ hasText: title.slice(0, 12) }).first().click();
const pane = (p) => p.frame.evaluate(() => ({
  prompt: document.querySelector("#details pre.pr-text")?.textContent ?? null,
  buttons: [...document.querySelectorAll("#details button")].map((b) => b.textContent.trim()).filter(Boolean),
  text: document.querySelector("#details")?.innerText ?? "",
}));
const terminal = (page) => page.evaluate(() => {
  const on = document.querySelector(".terminal-tabs-entry.is-active .monaco-icon-label, .terminal-tabs-entry[aria-selected=true] .monaco-icon-label, .monaco-list-row.selected .terminal-tabs-entry .monaco-icon-label, .panel .composite.title .single-terminal-tab");
  return { rows: [...document.querySelectorAll(".terminal-wrapper.active .xterm-rows > div")].map((r) => r.textContent.replace(/ /g, " ").trimEnd()).filter(Boolean), name: on?.textContent.trim() ?? "" };
});

const result = {};
let session = null, failed = "";
try {
  session = await L.launch(app, profile, dir, { width, height, args: [path.join(dir, "notes.md")] });
  const page = session.page;
  say(`launched Cursor ${session.size.width}x${session.size.height} on ${dir}`);
  writeSession();
  say(`wrote the session ${id} under ${projects}: 2 requests, 2 subagents (one in the background, still writing)`);

  // Home lists it
  await L.openSidebar(page);
  const homeF = await L.homeFrame(page, 30000);
  const pick = homeF.locator("button.pick.session", { hasText: ASK1.slice(0, 30) }).first();
  await pick.waitFor({ timeout: 30000 });
  const note = (await pick.locator(".pick-note").textContent()).trim();
  if (!/^Cursor · /.test(note)) throw new Error(`Home lists it, but not as Cursor's: ${note}`);
  say(`Home lists it: ${JSON.stringify(note)}`);
  result.home = note;
  await pick.click();

  // 680 px: the page beside the file (it opened there by itself, as a session that begins does), the side bar shut
  await until("its page drawn", () => sessionPage(page));
  await L.palette(page, "View: Close Primary Side Bar").catch(() => {});
  if ((await sessionPage(page)).width > 760) await L.palette(page, "View: Move Editor into Right Group");
  const narrow = await until("its page beside the file", async () => { const p = await sessionPage(page); return p && p.width < 760 ? p : null; }, 15000);
  say(`beside notes.md, ${narrow.width} px, ${narrow.view}: ${JSON.stringify(narrow.tasks.map((t) => [t.title, t.mark, t.sub]))}`);
  const rv = card(narrow, REVIEW.description), eg = card(narrow, EDGES.description);
  if (narrow.view !== "graph" || narrow.tasks.length < 4 || !rv || !eg) throw new Error(`its page does not draw both requests and both subagents: ${narrow.view}, ${JSON.stringify(narrow.tasks.map((t) => t.title))}`);
  if (!isDone(rv)) throw new Error(`the foreground subagent is not done: ${JSON.stringify(rv)}`);
  if (!isWorking(eg)) throw new Error(`the background subagent, still writing, is not working: ${JSON.stringify(eg)}`);
  result.cards = narrow.tasks.map((t) => `${t.title} [${t.mark || t.state}]`).join(", ");
  const flags = await narrow.frame.evaluate(() => [...document.querySelectorAll(".card-badge.flag text, #flags, .hd-flags")].map((e) => e.textContent.trim()));
  if (flags.some((f) => /outside the folder/.test(f))) throw new Error(`writes inside the folder read as outside it: ${JSON.stringify(flags)}`);
  await clickCard(narrow, REVIEW.description);
  await narrow.frame.locator('#details button.tab[data-tab="prompt"]').click().catch(() => {});
  const pr = await until("its Prompt tab", async () => { const x = await pane(narrow); return x.prompt !== null ? x : null; }, 10000);
  if (pr.prompt !== REVIEW.prompt) throw new Error(`its Prompt tab is not the prompt it was sent: ${JSON.stringify(pr.prompt)}`);
  if (pr.buttons.some((b) => /Talk/.test(b))) throw new Error(`a Cursor subagent's pane offers Talk: ${JSON.stringify(pr.buttons)}`);
  say(`${REVIEW.description}: Prompt tab word for word (${pr.prompt.length} characters, ${pr.prompt.split("\n").length} lines); buttons ${JSON.stringify(pr.buttons)}`);
  // under the canvas the whole pane scrolls, its acts held at its foot: brought to its prompt, as a person scrolls it
  await narrow.frame.evaluate(() => document.querySelector("#details pre.pr-text")?.scrollIntoView({ block: "center" }));
  await sleep(600);
  await shot(page, "680-prompt");
  result[680] = `${narrow.width} px beside notes.md, ${narrow.view}, ${narrow.tasks.length} cards; ${REVIEW.description}'s Prompt word for word, no Talk`;

  // full width: the page alone in the editor area
  await L.palette(page, "View: Join All Editor Groups");
  const full = await until("its page at full width", async () => { const p = await sessionPage(page); return p && p.width > 900 ? p : null; }, 15000);
  say(`its page, ${full.width} px: ${JSON.stringify(full.tasks.map((t) => [t.title, t.mark]))}`);
  // the background subagent: its Prompt word for word, no Talk, Open in terminal on its own file
  await clickCard(full, EDGES.description);
  await full.frame.locator('#details button.tab[data-tab="prompt"]').click().catch(() => {});
  const pe = await until("its Prompt tab", async () => { const x = await pane(full); return x.prompt !== null ? x : null; }, 10000);
  if (pe.prompt !== EDGES.prompt) throw new Error(`its Prompt tab is not the prompt it was sent: ${JSON.stringify(pe.prompt)}`);
  if (pe.buttons.some((b) => /Talk/.test(b))) throw new Error(`a Cursor subagent's pane offers Talk: ${JSON.stringify(pe.buttons)}`);
  say(`${EDGES.description}: Prompt tab word for word (${pe.prompt.length} characters); its buttons ${JSON.stringify(pe.buttons)}`);
  await full.frame.locator("#details .d-acts button", { hasText: "Open in terminal" }).first().click();
  const tv = await until("its terminal", async () => { const t = await terminal(page); return t.rows.some((r) => r.includes("test_count_edges.py")) ? t : null; }, 20000);
  if (tv.rows.some((r) => r.includes("count_words now splits") || r.includes(ASK2.slice(0, 30)))) throw new Error("its terminal shows the session's lines, not the subagent's own");
  say(`Open in terminal: ${JSON.stringify(tv.name)}, ${tv.rows.length} rows, the subagent's own file (${JSON.stringify(tv.rows.find((r) => r.includes("test_count_edges")).trim().slice(0, 70))})`);
  goOn();
  // the command's own row, not the prompt's words, which name it too
  const tv2 = await until("its terminal following the file", async () => { const t = await terminal(page); return t.rows.filter((r) => r.includes("unittest test_count_edges")).length > tv.rows.filter((r) => r.includes("unittest test_count_edges")).length ? t : null; }, 20000);
  say(`a line appended to its file: its terminal moved, ${tv.rows.length} → ${tv2.rows.length} rows`);
  await sleep(600);
  await shot(page, "full-terminal");
  result.full = `${full.width} px; ${EDGES.description} working, its Prompt word for word, no Talk, its terminal on its own file and moving`;

  // ended: its card goes to done, and so does the session
  finish();
  const after = await until("the background subagent done", async () => { const p = await sessionPage(page); return p && isDone(card(p, EDGES.description)) ? p : null; }, 30000);
  say(`its turn ended in its file: ${JSON.stringify(card(after, EDGES.description))}`);
  const tv3 = await until("its terminal at the turn's end", async () => { const t = await terminal(page); return t.rows.some((r) => /turn ended/.test(r)) ? t : null; }, 20000);
  say(`its terminal: ${JSON.stringify(tv3.rows.at(-1))}`);
  result.done = `working, then ${card(after, EDGES.description).mark || card(after, EDGES.description).state} once its file said turn_ended`;

} catch (e) {
  failed = String(e?.stack ?? e).split("\n").slice(0, 8).join("\n");
  if (session) await L.shot(session.page, path.join(out, "cursor-failed.png")).catch(() => {});
} finally {
  if (session && !process.argv.includes("--keep")) await L.close(session);
}
for (const [k, v] of Object.entries(result)) say(`${k}: ${v}`);
if (session && !process.argv.includes("--keep") && existsSync(projects)) failed ||= `${projects} is still there after close()`;
else if (session && !process.argv.includes("--keep")) say(`close() removed ${projects}`);
if (failed) { console.error(`FAILED: ${failed}`); process.exit(1); }
say(`pictures in ${out}`);
