// What tokens would cost on the API (src/sessions/prices.ts): one table, and no guess for a model it lacks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { priceOf, usd } from "../src/sessions/prices.ts";

const M = 1_000_000;

test("a reply's tokens are priced by its model's row, a 1-hour cache write at twice input", () => {
  assert.equal(usd("claude-opus-5-5", { input: M, cacheWrite: 0, cacheRead: 0, output: M }), 24);
  assert.equal(usd("claude-opus-5-5", { input: 0, cacheWrite: M, cacheRead: 0, output: 0 }), 5); // 5-minute: 1.25x
  assert.equal(usd("claude-opus-5-5", { input: 0, cacheWrite: M, cacheRead: 0, output: 0 }, M), 8); // 1-hour: 2x
  assert.equal(usd("claude-fable-5-2", { input: 0, cacheWrite: 0, cacheRead: M, output: 0 }), 0.2);
  assert.equal(usd("claude-sonnet-5-5", { input: M, cacheWrite: 0, cacheRead: 0, output: 0 }, 0, true), 4); // fast: 2x
});

test("a dated id or a context mark finds its row; the nearest name never stands in for another", () => {
  assert.equal(priceOf("claude-haiku-4-5-20251001")?.input, 1);
  assert.equal(priceOf("claude-opus-5-5[1m]")?.input, 4);
  assert.equal(priceOf("claude-opus-5")?.input, 5); // not Opus 5.5's
  assert.equal(priceOf("claude-opus-5-20260101")?.input, 5);
});

test("a model with no row costs null, never a guess", () => {
  assert.equal(usd("gpt-5-codex", { input: M, cacheWrite: 0, cacheRead: 0, output: M }), null);
  assert.equal(usd("<synthetic>", { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 }), null);
  assert.equal(usd("", { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 }), null);
  assert.equal(usd("", { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }), 0); // a stand-in reply with no tokens: nothing to guess
});
