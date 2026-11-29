// A session's or a run's page in a short, narrow tab (dev/process/runs/short): what changed there is held to that
// page in a tab under 700 px; wide tabs and strict mode's pages draw as before. These read the page's source, which
// has no DOM to run under node; each was seen in the preview page in headless Chrome.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../src/graph/main.ts", import.meta.url), "utf8");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

test("a page laid downward in a tab wider than a narrow one opens on the card in hand only, at its own size, as it did", () => {
  const down = between(main, "function opening(", "const page = Boolean(s.sessions || s.runInfo);\n  // a session's");
  assert.match(down, /const near = page && narrow\(\);/);
  assert.match(down, /!near \? \(selected && full\.lay\.boxes\[selected\] \? selected : undefined\) : \[selected, \.\.\.wantYou\(\)/, "the card that needs you, at work or not done only in a narrow tab");
  assert.match(down, /k1 = near \? downAt\(/, "drawn smaller or as compact cards only there");
});

test("the legend goes under 260 px of canvas only in a narrow tab: a wide tab with a panel under it keeps its dots", () => {
  assert.match(between(main, "function legendRow(", "\n}\n"), /\(dots && narrow\(\) && \$\("canvas"\)\.clientHeight < 260\)/);
});

const css = readFileSync(new URL("../media/graph.css", import.meta.url), "utf8");
const PAGE = ':is(body[data-source="sessions"], body[data-run])';
const narrowBlock = between(css, "@media (max-width: 700px) {\n  #details", "\n}\n");

test("strict mode's pane under a narrow tab's canvas keeps its 55% and its canvas no floor: the half and the 128 px are a session's or a run's page's", () => {
  assert.match(narrowBlock, /\n  #details \{ width: auto; max-height: 55%;/);
  assert.ok(narrowBlock.includes(`${PAGE} #canvas { min-height: 128px; }`));
  assert.ok(narrowBlock.includes(`${PAGE} #details { max-height: 50%; }`));
  assert.doesNotMatch(narrowBlock, /\n  #canvas \{ min-height/);
});

test("in a short narrow tab the fade over the pane's acts goes only on a session's or a run's page: strict mode's pane keeps it", () => {
  const short = between(css, "@media (max-width: 700px) and (max-height: 480px) {", "\n");
  assert.ok(short.includes(`${PAGE} #details .d-acts::before { display: none; }`), short);
});

test("fit all on a session's or a run's page holds through the live page's redraws until a pan, a zoom or the pane ends it", () => {
  const refit = between(main, "function refit()", "\n}\n");
  assert.match(refit, /if \(!\(state\?\.sessions \|\| state\?\.runInfo\)\) fitAll = false;/, "strict mode's fit all is one drawing, as it was");
  assert.match(between(main, "function graph(", "let opened"), /if \(!free \|\| paneMoved\) fitAll = false;/);
});
