// A real session's page in headless Chrome, with what its person typed taken out before anything is drawn.
//
//   node --experimental-strip-types dev/process/runs/real.mjs CHECKOUT/editors/vscode SESSION.jsonl OUTDIR NAME
//
// Reads the session through CHECKOUT's own readers (sessions/follow.ts, snapshot.ts), redacts the snapshot,
// writes the snapshot only to a scratch folder under /tmp/gr-real-, deleted with Chrome's profile once shot, and shoots OUTDIR/NAME-full.png (1440x900)
// and OUTDIR/NAME-680.png in Cursor Dark. Run it with the old checkout for "before" and the new one for "after".
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const [ext, file, out, name] = process.argv.slice(2).map((p, i) => (i < 3 ? path.resolve(p) : p));
if (!name) throw new Error("usage: real.mjs CHECKOUT/editors/vscode SESSION.jsonl OUTDIR NAME");
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync("/tmp/gr-real-"); // the snapshot and Chrome's profile live here, never beside the pictures, and go at the end

const load = (f) => import(pathToFileURL(path.join(ext, "src", f)).href);
const { Follow } = await load("sessions/follow.ts");
const { snapshot } = await load("sessions/snapshot.ts");
const { cwdOf, head } = await load("sessions/find.ts");

const cwd = cwdOf(await head(file));
const f = new Follow({ agent: "claude", file, id: path.basename(file, ".jsonl"), cwd, mtime: 0, size: 1 });
await f.read();
const state = snapshot([f.model], Date.now());

const MINE = "a request of Alex's", TITLE = "a session of Alex's";
let n = 0;
for (const t of state.tasks) {
  const k = t.card?.kind;
  if (k !== "request" && k !== "earlier") continue;
  n++;
  Object.assign(t, { title: MINE, full: "", note: "", tail: [] });
  if (t.card) { t.card.note = ""; t.card.tail = []; if (t.card.sent) t.card.sent.prompt = ""; }
}
state.asked = state.asked ? TITLE : "";
state.goal = state.goal ? TITLE : "";
for (const g of state.goals ?? []) g.title = TITLE;
for (const s of state.sessions ?? []) s.title = TITLE;
state.news = [];
// paths lose their /Users/<name>/ prefix, wherever they stand
const text = JSON.stringify(state).replace(/\/Users\/[^/"\\\s]+\//g, "");
const json = path.join(scratch, `${name}.json`);
writeFileSync(json, text);
console.log(`${name}: ${state.tasks.length} cards, ${n} redacted`);

const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
try {
  for (const [tag, w] of [["full", 1440], ["680", 680]]) {
    const png = path.join(out, `${name}-${tag}.png`);
    execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", "--allow-file-access-from-files", "--force-prefers-reduced-motion", // a still: cards stand where their lines already are, no glide caught halfway
      `--user-data-dir=${path.join(scratch, "profile")}`, "--virtual-time-budget=4000", `--window-size=${w},900`, `--screenshot=${png}`,
      `file://${path.join(ext, "media", "preview.html")}?state=${pathToFileURL(json).href}&theme=cursor`], { stdio: "ignore" });
    console.log(png);
  }
} finally { rmSync(scratch, { recursive: true, force: true }); } // the redacted snapshot too: nothing of the session is left behind
