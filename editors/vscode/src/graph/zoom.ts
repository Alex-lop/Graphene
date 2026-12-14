// The graph's zoom, as numbers: how far it goes, the scale at which a plan sits whole in its pane, the two
// levels of detail and when one turns to the other, and the minimap's measures. Pure: sizes in, numbers out.

export type Level = "full" | "compact";
export type Size = { w: number; h: number };
export type Zoom = { k: number; tx: number; ty: number };
type Rect = { x: number; y: number; w: number; h: number };

/** The zoom's bounds: out to a fifth, where a plan of hundreds is still a shape, in to three times. */
export const ZOOM_MIN = 0.2, ZOOM_MAX = 3;
/** The least a page fits its drawing to by itself (on open, a reload, a pane opening or shutting, the tab's size
 *  changing): a compact card's title (`ROW_TEXT`, 14 px) still 9 px tall on screen. The person's own zoom (the
 *  buttons, a pinch, "fit all") goes on to `ZOOM_MIN`. */
export const READ_MIN = 9 / 14;
export const zoomK = (k: number) => (Number.isFinite(k) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k)) : 1);

/** One move of the wheel (with ⌘ or Ctrl) or of a pinch: a quarter in or out at most, as a button's step is,
 *  however far a mouse says its notch turned. */
export const wheelK = (k: number, deltaY: number) => zoomK(k * Math.exp(-Math.max(-22, Math.min(22, deltaY)) * 0.01));

/** A card at each level: whole (its title on two lines, its files, its status and its act, its check; its
 *  attempts make it taller), and the row it is cut down to when the plan is read from afar (its state's mark, its
 *  title on two lines, about 32 characters, and what is news). */
export const CARD: Record<Level, Size> = { full: { w: 200, h: 116 }, compact: { w: 168, h: 48 } };
/** A whole card's measures by its page: strict mode's (`CARD.full`, its 22 px tile, its foot inside the frame and one
 *  status line under it), or a session's or a run's, the canvas's card (dev/ui/canvas.html `.node`): 216 wide (the
 *  most a run's six columns hold whole at 1440), a 32 px tile, its title 10 px past it, its frame as tall as a one-line title and one row of chips (`frame`, the least: a longer title makes
 *  its own card taller) and under it the line of files, time and cost on up to two lines and the room past it. */
export type CardDims = { w: number; h: number; frame: number; sub: number; tile: number; textX: number };
export function cardDims(page: boolean): CardDims {
  if (!page) return { w: CARD.full.w, h: CARD.full.h, frame: CARD.full.h - 22, sub: 22, tile: 22, textX: 12 + 22 + 7 };
  const frame = 64, sub = 40;
  return { w: 216, h: frame + sub, frame, sub, tile: 32, textX: 10 + 32 + 10 };
}
/** A whole card's smallest words, in px at the drawing's own size: its files, its status, its check. */
export const CARD_TEXT = 12;
/** A session's or a run's page laid downward (a tab of 680 px) opens fitted to its height down to this scale, and
 *  under it at its own size from its top card: a scroll, not cards too small to read. */
export const DOWN_FIT = 0.8;
/** A fit keeps whole cards down to this scale, where a card's smallest words are still drawn at 11 px: under
 *  it nobody reads them, and the plan is fitted as rows. */
export const FULL_FROM = 11 / CARD_TEXT;
/** Fitted again with whole cards on screen (a pane opened beside them, a task chosen from Home), they stay whole
 *  down to this: the card the person asked to see keeps its files and its check. */
export const FULL_KEEP = 0.7;
/** Rows a fit draws no larger than their own size: a plan that has room enough is whole cards, and rows blown
 *  up past their size are only big, with nothing more in them. Under TO_FULL, so a fitted plan stays rows. */
export const ROWS_MOST = 1;
/** A row's title, in px at the drawing's own size. */
export const ROW_TEXT = 14;
/** Nor smaller than this, where a row's title is still drawn at 11 px: a plan too big to read whole at it (a
 *  Cursor tab beside its agent's chat, a pane open beside it) opens at it on the card that matters, the rest a pan
 *  away. Under it a fitted plan was blank bars. */
export const ROWS_FROM = 11 / ROW_TEXT;
/** Zooming: whole cards turn to rows under the first, rows to whole cards over the second. */
export const TO_COMPACT = 0.55, TO_FULL = 1.2;

/** Rows drawn smaller than this are read from far: nobody reads a title there, so the page drops it and lets
 *  the row's fill and what wants the person say the plan. */
export const FAR = 0.45;

/** The level after a zoom to ``k``. Between the two thresholds a level holds, so nothing flaps at either. */
export const levelFor = (level: Level, k: number): Level =>
  (level === "full" ? (k < TO_COMPACT ? "compact" : "full") : k > TO_FULL ? "full" : "compact");

/** How many times its drawn size a card of one level is, against the other, to cover as much of the screen. */
const ratio = (from: Size, to: Size) => Math.sqrt((from.w * from.h) / (to.w * to.h));

/** The scale across a change of level: the card covers as much of the screen after as before, and the scale lands
 *  well inside the level it turned to. A row is its title alone, so it is wider and shorter than its card on screen,
 *  by under half either way. */
export const switchK = (k: number, from: Level, to: Level) => zoomK(k * ratio(CARD[from], CARD[to]));

/** The zoom as a person reads it: a card's size on screen against a whole card at its own size. One number
 *  across both levels: it falls all the way out and rises all the way in. */
export const percent = (level: Level, k: number) => Math.round((100 * k) / ratio(CARD.full, CARD[level]));

/** The scale and the place at which a drawing sits whole in its canvas, in the middle and clear of ``foot`` px
 *  at the canvas's foot (the zoom's buttons, the legend): the largest scale that fits, never over ``most`` (a
 *  small plan is not blown up past it), nor under ``least``. ``whole`` is false when it cannot hold it at ``least``:
 *  it is then at its top left along each side it overflows. */
export function fitView(canvas: Size, drawing: Size, foot = 0, most = 1, least = ZOOM_MIN): Zoom & { whole: boolean } {
  const h = Math.max(1, canvas.h - foot);
  const want = Math.min(most, canvas.w / Math.max(1, drawing.w), h / Math.max(1, drawing.h));
  const k = Math.max(least, want);
  return { k, tx: Math.max(0, (canvas.w - drawing.w * k) / 2), ty: Math.max(0, (h - drawing.h * k) / 2), whole: want >= least };
}

/** A session's or a run's page laid downward: whole cards fitted where they hold at DOWN_FIT or more; else the
 *  compact cards (mark and title, no chips, no line under them) fitted whole in one screen where they read
 *  (``least``, ROWS_FROM unless asked for less, never past their own size); else whole cards at their own size from
 *  the top (``whole`` false: the page then opens on the card that matters). "Fit all" asks for ZOOM_MIN: the whole page
 *  however small, as compact cards where whole cards would not fit even at that. */
export function downFit(canvas: Size, full: Size, rows: () => Size, foot = 0, least = ROWS_FROM): Zoom & { level: Level; whole: boolean } {
  const z = fitView(canvas, full, foot, 1, DOWN_FIT);
  if (z.whole) return { level: "full", ...z };
  const r = fitView(canvas, rows(), foot, ROWS_MOST, least);
  if (r.whole) return { level: "compact", ...r };
  return { level: "full", k: 1, tx: (canvas.w - full.w) / 2, ty: 0, whole: false };
}

/** A session's or a run's page laid downward and larger than its canvas: from its top, centred across, at its own
 *  size; where ``b`` (the card that matters, its badge included) is not whole there, moved onto it, and drawn smaller
 *  where the room over ``foot`` is too short to hold it whole at its own size, down to ``least`` (``whole`` false
 *  under that: it is then at ``least``, on the card's top). */
export function downAt(canvas: Size, drawing: Size, foot: number, b?: Rect, least = READ_MIN): Zoom & { whole: boolean } {
  const room = { w: canvas.w, h: Math.max(1, canvas.h - foot) }, m = 12;
  const want = b ? Math.min(1, (room.h - 2 * m) / Math.max(1, b.h)) : 1, k = Math.max(least, want);
  const start = { k, tx: (room.w - drawing.w * k) / 2, ty: 0 };
  if (!b) return { ...hold(start, room, drawing), whole: true };
  // too tall even at `least`: its top in view, the rest a scroll
  const z = b.h * k > room.h - 2 * m ? hold({ ...start, tx: onto(start, room, drawing, b, m).tx, ty: m - b.y * k }, room, drawing) : onto(start, room, drawing, b, m);
  return { ...z, whole: want >= least };
}

/** A session's or a run's page: its frames at least this far from the window's sides and top. */
export const EDGE = 24;
/** With a pane open beside it, a session's or a run's page is fitted whole into the width that is left down to this:
 *  a run of six columns fits whole beside the pane at 1440. */
export const PANE_FIT = 0.72;

/** A session's or a run's page with its pane open: the whole drawing fitted into what is left, `EDGE` clear of its
 *  sides and top and ``foot`` of its foot, down to `PANE_FIT`; under that at `PANE_FIT`, panned so that every box of
 *  ``keep`` (the card in hand, any card that needs you, with its badge) is whole on screen where they fit together. */
export function paneFit(canvas: Size, drawing: Size, foot: number, keep: readonly Rect[]): Zoom & { whole: boolean } {
  const z = fitView({ w: canvas.w - 2 * EDGE, h: canvas.h - EDGE }, drawing, foot, 1, PANE_FIT);
  const at = { k: z.k, tx: z.tx + EDGE, ty: z.ty + EDGE };
  if (z.whole || !keep.length) return { ...at, whole: z.whole };
  const x = Math.min(...keep.map((b) => b.x)), y = Math.min(...keep.map((b) => b.y));
  const box = { x, y, w: Math.max(...keep.map((b) => b.x + b.w)) - x, h: Math.max(...keep.map((b) => b.y + b.h)) - y };
  return { ...onto(at, { w: canvas.w, h: canvas.h - foot }, drawing, box, EDGE), whole: false };
}

/** A region's label on screen (``b``, in the canvas's pixels) that the page placed half under the zoom's buttons, the
 *  legend or the minimap (``over``) is not shown. One the canvas's side cuts still shows, as it did: a letter or a
 *  word cut off says more than a region with no words. */
export const labelOff = (b: Rect, over: readonly Rect[]) =>
  over.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);

/** Of a few ways to lay a plan out, roomiest first, the first the canvas holds as whole cards at a size they read
 *  at (FULL_FROM), else the last: a session's or a run's page takes the canvas's room between its columns where it
 *  can, and less of it before its cards fall to rows. */
export function roomiest<T>(tries: readonly T[], size: (t: T) => Size, canvas: Size, foot = 0): T {
  return tries.find((t) => fitView(canvas, size(t), foot).k >= FULL_FROM) ?? tries.at(-1)!;
}

/** How a plan opens in its pane: as whole cards where they fit at a scale they read at (``keep``: the level on
 *  screen, which whole cards hold down to FULL_KEEP), else as rows, fitted and drawn no larger than their own size
 *  nor smaller than ROWS_FROM (``whole`` false: the plan is larger than its pane). ``rows`` (the plan's size laid
 *  out as rows) is asked for only when it is needed. ``cut``: the plan's own box in a level's drawing of that size,
 *  the rest empty margin, which a fit just too tight for that level may cut so as to keep it, the plan in the
 *  canvas's middle (a laptop's tab opens the running plan as whole cards, not as rows for want of 10 px of
 *  nothing); a looser fit keeps all of it. ``least``: the rows' floor, which a fit the person asks for (`f`) lowers
 *  to the zoom's own, to show the whole plan. */
export function fitPlan(canvas: Size, full: Size, rows: () => Size, foot = 0, keep: Level = "compact",
                        cut: (l: Level, s: Size) => Rect = (_, s) => ({ x: 0, y: 0, ...s }), least = ROWS_FROM): Zoom & { level: Level; whole: boolean } {
  const fits = (l: Level, size: Size, least: number) => {
    const z = fitView(canvas, size, foot, l === "full" ? 1 : ROWS_MOST, least), c = cut(l, size);
    if (z.whole || !fitView(canvas, c, foot, 1, least).whole) return z;
    return { k: least, tx: (canvas.w - c.w * least) / 2 - c.x * least, ty: (Math.max(1, canvas.h - foot) - c.h * least) / 2 - c.y * least, whole: true };
  };
  const whole = fits("full", full, keep === "full" ? FULL_KEEP : FULL_FROM);
  return whole.whole ? { level: "full", ...whole } : { level: "compact", ...fits("compact", rows(), least) };
}

/** A fit larger than its canvas, moved just enough to bring a box of the drawing (the card that matters) ``margin``
 *  px inside the canvas, and held to it: the plan's start and its sub-goals' titles stay in view where they can. */
export function onto(z: Zoom, canvas: Size, drawing: Size, b: Rect, margin = 24): Zoom {
  const along = (t: number, room: number, at: number, len: number) => {
    const lo = at * z.k + t, hi = (at + len) * z.k + t;
    return hi > room - margin ? t - (hi - room + margin) : lo < margin ? t - lo + margin : t;
  };
  return hold({ k: z.k, tx: along(z.tx, canvas.w, b.x, b.w), ty: along(z.ty, canvas.h, b.y, b.h) }, canvas, drawing);
}

/** A fit wider than its canvas, panned across so that neither side of the canvas cuts a box to a sliver (under a
 *  quarter of it: a ring on a border, which reads as a failed drawing), nor, where it can, through its words. Of the
 *  places that keep ``keep`` (the card that matters) whole on screen: the fewest slivers, then the fewest boxes cut,
 *  then ``goal`` whole where it can be, then the nearest to where it was; and there, in the middle of the room it
 *  has. To push a sliver off the drawing's end it may stand off that end by as much as a sliver is. A box pushed off
 *  goes RING px further, with its border, its ports and a chosen card's ring: on the edge they read as a coloured bar. */
const RING = 6;
export function settle(z: Zoom, canvas: Size, drawing: Size, boxes: readonly Rect[], keep?: Rect, goal?: Rect): Zoom {
  const k = z.k, w = canvas.w, end = w - drawing.w * k;
  if (end >= 0) return z;
  const over = Math.max(0, ...boxes.map((b) => (b.w * k) / 4));
  const at = (b: Rect, t: number) => [b.x * k + t, (b.x + b.w) * k + t] as const;
  const whole = (b: Rect, t: number) => { const [p, q] = at(b, t); return p >= -0.5 && q <= w + 0.5; };
  const cost = (t: number) => {
    if (keep && !whole(keep, t)) return Infinity;
    let c = Math.abs(t - z.tx) / w + (goal && !whole(goal, t) ? 2 : 0);
    for (const b of boxes) {
      const [p, q] = at(b, t), seen = Math.min(q, w) - Math.max(p, 0);
      if ((seen > 0.5 && seen < (q - p) / 4) || (seen <= 0.5 && q > -RING && p < w + RING)) c += 4; // a sliver, or off but for its ring
      else if (seen > 0.5 && seen < q - p - 0.5) c += 2; // cut through its words: the plan reads as cut off, not as going on
      else if (p > -0.5 && q < w + 0.5 && (p < 6 || q > w - 6)) c += 0.5; // whole, but its side against the canvas's
    }
    return c;
  };
  // each box whole at either side, 12 px in or against it, or just off it
  const ts = [z.tx, ...boxes.flatMap((b) => [12 - b.x * k, w - 12 - (b.x + b.w) * k, -b.x * k, w - (b.x + b.w) * k, w - b.x * k + RING, -(b.x + b.w) * k - RING])]
    .map((t) => Math.min(over, Math.max(end - over, t)));
  const t = ts.reduce((best, t) => (cost(t) < cost(best) ? t : best));
  // its room: no box whole on screen leaves it, none off it comes on, none cut is cut further, the drawing's ends
  // keep to the canvas
  let lo = Math.min(t, end), hi = Math.max(t, 0);
  for (const b of boxes) {
    const [p, q] = at(b, t);
    if (q <= 0.5) hi = Math.min(hi, t - Math.min(0, q + RING));
    else if (p >= w - 0.5) lo = Math.max(lo, t - Math.max(0, p - RING - w));
    else if (p < -0.5) lo = Math.max(lo, t);
    else if (q > w + 0.5) hi = Math.min(hi, t);
    else { lo = Math.max(lo, t - p); hi = Math.min(hi, t + w - q); }
  }
  return { ...z, tx: lo <= hi ? (lo + hi) / 2 : t };
}

/** `settle` turned, for a drawing laid downward: the ``ty`` at which the canvas's top and the room over ``foot`` (the
 *  buttons, or a narrow tab's faded foot) cut no card through its words, ``keep`` whole in that room. Give it the
 *  foot `downAt` placed the card by, or the drawing's end is held to the canvas's own foot, under the fade. */
export function settleDown(z: Zoom, canvas: Size, foot: number, drawing: Size, boxes: readonly Rect[], keep?: Rect): number {
  const turn = (b: Rect) => ({ x: b.y, y: b.x, w: b.h, h: b.w });
  return settle({ k: z.k, tx: z.ty, ty: z.tx }, { w: canvas.h - foot, h: canvas.w }, { w: drawing.h, h: drawing.w }, boxes.map(turn), keep && turn(keep)).tx;
}

/** A pan never loses the drawing: one larger than the canvas stays against an edge at most, a smaller one
 *  stays inside it, wherever it was put. */
export function hold(z: Zoom, canvas: Size, drawing: Size): Zoom {
  const k = zoomK(z.k);
  const along = (t: number, room: number, len: number) => (len <= room ? Math.min(Math.max(0, t), room - len) : Math.min(0, Math.max(room - len, t)));
  return { k, tx: along(z.tx, canvas.w, drawing.w * k), ty: along(z.ty, canvas.h, drawing.h * k) };
}

/** The box under a point of the drawing, else the nearest to it: the card a change of level holds still. */
export function nearest<T extends Rect>(boxes: readonly T[], x: number, y: number): T | undefined {
  let best: T | undefined, least = Infinity;
  for (const b of boxes) {
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    if (dx * dx + dy * dy < least) { least = dx * dx + dy * dy; best = b; }
  }
  return best;
}

/** The canvas's dots: 22 px apart at the drawing's own size and moving with it; as it shrinks every other one
 *  is dropped, so they never crowd to noise. */
export function dotGap(k: number): number {
  let gap = 22 * (k > 0 ? k : 1);
  while (gap < 16) gap *= 2;
  return gap;
}

/** The minimap's size for a drawing: the drawing's shape, within 180 by 120 px. */
export function miniSize(drawing: Size, max: Size = { w: 180, h: 120 }): Size {
  const s = Math.min(max.w / Math.max(1, drawing.w), max.h / Math.max(1, drawing.h));
  return { w: Math.round(drawing.w * s), h: Math.round(drawing.h * s) };
}

/** The part of the drawing on screen, in the drawing's own units and cut to it: the minimap's frame. */
export function miniFrame(z: Zoom, canvas: Size, drawing: Size): Rect {
  const x = Math.max(0, -z.tx / z.k), y = Math.max(0, -z.ty / z.k);
  const x1 = Math.min(drawing.w, (canvas.w - z.tx) / z.k), y1 = Math.min(drawing.h, (canvas.h - z.ty) / z.k);
  return { x, y, w: Math.max(0, x1 - x), h: Math.max(0, y1 - y) };
}

/** Part of the drawing is off screen: the minimap has something to say. */
export function offScreen(z: Zoom, canvas: Size, drawing: Size): boolean {
  const f = miniFrame(z, canvas, drawing);
  return f.w < drawing.w - 1 || f.h < drawing.h - 1;
}

/** The pan that puts a point of the drawing in the canvas's middle: a click or a drag in the minimap. */
export const panTo = (x: number, y: number, k: number, canvas: Size): Zoom => ({ k, tx: canvas.w / 2 - x * k, ty: canvas.h / 2 - y * k });
