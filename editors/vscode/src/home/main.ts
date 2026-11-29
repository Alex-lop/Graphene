// Home, in the webview: draws what the host sends (cards.ts's model) and asks the host to act. Plain DOM, no
// library, and every word goes in as text, never as markup: task titles and the planner's words are a model's.
// Nothing is typed here: a plan comes from the person's coding agent, in its chat (`graphene plan propose`).
import { STOP_AFTER, STOP_AFTER_HOVER } from "../graph/words.ts";
import { ICONS } from "../graph/icons.ts";
import { wearInk } from "../ink.ts";
import type { Act, Btn, Card, Home, Line, Section } from "./cards.ts";
import { ASK, COST_HOVER, EXACT, EXACT_HOVER, HOW, NOT_CURSOR, WHAT, WHO } from "./who.ts";

declare function acquireVsCodeApi(): { postMessage(m: unknown): void; getState(): unknown; setState(s: unknown): void };

type Status = { kind: string; text: string };
type Last = { n: number; lines: string[]; bad: boolean; key?: boolean };
type Model = { type: "home"; status: Status; home: Home | null; review: boolean; exact: boolean; busy: string; last: Last; older?: string; cursor?: boolean; sessions?: boolean };
type Saved = { open?: Record<string, boolean>; review?: boolean };
const api = acquireVsCodeApi();
let saved: Saved = (() => { try { return (api.getState() as Saved) ?? {}; } catch { return {}; } })();
const remember = (patch: Partial<Saved>) => {
  saved = { ...saved, ...patch };
  try { api.setState(saved); } catch { /* a preview has no state */ }
};
const send = (act: Act, more: { id?: string; arg?: string; flag?: boolean } = {}) => api.postMessage({ type: "act", act, id: "", ...more });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

function button(b: Btn, parent: HTMLElement): HTMLButtonElement {
  const btn = el("button", b.main ? "" : "quiet", b.label, parent);
  if (b.note) el("span", "note", b.note, btn);
  if (b.title) btn.title = b.title;
  btn.disabled = b.off === true;
  btn.dataset.mark = `${b.act}|${b.id ?? ""}|${b.arg ?? ""}`; // the same button after a redraw, for the focus
  btn.addEventListener("click", () => send(b.act, { id: b.id ?? "", ...(b.arg !== undefined ? { arg: b.arg } : {}) }));
  return btn;
}

// ---- the page, made once ----

/** Graphene's mark (media/graphene.svg), the tree the tab it opens wears, in the button's own colour. */
function mark(parent: HTMLElement) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  for (const [d, half] of [["M8.64 5.89C9.98 8.35 13.23 8.11 13 10.1L14.2 10.1C13.97 7.16 10.6 7.32 9.71 5.35ZM13.6 10.7C14.59 10.7 15.4 11.51 15.4 12.5C15.4 13.49 14.59 14.3 13.6 14.3C12.61 14.3 11.8 13.49 11.8 12.5C11.8 11.51 12.61 10.7 13.6 10.7Z", true],
                           ["M6.29 5.35C5.4 7.32 2.03 7.16 1.8 10.1L3 10.1C2.77 8.11 6.02 8.35 7.36 5.89ZM7.4 5.9C7.4 7.98 7.4 7.79 7.4 10.1L8.6 10.1C8.6 7.79 8.6 7.98 8.6 5.9ZM8 1.3C9.1 1.3 10 2.2 10 3.3C10 4.4 9.1 5.3 8 5.3C6.9 5.3 6 4.4 6 3.3C6 2.2 6.9 1.3 8 1.3ZM2.4 10.7C3.39 10.7 4.2 11.51 4.2 12.5C4.2 13.49 3.39 14.3 2.4 14.3C1.41 14.3 0.6 13.49 0.6 12.5C0.6 11.51 1.41 10.7 2.4 10.7ZM8 10.7C8.99 10.7 9.8 11.51 9.8 12.5C9.8 13.49 8.99 14.3 8 14.3C7.01 14.3 6.2 13.49 6.2 12.5C6.2 11.51 7.01 10.7 8 10.7Z", false]] as const) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    if (half) p.setAttribute("fill-opacity", ".5");
    svg.appendChild(p);
  }
  parent.appendChild(svg);
}

/** A codicon's path (graph/icons.ts) at the front of `parent`, in its colour, read as `label` (its label's words
 *  are hidden where it stands for them); none, `parent` as it is. */
function icon(d: string | undefined, parent: HTMLElement, label: string): HTMLElement {
  if (!d) return parent;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  p.setAttribute("d", d);
  svg.appendChild(p);
  parent.prepend(svg);
  return parent;
}

/** A count's words held together (`3 of 7 done`, `$0.42 at`), and a dot with the word before it: the hero's
 *  lines wrap after a ` · `, not to leave a word or a dot alone. */
const glue = (t: string) => t.replace(/(\d) /g, "$1 ").replace(/(?<!·) (?=[\d$])/g, " ").replaceAll(" · ", " · ");

const older = el("div", "said bad older"); // an older graphene: every pane would say Not held, so first, whatever the screen
const banner = el("div", "banner");
const screen = el("section", "screen");
const work = el("section", "work");
const head = el("div", "head", undefined, work); // the hero: the plan in one card, and the way into the graph
const goal = el("div", "goal", undefined, head);
const counts = el("div", "counts", undefined, head);
const intro = el("p", "intro", undefined, head);
const notCursor = el("p", "intro aside", NOT_CURSOR, head); // in Cursor, its Agent's chat is the one at hand
const pipe = el("div", "pipe", undefined, head); // Plan, Run, Review: where the work is
pipe.setAttribute("role", "list");
const toGraph = el("button", "open quiet", undefined, head); // the graph's tab is most often open already: a way back, not the next act
mark(toGraph);
toGraph.append("Open the graph");
toGraph.title = "the whole plan in a tab of the editor: every task, what it waits on, and what proves it";
toGraph.addEventListener("click", () => send("showGraph"));
const hand = el("p", "hand", "On the graph, Add task draws a task by hand.", head);
const busy = el("div", "busy", "", head);
const out = el("div", "said", undefined, work);
const sections = el("div", "sections", undefined, work);
const prefs = el("div", "prefs", undefined, work); // engine settings, which plans from any agent follow too
el("div", "prefs-head", "Settings", prefs);
/** A setting, on or off: one control for every one on Home, a switch, not the browser's checkbox beside it. */
function toggle(cls: string, words: string, parent: HTMLElement, flip: (on: boolean) => void): HTMLButtonElement {
  const b = el("button", `switch ${cls}`, undefined, parent);
  b.setAttribute("role", "switch");
  el("i", "", undefined, b);
  b.append(words);
  b.addEventListener("click", () => flip(b.getAttribute("aria-checked") !== "true"));
  return b;
}
const stopAfter = toggle("stop", STOP_AFTER, prefs, (flag) => send("stopAfter", { flag })); // the one switch: off is auto
stopAfter.title = STOP_AFTER_HOVER;
const stopNote = el("p", "pref-note", "", prefs);
const approve = toggle("approve", "Approve each finished task before it lands", prefs, (flag) => send("review", { flag })); // as Set Up asked it
const exact = toggle("exact", EXACT, prefs, (flag) => send("exact", { flag }));
exact.title = EXACT_HOVER;
el("p", "pref-note", "Even a question with a default waits for you. It turns the two above on too.", prefs);
const foot = el("div", "foot", undefined, work);
button({ label: "Watch the demo", act: "demo" }, foot);
document.body.append(older, banner, screen, work);
work.hidden = screen.hidden = banner.hidden = older.hidden = true;

let model: Model | null = null;

// ---- drawing ----

function render(m: Model) {
  const ok = m.status.kind === "ok" || m.status.kind === "empty";
  work.hidden = !ok;
  screen.hidden = ok;
  if (!ok || !m.home) { banner.hidden = true; return drawScreen(m); }
  const h = m.home;
  banner.textContent = h.banner;
  banner.hidden = !h.banner;
  head.classList.toggle("empty", h.empty);
  goal.textContent = h.goal || (h.empty ? "No plan yet" : "");
  goal.title = h.goal; // three lines at most on the page
  goal.hidden = !goal.textContent; // a plan whose ask is no longer known: no headline rather than a wrong one
  // each of its parts wraps as a whole first (`0 of 6 done ·`, then `$1.34 so far, at list price`); the cost says on hover what it paid for
  counts.replaceChildren(...h.counts.split(" · ").flatMap((p, i, all) => {
    const part = el("span", "part", glue(p) + (i < all.length - 1 ? "\u00a0·" : ""));
    if (p.includes("list price")) part.title = COST_HOVER;
    return [part, " "];
  }));
  counts.hidden = !h.counts || h.empty;
  pipe.replaceChildren(...h.stages.map((st) => {
    const stage = el("span", `stage ${st.at}`);
    stage.setAttribute("role", "listitem");
    stage.setAttribute("aria-current", st.at === "now" ? "step" : "false");
    el("b", "", st.label, stage);
    // a line for each thing a stage says (`4 tasks`, `1 question`): a column is too narrow to join them with a dot;
    // the bars line up whether or not a stage says more
    el("small", "", st.note.split(" \u00b7 ").map(glue).join("\n") || "\u00a0", stage);
    return stage;
  }));
  pipe.hidden = h.empty; // no plan yet: the intro says where one comes from
  intro.hidden = hand.hidden = !h.empty;
  intro.textContent = `${ASK}. Its plan shows here and on the graph, `
    + (h.stopAfter ? "and nothing runs until you start it. " : "and what fits your limits runs without waiting. ")
    + `Each task lands only when its check passes${m.review ? " and you approve it" : ""}.`;
  notCursor.hidden = !h.empty || !m.cursor;
  stopAfter.setAttribute("aria-checked", String(h.stopAfter));
  stopNote.textContent = h.stopAfter ? "A plan your agent proposes waits for your Start." : "Off: a plan that fits your limits runs at once.";
  busy.textContent = m.busy;
  busy.hidden = !m.busy;
  exact.setAttribute("aria-checked", String(m.exact));
  approve.setAttribute("aria-checked", String(m.review));
  drawSaid(out, m.last);
  const focused = document.activeElement instanceof HTMLButtonElement && sections.contains(document.activeElement)
    ? document.activeElement.dataset.mark : "";
  sections.replaceChildren(...h.sections.map(drawSection));
  if (focused) Array.from(sections.querySelectorAll("button")).find((b) => b.dataset.mark === focused)?.focus({ preventScroll: true });
}

function drawSaid(at: HTMLElement, last: Last) {
  at.replaceChildren();
  at.className = `said${last.bad ? " bad" : ""}`;
  for (const l of last.lines) el("div", "", l, at);
  if (last.key) button({ label: "Set API key", act: "setKey", main: true }, at);
  at.hidden = !last.lines.length && !last.key;
}

function drawSection(s: Section): HTMLElement {
  const open = saved.open?.[s.key] ?? !s.folded;
  const sec = el("section", `sec sec-${s.key}`);
  const top = el("div", "sec-head", undefined, sec);
  const fold = el("button", "fold", undefined, top);
  el("span", "chev", open ? "▾" : "▸", fold);
  fold.append(s.title);
  fold.setAttribute("aria-expanded", String(open));
  fold.dataset.mark = `fold|${s.key}`;
  fold.addEventListener("click", () => { remember({ open: { ...saved.open, [s.key]: !open } }); if (model) render(model); });
  const acts = el("span", "sec-acts", undefined, top);
  for (const b of s.buttons) button(b, acts);
  if (!open) return sec;
  if (s.note) el("p", "sec-note", s.note, sec);
  // one long value puts every label of the section's cards over its value in a narrow side bar (home.css), so a
  // card's values never zigzag between beside their label and under it, nor one card from the next
  const stack = s.cards.some((c) => c.lines.some((l) => l.k && size(l) > (l.mono ? 26 : 40)));
  for (const c of s.cards) sec.appendChild(drawCard(c, stack));
  return sec;
}

/** A line's longest row, as drawn: of files, the longest one shown. */
const size = (l: Line) => Math.max(...(l.paths ? l.paths.map(short) : l.v.split("\n")).map((x) => x.length));

function drawCard(c: Card, stack: boolean): HTMLElement {
  const card = el("article", `card tone-${c.tone}`);
  if (c.tag) el("div", "c-tag", c.tag, card); // what it is, in its state's colour, above what it is called
  // Remove is a small × in the corner, never the biggest thing on a card about work to come (its host asks first)
  for (const b of c.buttons.filter((x) => x.act === "drop")) {
    const x = button({ ...b, label: "×", title: b.title ? `${b.label}: ${b.title}` : b.label }, card);
    x.classList.add("remove");
    x.setAttribute("aria-label", b.label);
  }
  // a task not started says its files and check short: its title is the way to the whole, in the graph's pane
  if (c.task) button({ label: c.title, act: "showGraph", id: c.task, title: "open it on the graph: its files and check in full" }, card).classList.add("c-title");
  else el("div", "c-title", c.title, card);
  if (c.lines.length) {
    const dl = el("dl", stack ? "c-lines stack" : "c-lines", undefined, card);
    for (const l of c.lines) {
      const r = el("div", `c-line${l.warn ? " warn" : ""}${l.k ? "" : " wide"}${l.short === undefined ? "" : " run"}`, undefined, dl);
      if (l.k) {
        const dt = el("dt", "", l.short === undefined ? l.k : undefined, r);
        if (l.short !== undefined) el("span", "long", l.k, dt); // the label, or its short form: home.css shows one
        const ic = /^\$\((.+)\)$/.exec(l.short ?? "")?.[1]; // `$(file)`: the codicon, as the graph's card draws it
        if (l.short) icon(ic && ICONS[ic], el("span", "short", ic ? undefined : l.short, dt), l.k).append("\u00a0"); // held to its value: no icon alone at a line's end
      }
      const dd = el("dd", l.mono ? "mono" : "", undefined, r);
      if (l.hover) dd.title = l.hover;
      if (l.paths) for (const p of l.paths) path(p, dd);
      else for (const v of l.v.split("\n")) {
        const row = el("span", "row", undefined, dd);
        if (l.mono) code(v, row);
        else row.textContent = v;
      }
    }
  }
  const acts = c.buttons.filter((x) => x.act !== "drop");
  const picks = c.tone === "question" ? acts.filter((b) => b.arg !== undefined) : []; // a question's options: a list to pick from
  const rest = acts.filter((b) => !picks.includes(b));
  // outlined buttons only beside a filled one: with none to lead, the acts are links that wrap as a line of text
  for (const [bs, cls] of [[picks, "c-acts choices"], [rest, rest.some((b) => b.main) ? "c-acts" : "c-acts links"]] as const) {
    if (!bs.length) continue;
    const row = el("div", cls, undefined, card);
    for (const b of bs) button(b, row);
  }
  return card;
}

/** A file as Home shows it: deeper than two folders, its last folder and its name (`…/impl/Recipe.java`), so
 *  every row of a card starts the same way and a folder is never cut inside its name. */
const short = (p: string) => { const d = p.split("/"); return d.length > 3 ? `…/${d.slice(-2).join("/")}` : p; };

/** A file on a line of its own, its folder dim and the whole path on hover. It breaks as a command does: after
 *  a slash, after a long name's dots, and mid-word only when nothing else fits. */
function path(p: string, parent: HTMLElement) {
  const row = el("span", "row", undefined, parent);
  row.title = p;
  const s = short(p), cut = s.lastIndexOf("/") + 1;
  if (cut) code(s.slice(0, cut), el("span", "dir", undefined, row));
  row.append(document.createElement("wbr"));
  code(s.slice(cut), row);
}

/** A command, breakable where it reads as a seam: at its spaces, after a slash, and after the dots or before the
 *  humps of a long dotted, snake_case or camelCase name (`app.cookyourbooks.services.impl.RecipeLookupServiceImplTest`),
 *  never before a file's extension (`Impl.java`, not `Impl.` and `java`). <wbr>, so a copied command is the
 *  command; and a short piece with a hyphen held whole, as the browser would break `--tests` after its dashes. */
function code(v: string, parent: HTMLElement) {
  for (const w of v.split(/(\s+)/)) {
    w.split(w.length >= 16 ? /(?<=[/_])|(?<=\.)(?![A-Za-z]{1,5}\W*$)|(?<=[a-z0-9])(?=[A-Z])/ : /(?<=\/)/).forEach((part, i) => {
      if (i) parent.append(document.createElement("wbr"));
      if (part.length < 24 && part.includes("-")) el("span", "nb", part, parent);
      else parent.append(part);
    });
  }
}

/** Everything that is not a plan to show: reading, no folder, no graphene, a folder to set up, an error. */
function drawScreen(m: Model) {
  screen.replaceChildren();
  const k = m.status.kind;
  const acts = () => el("div", "acts", undefined, screen);
  if (k === "reading") { el("p", "dim", "Reading the plan…", screen); return; }
  if (k === "nofolder") {
    el("h2", "", "Open a folder to start", screen);
    el("p", "", "Graphene works in one repository at a time.", screen);
    button({ label: "Open Folder", act: "openFolder", main: true }, acts());
    return;
  }
  if (k === "missing") {
    el("h2", "", "Graphene is not installed", screen);
    el("p", "", "This extension drives the graphene command. Install it once with uv, or set graphene.path in Settings if it is "
      + "somewhere else.", screen);
    // no demo here: it is the graphene command too, the one that is missing
    button({ label: "Install Graphene", act: "install", main: true }, acts());
    return;
  }
  if (k === "uninitialised") return drawSetUp(m);
  el("h2", "", "Graphene could not read the plan", screen);
  el("p", "bad", m.status.text, screen);
  button({ label: "Try again", act: "refresh", main: true }, acts());
}

function drawSetUp(m: Model) {
  el("h2", "", "Set up Graphene in this folder", screen);
  el("p", "", `${WHAT} ${HOW}`, screen);
  const review = () => saved.review ?? true;
  const tick = toggle("approve", "Ask me to approve each finished task before it lands (recommended)", screen, (on) => {
    remember({ review: on });
    tick.setAttribute("aria-checked", String(on)); // the page's own until a pick: no host to answer
  });
  tick.setAttribute("aria-checked", String(review()));
  el("p", "strong", "Who should plan and do the work?", screen);
  const picks = el("div", "picks", undefined, screen);
  for (const w of WHO) {
    const b = el("button", "pick", undefined, picks);
    el("span", "pick-name", w.label, b);
    el("span", "pick-note", w.note, b);
    b.disabled = Boolean(m.busy);
    b.addEventListener("click", () => send("setup", { arg: w.word, flag: review() }));
  }
  // what one click writes and records, said before it (`graphene init` installs both tools' hooks either way)
  const writes = el("p", "writes", "Either choice adds hooks to ", screen);
  el("span", "mono", ".claude/settings.local.json", writes);
  writes.append(" and ");
  el("span", "mono", ".codex/hooks.json", writes);
  writes.append("; each agent session is recorded on this machine only. ");
  el("span", "mono", "graphene init --remove", writes);
  writes.append(" takes them out.");
  if (m.busy) el("p", "busy", m.busy, screen);
  if (m.last.lines.length || m.last.key) drawSaid(el("div", "said", undefined, screen), m.last);
  const foot = el("div", "foot", undefined, screen);
  button({ label: "Watch the demo first", act: "demo" }, foot); // a link, as on Home's foot
  if (m.sessions) el("button", "quiet", "Back to sessions", foot).addEventListener("click", () => send("strict", { flag: false }));
}

/** How long ago, in a word: `now`, `4 min ago`, `3 h ago`, `2 d ago`. */
const ago = (iso: string): string => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return !(s >= 60) ? "now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};

type Sessions = { type: "sessions"; folder: boolean; sessions: { id: string; agent: string; title: string; status: string; file: string; last: string; error: string }[];
                  runs?: { id: string; goal: string; note: string }[] };

/** Home in a folder with no plan: its Claude Code and Codex sessions, the ones at work first; a click opens one
 *  as a graph. */
function drawSessions(m: Sessions) {
  work.hidden = banner.hidden = older.hidden = true;
  screen.hidden = false;
  screen.replaceChildren();
  if (!m.folder) {
    el("h2", "", "Open a folder to start", screen);
    el("p", "", "Graphene draws the Claude Code and Codex sessions of the folder you open.", screen);
    button({ label: "Open Folder", act: "openFolder", main: true }, el("div", "acts", undefined, screen));
    return;
  }
  // a run: a goal Claude Code plans into steps, drawn as a graph; nothing starts until Run
  button({ label: "New run…", act: "newRun", main: true, title: "A goal, planned into steps by Claude Code in this folder: nothing starts until you press Run" }, el("div", "acts new-run", undefined, screen));
  if (m.runs?.length) {
    el("h2", "", "Runs", screen);
    const runs = el("div", "picks runs", undefined, screen);
    for (const r of m.runs) {
      const b = el("button", "pick run", undefined, runs);
      el("span", "pick-name", r.goal, b);
      el("span", "pick-note", r.note, b);
      b.title = "open this run as a graph";
      b.addEventListener("click", () => send("showRun", { arg: r.id }));
    }
  }
  el("h2", "", "Sessions", screen);
  if (!m.sessions.length) el("p", "", "Start Claude Code or Codex in this folder, the way you always do: its work appears as a graph.", screen);
  const rank = (st: string) => (st === "needs you" ? 0 : st === "working" ? 1 : 2);
  const picks = el("div", "picks sessions", undefined, screen);
  for (const x of [...m.sessions].sort((a, b) => rank(a.status) - rank(b.status))) {
    const b = el("button", `pick session ${x.status.replace(" ", "-")}`, undefined, picks);
    el("span", "pick-name", x.title, b);
    el("span", "pick-note", x.error || `${x.agent === "codex" ? "Codex" : "Claude Code"} · ${x.status} · ${ago(x.last)}`, b);
    b.title = "open this session as a graph";
    b.addEventListener("click", () => send("showGraph", { arg: x.file }));
  }
  // strict mode is opt-in: one quiet line, and nobody passes through it to see a graph
  const strict = el("button", "quiet strict", "Strict mode…", el("div", "foot", undefined, screen));
  strict.title = "Graphene as it was: your agent proposes a plan first, each task has its files and its check. It needs the graphene command, and adds hooks to this folder.";
  strict.addEventListener("click", () => send("strict", { flag: true }));
}

window.addEventListener("message", (e: MessageEvent<Model | Sessions>) => {
  const m = e.data;
  if (m?.type === "sessions") return drawSessions(m);
  if (!m || m.type !== "home") return;
  model = m;
  older.replaceChildren();
  if (m.older) { el("div", "", m.older, older); button({ label: "Upgrade Graphene", act: "install", main: true }, older); }
  older.hidden = !m.older;
  render(m);
});
wearInk(); // a filled button's words in a colour that reads on it (ink.ts)
api.postMessage({ type: "ready" });
