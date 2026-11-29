// The page in a short, narrow tab: four scenes of the preview page at four window sizes, in Cursor Dark.
//
//   node dev/process/runs/short/shoot.mjs CHECKOUT/editors/vscode OUTDIR [TAG]
//
// Run `npm run build` in CHECKOUT/editors/vscode first: the preview reads the built page. The session with
// eight agents is the hand-made agents fixture with its three subagents copied to eight, written to a temp
// folder under /tmp/gr-short-, deleted once the pictures are shot. Shoots OUTDIR/TAG-<scene>-<w>x<h>.png.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const [ext, out, tag = "shot"] = process.argv.slice(2).map((p, i) => (i < 2 ? path.resolve(p) : p));
if (!out) throw new Error("usage: shoot.mjs CHECKOUT/editors/vscode OUTDIR [TAG]");
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync("/tmp/gr-short-"); // the eight agents and Chrome's profile, deleted at the end

// eight agents under one request: the fixture's agents, copied with new ids and titles
const fx = JSON.parse(readFileSync(path.join(ext, "test", "fixtures", "agents.json"), "utf8"));
const agents = fx.tasks.filter((t) => t.card?.kind === "subagent");
const titles = ["Review the exporter", "Review the table view", "Write the export's test", "Read the CSV writer",
  "Check the header row", "List the formats", "Time the big export", "Draft the changelog"];
fx.tasks = fx.tasks.filter((t) => t.card?.kind !== "subagent" && t.card?.kind !== "workflow");
fx.edges = [];
titles.forEach((title, i) => {
  const a = structuredClone(agents[i % agents.length]), id = `s/a${i + 1}`;
  Object.assign(a, { id, title, full: title });
  if (a.card) a.card.side = `a${i + 1}`;
  fx.tasks.push(a);
  fx.edges.push(["s/r1", id, "needs"]);
});
const eight = path.join(scratch, "eight.json");
writeFileSync(eight, JSON.stringify(fx));

const scenes = [
  ["plan", "fixture=run-plan"],
  ["run", "fixture=run-working&select=r1/s2"],
  ["review", "fixture=run-review&select=r1/check"],
  ["agents", `state=${pathToFileURL(eight).href}&select=s/a3`],
];
const sizes = [[680, 420], [680, 560], [500, 400], [680, 900]];
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
for (const [scene, q] of scenes) for (const [w, h] of sizes) {
  const png = path.join(out, `${tag}-${scene}-${w}x${h}.png`);
  execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--allow-file-access-from-files", "--force-prefers-reduced-motion",
    `--user-data-dir=${path.join(scratch, "profile")}`, "--virtual-time-budget=4000", `--window-size=${w},${h}`, `--screenshot=${png}`,
    `file://${path.join(ext, "media", "preview.html")}?${q}&theme=cursor`], { stdio: "ignore" });
  console.log(png);
}
rmSync(scratch, { recursive: true, force: true });
