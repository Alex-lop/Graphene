import assert from "node:assert/strict";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { FileStore, runOf } from "../src/runs/store.ts";
import { drafted, type Run } from "../src/runs/types.ts";

const aRun = (over: Partial<Run> = {}): Run => ({
  schema: 1, id: "r1", goal: "export the inventory", folder: "/work/inventory", created: "2026-11-28T23:00:00.000Z", stage: "plan",
  planner: { session: "", started: "2026-11-28T23:00:00.000Z", ended: "", error: "" }, stopAfterPlan: true,
  steps: [drafted({ id: "s1", title: "JSON export", prompt: "add it", files: ["a.py"], waits_for: [], check: null, questions: [], leaves: false })],
  check: "python -m pytest -q", checked: "", checkLine: "", base: "main", started: "", ended: "", ...over,
});

test("a second store over the same folder reads what the first wrote: a run comes back after a reload", async () => {
  const dir = path.join(await mkdtemp(path.join(tmpdir(), "gr-store-")), "runs");
  const one = new FileStore(dir);
  assert.deepEqual(await one.list(), [], "no folder yet is no runs");
  await one.save(aRun());
  await one.save(aRun({ id: "r2", created: "2026-11-28T23:05:00.000Z" }));
  const two = new FileStore(dir);
  assert.deepEqual(await two.load("r1"), aRun());
  assert.deepEqual((await two.list()).map((r) => r.id), ["r2", "r1"], "the newest first");
  await two.remove("r2");
  assert.deepEqual((await one.list()).map((r) => r.id), ["r1"]);
  assert.deepEqual((await readdir(dir)).sort(), ["r1.json"], "nothing left behind by the writes");
});

test("a half-written file does not lose the run", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "gr-store-"));
  const store = new FileStore(dir);
  await store.save(aRun());
  // a write cut off half way: the temporary file is all it reached, the rename never came
  await writeFile(path.join(dir, "r1.json.123.456.tmp"), JSON.stringify(aRun({ goal: "something else" })).slice(0, 40));
  assert.equal((await new FileStore(dir).load("r1"))?.goal, "export the inventory");
  assert.deepEqual((await new FileStore(dir).list()).map((r) => r.id), ["r1"]);
  // a run's file that is not one (cut by something else) is no run, and the others still list
  await writeFile(path.join(dir, "r9.json"), "{\"schema\": 1, \"id\": \"r9\", \"go");
  assert.equal(await store.load("r9"), null);
  assert.deepEqual((await store.list()).map((r) => r.id), ["r1"]);
});

test("saves of one run in the same tick all land, and the last one asked for is kept", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "gr-store-"));
  const store = new FileStore(dir);
  const big = aRun({ goal: "x".repeat(200_000) }), small = aRun({ goal: "the last one" });
  for (let i = 0; i < 2; i++) await Promise.all([store.save(big), store.save(small)]);
  assert.equal((await new FileStore(dir).load("r1"))?.goal, "the last one");
  assert.deepEqual(await readdir(dir), ["r1.json"], "no temporary file left behind");
});

test("a run's id names a file in the folder and nothing outside it", async () => {
  const store = new FileStore(await mkdtemp(path.join(tmpdir(), "gr-store-")));
  await assert.rejects(store.save(aRun({ id: "../x" })));
  assert.equal(await store.load("../../etc/passwd"), null);
});

test("an older run's file is filled with the defaults it lacks", () => {
  const r = runOf({ schema: 1, id: "r1", goal: "g", steps: [{ id: "s1", title: "t", prompt: "p" }] })!;
  assert.equal(r.stage, "plan");
  assert.equal(r.stopAfterPlan, true);
  assert.deepEqual(r.planner, { session: "", started: "", ended: "", error: "" });
  assert.equal(r.steps[0]!.state, "drafted");
  assert.deepEqual(r.steps[0]!.waits_for, []);
  assert.equal(runOf({ schema: 2, id: "r1", goal: "g", steps: [] }), null, "a schema it does not know");
});
