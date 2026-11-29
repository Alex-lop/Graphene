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
