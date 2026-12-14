import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { curve, curveHits, layout, lineUnder, modeFor, order, ranks, rounded, route, routeDown, spread, step, trunk, type Edge } from "../src/layout.ts";
import { parseState } from "../src/state.ts";
import { cutWhole } from "../src/graph/marks.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8");

test("a rank is the longest chain of needs before a task", () => {
  const r = ranks(["a", "b", "c", "d"], [["a", "b"], ["b", "c"], ["a", "c"], ["d", "c"]]);
  assert.deepEqual(r, { a: 0, b: 1, c: 2, d: 0 });
});

test("an edge that closes a cycle counts for nothing, and an edge to a stranger is ignored", () => {
  const r = ranks(["a", "b"], [["a", "b"], ["b", "a"], ["a", "zz"]]);
  assert.deepEqual(r, { a: 0, b: 1 });
});

test("the goal is pinned to the last rank, alone, at the right", () => {
  const lay = layout([{ id: "a", band: "" }, { id: "b", band: "" }, { id: " goal", band: "" }],
                     [["a", "b"], ["b", " goal"]], { goal: " goal" });
  assert.equal(lay.ranks, 3);
  assert.equal(lay.boxes[" goal"]!.rank, 2);
  assert.ok(lay.boxes[" goal"]!.x > lay.boxes.b!.x && lay.boxes.b!.x > lay.boxes.a!.x);
});

test("barycentre ordering puts a task beside what it waits on", () => {
  // c (waits on b) is listed before d (waits on a); after ordering d sits with a, c with b
  const ids = ["a", "b", "c", "d"];
  const edges: [string, string][] = [["b", "c"], ["a", "d"]];
  const cols = order(ids, edges, ranks(ids, edges));
  assert.deepEqual(cols, [["a", "b"], ["d", "c"]]);
});

test("boxes never overlap, and a sub-goal's boxes stay inside its band", () => {
  const s = parseState(fixture("running"));
  const boxes = s.tasks.map((t) => ({ id: t.id, band: t.parent ?? "", h: t.forks.length ? 46 + 18 * t.forks.length : 46 }));
  boxes.push({ id: " goal", band: "", h: 60 });
  const lay = layout(boxes, [...s.edges.map(([a, b]) => [a, b] as [string, string]), ["ship", " goal"], ["logs", " goal"]], { goal: " goal" });
  const all = Object.values(lay.boxes);
  for (const p of all) for (const q of all) {
    if (p.id === q.id) continue;
    const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
    assert.ok(apart, `${p.id} overlaps ${q.id}`);
  }
  for (const band of lay.bands) {
    for (const p of all.filter((b) => b.band === band.id && b.id !== " goal")) { // the goal spans the bands
      assert.ok(p.y >= band.y0 && p.y + p.h <= band.y1, `${p.id} leaves band ${band.id}`);
    }
  }
  assert.deepEqual(lay.bands.map((b) => b.id), ["words", "routes", "api", ""]);
  assert.ok(lay.width > 0 && lay.height > 0);
  // ranks follow the needs: hello 0, bye/greet 1, farewell/docs 2, ship 3, goal 4
  assert.equal(lay.boxes.hello!.rank, 0);
  assert.equal(lay.boxes.ship!.rank, 3);
  assert.equal(lay.boxes[" goal"]!.rank, 4);
});

test("a plan with no edges still lays out, one column", () => {
  const lay = layout([{ id: "a", band: "" }, { id: "b", band: "" }], []);
  assert.equal(lay.ranks, 1);
  assert.notEqual(lay.boxes.a!.y, lay.boxes.b!.y);
  assert.deepEqual(layout([], []).boxes, {});
});

test("arrow keys move to the nearest box in the next rank, or the next by height in this one", () => {
  const s = parseState(fixture("running"));
  const lay = layout(s.tasks.map((t) => ({ id: t.id, band: t.parent ?? "" })), s.edges.map(([a, b]) => [a, b]));
  assert.equal(step(lay, "hello", "right"), lay.boxes.bye!.y < lay.boxes.greet!.y ? "bye" : "greet");
  assert.equal(step(lay, "hello", "left"), null);
  const col1 = ["bye", "greet"].sort((p, q) => lay.boxes[p]!.y - lay.boxes[q]!.y);
  assert.equal(step(lay, col1[0]!, "down"), col1[1]);
  assert.equal(step(lay, col1[1]!, "up"), col1[0]);
  assert.equal(step(lay, "nobody", "up"), null);
});

test("a narrow canvas lays the graph downward, a wide one across", () => {
  assert.equal(modeFor(320), "down");
  assert.equal(modeFor(400), "down");
  assert.equal(modeFor(559), "down");
  assert.equal(modeFor(560), "across");
  assert.equal(modeFor(1280), "across");
});

test("downward: waves are rows top to bottom, a row wraps at the width, the goal is last and centred", () => {
  const s = parseState(fixture("running"));
  const boxes = s.tasks.map((t) => ({ id: t.id, band: t.parent ?? "", w: 184, h: t.forks.length ? 48 + 20 * t.forks.length + 6 : 48 }));
  boxes.push({ id: " goal", band: "", w: 200, h: 66 });
  const edges: [string, string][] = [...s.edges.map(([a, b]) => [a, b] as [string, string]), ["ship", " goal"], ["logs", " goal"]];
  const lay = layout(boxes, edges, { goal: " goal", boxW: 184, boxH: 48, down: true, width: 320 });
  assert.equal(lay.down, true);
  assert.deepEqual(lay.bands, []); // no regions when narrow
  const all = Object.values(lay.boxes);
  // every box fits inside the width, and none overlaps another
  for (const p of all) assert.ok(p.x >= 16 && p.x + p.w <= 320, `${p.id} leaves the width`);
  for (const p of all) for (const q of all) {
    if (p.id === q.id) continue;
    const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
    assert.ok(apart, `${p.id} overlaps ${q.id}`);
  }
  // a later wave is lower: hello (0) above bye and greet (1), above ship (3), above the goal
  assert.ok(lay.boxes.hello!.y < lay.boxes.bye!.y && lay.boxes.bye!.y < lay.boxes.ship!.y && lay.boxes.ship!.y < lay.boxes[" goal"]!.y);
  // two boxes in one wave wrap under each other at 320, side by side at 600
  assert.notEqual(lay.boxes.bye!.y, lay.boxes.greet!.y);
  const wide = layout(boxes, edges, { goal: " goal", boxW: 184, boxH: 48, down: true, width: 600 });
  assert.equal(wide.boxes.bye!.y, wide.boxes.greet!.y);
  // each row in the middle of the width, as a column of cards down a page is: none left at the side
  for (const y of new Set(Object.values(wide.boxes).map((p) => p.y))) {
    const row = Object.values(wide.boxes).filter((p) => p.y === y);
    const left = Math.min(...row.map((p) => p.x)), right = Math.max(...row.map((p) => p.x + p.w));
    assert.ok(Math.abs(left - (600 - right)) <= 1, `the row at ${y} stands at the side`);
  }
  assert.equal(lay.boxes[" goal"]!.x, (320 - 200) / 2);
  assert.equal(lay.width, 320);
  assert.ok(lay.height > lay.boxes[" goal"]!.y + 66);
});

test("downward, a line runs in the gaps between rows, a wave's wrapped rows too: through no box but its two ends", () => {
  // four at once wrap two to a row at 680, one of them taller (its attempts) than the card beside it
  const boxes = [{ id: "a", band: "" }, { id: "b", band: "", h: 200 }, { id: "c", band: "" }, { id: "d", band: "" }, { id: "e", band: "" }, { id: "f", band: "" }, { id: "g", band: "" }];
  const edges: Edge[] = [["a", "e"], ["a", "f"], ["b", "e"], ["c", "f"], ["d", "e"], ["d", "f"], ["e", "g"], ["f", "g"]];
  const lay = layout(boxes, edges, { goal: "g", boxW: 200, boxH: 116, down: true, width: 680 });
  assert.notEqual(lay.boxes.a!.y, lay.boxes.c!.y, "the wave wraps");
  const all = Object.values(lay.boxes);
  for (const [a, b] of edges) {
    const p = lay.boxes[a]!, q = lay.boxes[b]!, pts = routeDown(lay, p, p.x + p.w / 2, q, q.x + q.w / 2, all);
    pts.slice(1).forEach(([x2, y2], i) => {
      const [x1, y1] = pts[i]!;
      for (const r of all.filter((r) => r !== p && r !== q)) {
        const inX = Math.max(Math.min(x1, x2), r.x + 1) <= Math.min(Math.max(x1, x2), r.x + r.w - 1);
        const inY = Math.max(Math.min(y1, y2), r.y + 1) <= Math.min(Math.max(y1, y2), r.y + r.h - 1);
        assert.ok(!(inX && inY), `${a}>${b} runs through ${r.id}`);
      }
    });
  }
  // a line out of a card shorter than its row sets out under the row: turning under its own card, it would run
  // through the taller one beside it
  const at = (id: string, x: number, y: number, h = 116) => ({ id, x, y, w: 200, h, rank: 0, band: "" });
  const rows = [at("a", 118, 16), at("b", 350, 16, 200), at("c", 582, 16), at("d", 118, 260), at("e", 350, 260), at("f", 582, 260), at("x", 118, 420)];
  const hand = { boxes: Object.fromEntries(rows.map((p) => [p.id, p])), bands: [], columns: [], width: 900, height: 552, ranks: 2, down: true };
  const out = routeDown(hand, hand.boxes.c!, 682, hand.boxes.x!, 218, rows);
  assert.ok(out.every(([, y], i) => i < 2 || y >= 216 + 8), `c>x turns inside b: ${JSON.stringify(out)}`);
});

test("downward, the arrows walk the rows: down and up across the waves, left and right along one", () => {
  const s = parseState(fixture("running"));
  const boxes = s.tasks.map((t) => ({ id: t.id, band: t.parent ?? "" }));
  const lay = layout(boxes, s.edges.map(([a, b]) => [a, b]), { down: true, width: 600 });
  const first = step(lay, "hello", "down");
  assert.ok(first === "bye" || first === "greet");
  assert.equal(step(lay, "hello", "up"), null);
  const row1 = ["bye", "greet"].sort((p, q) => lay.boxes[p]!.x - lay.boxes[q]!.x);
  assert.equal(step(lay, row1[0]!, "right"), row1[1]);
  assert.equal(step(lay, row1[1]!, "left"), row1[0]);
  assert.equal(step(lay, row1[0]!, "up"), "hello");
});

test("a sub-goal's loose tasks stand side by side past `stack`, row by row; tied ones keep one column, and a nameless band's unless asked", () => {
  const five = ["a", "b", "c", "d", "e"].map((id) => ({ id, band: "s" }));
  const lay = layout([...five, { id: "g", band: "" }], five.map((b) => [b.id, "g"] as Edge), { goal: "g", boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 3 });
  const at = (id: string) => [lay.boxes[id]!.x, lay.boxes[id]!.y];
  assert.deepEqual(five.map((b) => at(b.id)), [[0, 0], [120, 0], [0, 50], [120, 50], [0, 100]], "two side by side, three rows");
  assert.ok(five.every((b) => lay.boxes[b.id]!.rank === 0), "one rank still: nothing waits on another");
  assert.equal(lay.boxes.g!.x, 240, "the goal past both");
  // the arrows: across the row first, then on to the goal; down the column, the one in line
  assert.equal(step(lay, "a", "right"), "b");
  assert.equal(step(lay, "b", "right"), "g");
  assert.equal(step(lay, "b", "left"), "a");
  assert.equal(step(lay, "b", "down"), "d");
  assert.equal(step(lay, "c", "up"), "a");
  // a task that waits on another, or one in no sub-goal, keeps the column
  const tied = layout(five, [["a", "b"]], { boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 3 });
  assert.deepEqual(["c", "d", "e"].map((id) => tied.boxes[id]!.x), [0, 0, 0]);
  const loose = layout(five.map((b) => ({ ...b, band: "" })), [], { boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 3 });
  assert.ok(Object.values(loose.boxes).every((p) => p.x === 0));
  // a plan with no sub-goals in a canvas wider than tall: its loose tasks a block, not a tower in the middle
  const block = layout(five.map((b) => ({ ...b, band: "" })), [], { boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 3, stackAll: true });
  assert.deepEqual(five.map((b) => block.boxes[b.id]!.x), [0, 120, 0, 120, 0]);
  // and two to four of them one row (the graph's `place`, at `stack: 1`), not a narrow tower of three
  const row = layout(five.slice(0, 3).map((b) => ({ ...b, band: "" })), [], { boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 1, stackAll: true });
  assert.deepEqual(["a", "b", "c"].map((id) => [row.boxes[id]!.x, row.boxes[id]!.y]), [[0, 0], [120, 0], [240, 0]]);
  // as the three of one sub-goal (the planner's, which says the goal again) do, their lines still one trunk to the goal
  const one = layout([...five.slice(0, 3), { id: "g", band: "" }], five.slice(0, 3).map((b) => [b.id, "g"] as Edge), { goal: "g", boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 1 });
  assert.deepEqual(["a", "b", "c"].map((id) => [one.boxes[id]!.x, one.boxes[id]!.y - one.boxes.a!.y]), [[0, 0], [120, 0], [240, 0]]);
  assert.ok(Object.values(layout(five, [], { boxW: 100, boxH: 40, padX: 0 }).boxes).every((p) => p.x === 0), "unset, a rank is one column");
  // a band with nothing past that rank stands in the next ranks' columns, so another band's rank 1 is not pushed
  // a card further out, leaving a hole
  const two = layout([...five.slice(0, 4), { id: "x", band: "t" }, { id: "y", band: "t" }], [["x", "y"]], { boxW: 100, boxH: 40, gapX: 20, gapY: 10, padX: 0, padY: 0, stack: 3 });
  assert.deepEqual(two.columns, [0, 120]);
  assert.deepEqual(["a", "b", "x", "y"].map((id) => two.boxes[id]!.x), [0, 120, 0, 120]);
  assert.equal(two.boxes.b!.rank, 0, "still the rank it is");
});

test("an edge across is square and in the gaps: along, down the gap before its target, in; round what is in its way", () => {
  // the next column: along its own height to the middle of the gap, down it, in at the target's height
  assert.deepEqual(route(100, 50, 132, 150, 32, 16, []), [[100, 50], [116, 50], [116, 150], [132, 150]]);
  // a column skipped, a box in the way at the source's height: down the first gap and along the target's
  const skip = [{ x: 132, y: 30, w: 100, h: 40 }];
  assert.deepEqual(route(100, 50, 264, 150, 32, 16, skip), [[100, 50], [116, 50], [116, 150], [264, 150]]);
  // in the way at both heights: along the row gap under the box in the way, which has room round it
  const both = [{ x: 132, y: 30, w: 100, h: 40 }, { x: 132, y: 86, w: 100, h: 200 }];
  const r = route(100, 50, 264, 50, 32, 16, both.slice(0, 1));
  assert.equal(r.length, 6);
  assert.ok(r[2]![1] === 30 - 14 || r[2]![1] === 70 + 14, `around the box with room: ${r[2]![1]}`);
  // boxes one over another 16 apart: the line takes the middle of their gap, never a box's border
  const tight = route(100, 50, 264, 50, 32, 16, both);
  assert.equal(tight[2]![1], 16, "over the box in the way, where there is room");
  assert.equal(route(100, 50, 264, 50, 32, 16, [...both, { x: 132, y: -100, w: 100, h: 116 }])[2]![1], 78, "else the middle of the row gap");
  // a box not in a later column is joined straight
  assert.deepEqual(route(300, 50, 132, 150, 32, 16, []), [[300, 50], [132, 150]]);
  // round a box in a one-row band, under its header: 14 under the box would run 6 px along the band's foot (a thin
  // block 8 under the box), so the line goes 14 under the band
  const band = [{ x: 0, y: 0, w: 400, h: 28 }, { x: 132, y: 30, w: 100, h: 40 }];
  assert.equal(route(100, 50, 264, 50, 32, 16, band)[2]![1], 84);
  assert.equal(route(100, 50, 264, 50, 32, 16, [...band, { x: 0, y: 77, w: 400, h: 2 }])[2]![1], 93);
  // drawn with each corner rounded, never wider than half a leg
  assert.equal(rounded([[0, 0], [16, 0], [16, 100], [32, 100]]), "M0,0 L8,0 Q16,0 16,8 L16,92 Q16,100 24,100 L32,100");
  assert.equal(rounded([[0, 0], [16, 0], [16, 4], [32, 4]]), "M0,0 L14,0 Q16,0 16,2 L16,2 Q16,4 18,4 L32,4");
});

test("a line inside a sub-goal past a card on its last row goes round it under it, inside the band: the band has the room", () => {
  const three = ["a", "b", "c"].map((id) => ({ id, band: "s" }));
  const chain: Edge[] = [["a", "b"], ["b", "c"]], o = { boxW: 100, boxH: 40, gapX: 32, gapY: 12, labelH: 20 };
  const plain = layout(three, chain, o), skip = layout(three, [...chain, ["a", "c"]], o);
  const band = skip.bands.find((b) => b.id === "s")!, b = skip.boxes.b!;
  assert.ok(band.y1 - band.y0 > plain.bands[0]!.y1 - plain.bands[0]!.y0, "no room was made");
  // what the graph routes it round: each box, the band's header row, and its foot, which a line is never drawn along
  const pts = route(skip.boxes.a!.x + 100, skip.boxes.a!.y + 20, skip.boxes.c!.x, skip.boxes.c!.y + 20, 32, 12,
                    [...Object.values(skip.boxes), { x: 0, y: band.y0, w: 500, h: 20 }, { x: 0, y: band.y1 - 1, w: 500, h: 2 }]);
  const low = Math.max(...pts.map(([, y]) => y));
  assert.ok(low > b.y + b.h && low < band.y1, `the line at ${low} is not inside the band's foot (${b.y + b.h} to ${band.y1})`);
});

test("lines into two cards never share a trunk where they meet: the one going further down stands left; one card's lines share its own", () => {
  // the running plan: bye (50) into farewell (150), and greet (150, beside farewell) into README (250), one gap
  const toFarewell = route(100, 50, 132, 150, 32, 16, []), toReadme = route(100, 150, 132, 250, 32, 16, []);
  assert.equal(toFarewell[1]![0], toReadme[1]![0], "routed alone, they turn at the same x: greet's line seems to run on into farewell");
  const alsoReadme = route(100, 50, 132, 250, 32, 16, []), far = route(100, 600, 132, 700, 32, 16, []);
  const [f, r, also, away] = spread([toFarewell, toReadme, alsoReadme, far], 12);
  assert.ok(r![1]![0] < f![1]![0] && f![1]![0] - r![1]![0] === 6, "6 px apart, README's left");
  assert.deepEqual([r![1]![0], r![2]![0]], [also![1]![0], also![2]![0]], "README's lines share its trunk");
  assert.equal(away![1]![0], 116, "a trunk with none beside it keeps the gap's middle");
  assert.deepEqual([f![0], f![3]], [toFarewell[0], toFarewell[3]], "the ports do not move");
  // lines out of one card into several: one trunk, the card's own, branching into each, not one a card side by side
  const fan = spread([route(100, 150, 132, 50, 32, 16, []), route(100, 150, 132, 150, 32, 16, []), route(100, 150, 132, 250, 32, 16, [])], 12);
  assert.equal(new Set(fan.flatMap((p) => p.length > 2 ? [p[1]![0]] : [])).size, 1);
  // more trunks than room: closer together, inside it
  const many = spread([0, 1, 2, 3].map((i) => route(100, 50 + i * 10, 132, 400 - i * 10, 32, 16, [])), 12).map((p) => p[1]![0]);
  assert.ok(Math.max(...many) - Math.min(...many) <= 12 && new Set(many).size === 4);
});

test("an edge is one curve, port to port: it leaves a card level and arrives level, across or downward", () => {
  // across: out of the right side at (200, 47), into the next card's left at (234, 163): level for 10 px out of the
  // port and into the next (a narrow gap and a tall drop bent the curve alone to a slant), its handles along x only
  assert.equal(curve(200, 47, 234, 163), "M200,47 H210 C234,47 200,163 224,163 H234");
  assert.equal(curve(200, 47, 215, 100), "M200,47 H205 C229,47 186,100 210,100 H215"); // a gap under 30 px: a third of it level each end
  // strict mode's pages ask for no level run and keep the curve alone, as they drew it before
  assert.equal(curve(200, 47, 234, 163, false, 0), "M200,47 C224,47 210,163 234,163");
  assert.equal(curve(100, 94, 300, 160, true, 0), "M100,94 C100,127 300,127 300,160");
  assert.equal(curve(200, 47, 500, 47), "M200,47 C350,47 350,47 500,47"); // a card two columns on: a longer, shallower curve; level, it is a straight line
  // downward: out of the foot and into the top, its handles along y
  assert.equal(curve(100, 94, 300, 160, true), "M100,94 V104 C100,127 300,127 300,150 V160");
  assert.equal(curve(100, 94, 100, 100, true), "M100,94 C100,110 100,84 100,100"); // close together it still leaves downward
  // a card behind its source: the same curve, wide enough to be seen to turn
  assert.equal(curve(500, 40, 300, 200), "M500,40 C600,40 200,200 300,200");
});

test("a curve that would pass behind a card between its two ends is found, so its line can go round instead", () => {
  const card = (x: number, y: number) => ({ x, y, w: 200, h: 116 });
  // three cards in a row: the line from the first to the third lies across the second
  assert.equal(curveHits(200, 47, 464, 47, false, [card(232, 0)]), true);
  // the card between stands a row lower: the level line clears it
  assert.equal(curveHits(200, 47, 464, 47, false, [card(232, 160)]), false);
  // a fan to the next column touches no card but its own two, which are not among the blocks
  assert.equal(curveHits(200, 47, 232, 207, false, [card(232, 0), card(0, 160)]), false);
  // laid downward: out of a foot and into a top two rows down, behind the card in the row between
  assert.equal(curveHits(100, 94, 100, 320, true, [card(0, 160)]), true);
  assert.equal(curveHits(100, 94, 332, 320, true, [card(464, 160)]), false);
  // along a card's very edge is not through it
  assert.equal(curveHits(0, 117, 500, 117, false, [card(100, 0)]), false);
});

test("centred, a pair of parallel steps stands one above the axis and one below, three with the middle on it, and a lone step on it", () => {
  const b = (id: string) => ({ id, band: "" });
  const mid = (l: ReturnType<typeof layout>, id: string) => l.boxes[id]!.y + 20;
  const pair = layout(["a", "b", "c", "d"].map(b), [["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]], { boxH: 40, port: 20, centre: true });
  assert.equal(mid(pair, "a"), pair.axis);
  assert.equal(mid(pair, "d"), pair.axis);
  assert.equal((mid(pair, "b") + mid(pair, "c")) / 2, pair.axis);
  assert.ok(mid(pair, "b") < pair.axis! && mid(pair, "c") > pair.axis!);
  const three = layout(["a", "b", "c", "d"].map(b), [["a", "b"], ["a", "c"], ["a", "d"]], { boxH: 40, port: 20, centre: true });
  assert.deepEqual(["b", "c", "d"].map((id) => mid(three, id) - three.axis!).map(Math.sign), [-1, 0, 1]);
  assert.equal(Math.min(...Object.values(three.boxes).map((p) => p.y)), 16); // the top pad, no dead third
  assert.equal(three.height, Math.max(...Object.values(three.boxes).map((p) => p.y + p.h)) + 16);
});

test("without centre, a layout is as it was: no axis, the first of a column at the top", () => {
  const lay = layout([{ id: "a", band: "" }, { id: "b", band: "" }, { id: "c", band: "" }], [["a", "b"], ["a", "c"]], { boxH: 40 });
  assert.equal(lay.axis, undefined);
  assert.equal(lay.boxes.a!.y, lay.boxes.b!.y);
});

test("a fan of more than four stands in columns of four, top to bottom, each centred on the axis", () => {
  const kids = Array.from({ length: 8 }, (_, i) => `k${i}`);
  const lay = layout([{ id: "p", band: "" }, ...kids.map((id) => ({ id, band: "" }))], kids.map((k) => ["p", k] as Edge),
                     { boxW: 100, boxH: 40, gapX: 50, port: 20, fan: 4, centre: true });
  const xs = [...new Set(kids.map((k) => lay.boxes[k]!.x))];
  assert.equal(xs.length, 2);
  assert.equal(xs[1]! - xs[0]!, 150);
  assert.deepEqual(kids.map((k) => lay.boxes[k]!.x === xs[0]), [true, true, true, true, false, false, false, false]);
  assert.equal(lay.boxes.p!.y + 20, lay.axis);
  assert.ok(kids.slice(0, 4).every((k, i, a) => i === 0 || lay.boxes[k]!.y > lay.boxes[a[i - 1]!]!.y));
  const four = layout([{ id: "p", band: "" }, ...kids.slice(0, 4).map((id) => ({ id, band: "" }))], kids.slice(0, 4).map((k) => ["p", k] as Edge), { fan: 4 });
  assert.equal(new Set(kids.slice(0, 4).map((k) => four.boxes[k]!.x)).size, 1);
});

test("a fan's line runs on one trunk a column: into its first column by a short elbow, into a later one over the fan's top", () => {
  assert.deepEqual(trunk(100, 50, 164, 90, 164, 10), [[100, 50], [140, 50], [140, 90], [164, 90]]);
  assert.deepEqual(trunk(100, 50, 428, 30, 164, 10), [[100, 50], [140, 50], [140, 10], [404, 10], [404, 30], [428, 30]]);
  // every line into one column shares its trunk's x
  const into = [20, 60, 100].map((y) => trunk(100, 50, 428, y, 164, 10)[4]![0]);
  assert.deepEqual(into, [404, 404, 404]);
});

test("a box with room over it for a badge stands that far under the box above it, and centred its port stays on the axis", () => {
  const b = (id: string, above?: number) => ({ id, band: "", ...(above ? { above } : {}) });
  const lay = layout([b("a"), b("b"), b("c", 30)], [["a", "b"], ["a", "c"]], { boxH: 40, gapY: 12 });
  assert.equal(lay.boxes.c!.y - (lay.boxes.b!.y + 40), 12 + 30);
  assert.equal(lay.boxes.c!.h, 40);
  const top = layout([b("a", 30), b("b")], [["a", "b"]], { boxH: 40, port: 20, centre: true });
  assert.equal(top.boxes.a!.y, 16 + 30); // its badge under the top pad, not over it
  assert.equal(top.boxes.a!.y + 20, top.axis);
  assert.equal(top.boxes.b!.y + 20, top.axis);
  const down = layout([b("a"), b("b", 30)], [["a", "b"]], { boxH: 40, down: true, width: 400 });
  assert.equal(down.boxes.b!.y - (down.boxes.a!.y + 40), 44 + 30);
});

test("the line under a canvas card wraps on words onto two lines and never drops a fact; what it is doing gives way first", () => {
  const width = (s: string) => s.length * 6; // 6 px a character
  const facts = "2 files · 1:58 · ≈$0.21";
  assert.deepEqual(lineUnder(() => "", facts, 240, width), [facts]);
  const head = (n: number) => cutWhole("Editing src/export/csv.py and its test in tests/export", n);
  const two = lineUnder(head, facts, 150, width);
  assert.equal(two.length, 2, JSON.stringify(two));
  assert.ok(two.every((l) => width(l) <= 150), "no wider than its card");
  assert.equal(two[1], facts, "the facts one group on their own line");
  assert.match(two[0]!, /^Editing .*…$/, "what it is doing on one line, ended on a word");
  assert.ok(two.every((l) => !/^·|·$/.test(l.trim())), "no dot at a line's start or end");
  assert.deepEqual(lineUnder(() => "", facts, 90, width), ["2 files · 1:58", "≈$0.21"], "too narrow for its facts: broken only at a dot");
  const waits = lineUnder(() => "waits for “Export the visible rows” and 1 more", "", 300, width);
  assert.deepEqual(waits, ["waits for “Export the visible rows” and 1 more"]);
});

test("a fan's columns share one row pitch with their tops in line, a badge over one card and none over its neighbour", () => {
  const kids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const boxes = [{ id: "p", band: "" }, ...kids.map((id) => ({ id, band: "", ...(id === "f" || id === "c" ? { above: 30 } : {}) }))];
  const l = layout(boxes, kids.map((k) => ["p", k] as Edge), { boxW: 100, boxH: 40, gapX: 50, gapY: 16, fan: 4 });
  for (const [x, y] of [["a", "e"], ["b", "f"], ["c", "g"], ["d", "h"]] as const) assert.equal(l.boxes[x]!.y, l.boxes[y]!.y, `${x} and ${y} share a top`);
  const pitch = (k: string, m: string) => l.boxes[m]!.y - l.boxes[k]!.y;
  assert.equal(pitch("a", "b"), pitch("e", "f"));
  assert.equal(pitch("b", "c"), pitch("f", "g"));
  assert.ok(pitch("b", "c") >= 40 + 30 + 16, "room for the badge over c and the gap under b");
});
