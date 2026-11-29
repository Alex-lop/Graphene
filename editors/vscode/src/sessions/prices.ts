// What a card's tokens would cost on the API, in dollars: an estimate, said to be one wherever it shows. Alex is on a
// subscription; this is what the same tokens would be billed at per million, by model.
//
// Source, read 28 November 2026: the claude-api skill that Claude Code 2.1.332 bundles (its model table, "cached:
// 2026-11-03", with shared/models.md and shared/prompt-caching.md), which follows
// https://platform.claude.com/docs/en/about-claude/pricing. A 5-minute cache write is 1.25x input and a 1-hour one 2x
// (Claude Code writes 1-hour ones); a cache read is 0.1x input except where the source names its own price (the
// Fable 5.x, Opus 5.5 and Sonnet 5.5 rows); fast mode is 2x throughout. Check the page again before trusting a cent.
// Pure.
import type { Usage } from "../state.ts";

/** Dollars per million tokens: input, a 5-minute cache write, a cache read, output. */
export interface Price { input: number; write: number; read: number; output: number }
const row = (input: number, output: number, read = input / 10): Price => ({ input, write: input * 1.25, read, output });

export const PRICED = "2026-11-28";
export const PRICES: Readonly<Record<string, Price>> = {
  "claude-fable-5-2": row(8, 40, 0.2),
  "claude-mythos-5-2": row(8, 40, 0.2),
  "claude-fable-5-1": row(10, 50, 0.25),
  "claude-mythos-5-1": row(10, 50, 0.25),
  "claude-fable-5": row(10, 50, 1),
  "claude-mythos-5": row(10, 50, 1),
  "claude-opus-5-5": row(4, 20, 0.2),
  "claude-opus-5": row(5, 25),
  "claude-opus-4-8": row(5, 25),
  "claude-opus-4-7": row(5, 25),
  "claude-opus-4-6": row(5, 25),
  "claude-sonnet-5-5": row(2, 10, 0.1),
  "claude-sonnet-5": row(2, 10),
  "claude-sonnet-4-6": row(3, 15),
  // ponytail: Haiku 5.5's price for prompts up to 100K tokens; above that it is $0.50 / $2.50, not told apart here
  "claude-haiku-5-5": row(0.1, 0.5),
  "claude-haiku-4-5": row(1, 5),
};

/** A model's row: its id exactly, or with a date or a context mark after it (`claude-haiku-4-5-20251001`,
 *  `claude-opus-5-5[1m]`). Null: no row, and no guess. */
export function priceOf(model: string): Price | null {
  let best = "";
  for (const k of Object.keys(PRICES)) if ((model === k || model.startsWith(`${k}-`) || model.startsWith(`${k}[`)) && k.length > best.length) best = k;
  return best ? PRICES[best]! : null;
}

/** What one reply's tokens would cost. `hour`: of its cache writes, the 1-hour ones. Null for a model with no row,
 *  unless the reply used no tokens at all. */
export function usd(model: string, u: Usage, hour = 0, fast = false): number | null {
  if (!u.input && !u.cacheWrite && !u.cacheRead && !u.output) return 0; // no tokens cost nothing, whatever the model
  const p = priceOf(model);
  if (!p) return null;
  const h = Math.min(hour, u.cacheWrite);
  const sum = u.input * p.input + (u.cacheWrite - h) * p.write + h * p.input * 2 + u.cacheRead * p.read + u.output * p.output;
  return (sum / 1e6) * (fast ? 2 : 1);
}
