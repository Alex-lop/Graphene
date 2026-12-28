// The look glitches of 29 November (dev/process/runs/edges): a badge and a pill, a region's frame in a fit, the pane's
// close button in a short tab, a region's label under the buttons. These read the page's source, which has no DOM to
// run under node; each was seen in the preview page in headless Chrome, before and after.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../src/graph/main.ts", import.meta.url), "utf8");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

test("laid downward, the step past the line stands its badge's room lower and its region's top as much higher, so the gate's pill is over the badge", () => {
  const place = between(main, "function placeAt(", "\n}\n");
  assert.match(place, /lift = here \? 0 : awayLift\(s, lv\)/);
  assert.match(place, /lay\.height \+ AWAY_TOP \+ lift\)/, "the step, under its badge");
  assert.match(place, /lay\.height \+= AWAY_TOP \+ lift \+ tall \+ 24/, "and the page as much taller");
  assert.match(between(main, "function away(", "\n}\n"), /Math\.min\(\.\.\.ys\) - awayLift\(s, level\) - AWAY_TOP \+ 8/, "the region's top, where the pill sits, over the badge");
});

test("a step past the line is as tall as what it holds, as the plan's own cards are: its check's chip is in its frame", () => {
  const place = between(main, "function placeAt(", "\n}\n");
  assert.match(place, /hs = leaving\.map\(\(t\) => cellH\(s, t, lv\)\)/, "measured, not the level's own height");
  assert.match(place, /w: d\.w, h: hs\[i\]!,/, "and its box is that tall");
  assert.match(between(main, "function boxes(", "\n}\n"), /h: cellH\(s, t, lv\)/, "by the one measure the plan's cards have");
});

const css = readFileSync(new URL("../media/graph.css", import.meta.url), "utf8");

test("in a narrow tab 320 px tall or less the pane's head stays at its top over everything and its acts come after its body, so its × is never under them", () => {
  const short = between(css, "@media (max-width: 700px) and (max-height: 320px) {", "\n}\n");
  const PAGE = ':is(body[data-source="sessions"], body[data-run])';
  assert.ok(short.includes(`${PAGE} #details .d-head { position: sticky; top: 0; z-index: 2;`), "the head, and its ×, at the pane's top");
  assert.ok(short.includes(`${PAGE} #details .d-acts { position: static; }`), "the acts a scroll down, not stuck over the head");
  assert.ok(short.includes(`${PAGE} #details { min-height: 44px; }`), "the head's first line, however short the tab");
  assert.ok(short.includes(`${PAGE} #canvas { min-height: min(84px, calc(100% - 44px)); }`), "the canvas's 84 px giving way to it where both do not fit");
  assert.ok(!/\n {2}#details/.test(short), "strict mode's pane as it was");
});

test("where the page placed itself a region's label half under the zoom's buttons or the legend is not shown (zoom.ts labelOff); after a person's own pan every label shows", () => {
  const whole = between(main, "function labelsWhole(", "\n}\n");
  assert.match(whole, /if \(moved \|\| !canvasCard\) \{ t\.classList\.remove\("off"\); continue; \}/, "a person's own pan or zoom, or strict mode's page: shown");
  assert.match(whole, /\$\("zoom"\), \$\("legend"\), \$\("minimap"\)/, "the buttons, the legend and the minimap cover it");
  assert.match(whole, /labelOff\(/, "decided by labelOff, which a cut at the canvas's side does not hide");
  assert.match(between(main, "function applyZoom(", "\n}\n"), /labelsWhole\(\);/, "each time the view is placed");
  assert.match(css, /\.region-label\.off \{ visibility: hidden; \}/, "hidden, still in the page for a reader of its words");
});
