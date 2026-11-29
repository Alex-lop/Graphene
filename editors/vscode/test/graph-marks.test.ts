import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { askedRoom, attemptsMark, attemptsWhy, badgeHover, cardAct, cardLine, covers, coversIn, checkLines, checkMark, cornerMark, doneWhen, filesLine, forkMark, goalBox, goalCells, legend, markWord, checkCut, cutWhole, nextWanting, tailPath, wrap, stateMark, tally, wanting, wantingLine, type Box, type CheckMark, type Mark } from "../src/graph/marks.ts";
import { check } from "../src/graph/check.ts";
import { actsFor, checkWords, cut, KEYS, PAGE_MARKS, sub, type TaskX } from "../src/graph/words.ts";
import { markDone, offerWords, widen } from "../src/needs.ts";
import { parseState, parseTask, WORDS, type Word } from "../src/state.ts";

const big = parseState(readFileSync(new URL("./fixtures/big.json", import.meta.url), "utf8"));

/** A step in a state, as the parser fills an older CLI's snapshot, with what the case is about on top. */
const step = (state: Word, more: Partial<TaskX> = {}): TaskX => ({ ...parseTask({ id: more.id ?? state, state }), ...more });

test("every state wears one mark, and the full card's corner leaves out the two its words say", () => {
  const rows: [Word, Mark, Mark | "", string][] = [
    ["waiting", "waiting", "", "waiting"], ["ready", "ready", "", "ready"], ["running", "working", "working", "working"],
    ["review", "you", "you", "to review"], ["yours", "yours", "yours", "yours"], ["came back", "back", "back", "needs help"],
    ["done", "landed", "landed", "done"], ["proposed", "suggested", "suggested", "suggested"],
  ];
  assert.deepEqual(rows.map((r) => r[0]).sort(), [...WORDS].sort(), "a state the snapshot can say has no row");
  for (const [state, mark, corner, word] of rows) {
    assert.equal(stateMark(step(state)), mark, state);
    assert.equal(cornerMark(step(state)), corner, `${state}'s corner`);
    assert.equal(markWord(mark, step(state)), word, `${state}'s word`);
  }
});

test("the first match decides: landed, came back and suggested before what needs you; a step past the line asks you", () => {
  const cases: [string, TaskX, Mark, string][] = [
    ["a write the gate stopped on a working step: only the person can widen it", step("running", { needs_you: true }), "you", "asks you"],
    ["a step past the line is the person's move", step("yours", { leaves: true, command: "git push" }), "you", "asks you"],
    ["the snapshot says needs_you of every yours step: it stays the hollow diamond", step("yours", { needs_you: true }), "yours", "yours"],
    ["to review, as the snapshot sends it", step("review", { needs_you: true }), "you", "to review"],
    ["came back, as the snapshot sends it", step("came back", { needs_you: true }), "back", "needs help"],
    ["suggested, as the snapshot sends it", step("proposed", { needs_you: true }), "suggested", "suggested"],
    ["landed stays landed", step("done", { needs_you: true }), "landed", "done"],
    ["a step past the line that has not come up yet waits", step("waiting", { leaves: true, command: "git push" }), "waiting", "waiting"],
    ["and once it ran it landed", step("done", { leaves: true, command: "git push" }), "landed", "done"],
  ];
  for (const [why, t, mark, word] of cases) {
    assert.equal(stateMark(t), mark, why);
    assert.equal(markWord(mark, t), word, why);
  }
  assert.equal(markWord("you"), "to review", "the legend's word for the filled diamond");
});

const plan: TaskX[] = [
  step("done", { id: "schema", parent: "store" }), step("review", { id: "cache", parent: "store", needs_you: true }),
  step("running", { id: "audit", parent: "store" }), step("waiting", { id: "purge", parent: "store" }),
  step("done", { id: "models", parent: "api" }), step("came back", { id: "cancel", parent: "api", needs_you: true }),
  step("ready", { id: "auth", parent: "api" }), step("yours", { id: "a11y", parent: "ui", needs_you: true }),
  step("proposed", { id: "changelog", parent: null, needs_you: true }), step("yours", { id: "pr", parent: null, leaves: true, command: "gh pr create", needs_you: true }),
];
const calm: TaskX[] = [step("done", { id: "a" }), step("running", { id: "b" }), step("ready", { id: "c" }), step("waiting", { id: "d" }), step("proposed", { id: "e" })];

test("a tally reads as a bar: landed first, then loudest first, and says in words what wants the person", () => {
  assert.deepEqual(tally(plan), {
    landed: 2, total: 10, portion: 0.2,
    marks: ["landed", "landed", "you", "you", "back", "yours", "working", "ready", "waiting", "suggested"],
    wants: [{ mark: "you", text: "1 to review" }, { mark: "back", text: "1 needs help" }, { mark: "yours", text: "1 yours" }, { mark: "you", text: "1 asks you" }],
  });
  const store = tally(plan.filter((t) => t.parent === "store"));
  assert.deepEqual([store.landed, store.total, store.portion, store.wants.map((w) => w.text)], [1, 4, 0.25, ["1 to review"]]);
  assert.deepEqual(tally([]), { landed: 0, total: 0, portion: 0, marks: [], wants: [] }, "an empty plan: nothing, and no division by none");
  assert.deepEqual(tally(calm).wants, [], "nothing needs the person: no words");
  assert.equal(tally([step("done"), step("done", { id: "b" })]).portion, 1);
  const card = { kind: "step" } as unknown as TaskX["card"];
  const ran = tally([step("done", { card }), step("done", { id: "b", card }), step("waiting", { id: "c", card })]);
  assert.deepEqual([ran.landed, ran.total], [2, 3], "a run's steps that are over count as done, as the header's totals do");
  const anyway = tally([step("done", { card, checked: { before: null, after: "passed" } as TaskX["checked"] }), step("done", { id: "b", card, checked: { before: null, after: "failed" } as TaskX["checked"] })]);
  assert.deepEqual([anyway.landed, anyway.total], [1, 2], "a step merged over its check that failed (Merge anyway) is not landed, as the stepper and the header say");
  const many = tally([step("review"), step("review", { id: "r2" }), step("running", { id: "w1", needs_you: true }), step("running", { id: "w2", needs_you: true }),
                     step("came back", { id: "b1" }), step("came back", { id: "b2" })]);
  assert.deepEqual(many.wants.map((w) => w.text), ["2 to review", "2 need help", "2 ask you"]);
});

test("the steps that want the person, in plan order, and the next one round again", () => {
  const ids = wanting(plan);
  assert.deepEqual(ids, ["cache", "cancel", "a11y", "pr"]);
  assert.equal(nextWanting(ids, null), "cache", "none selected: the first");
  assert.equal(nextWanting(ids, "cache"), "cancel");
  assert.equal(nextWanting(ids, "pr"), "cache", "after the last: round again");
  assert.equal(nextWanting(ids, "schema"), "cache", "a step that wants nothing is selected: the first");
  assert.equal(nextWanting(["cache"], "cache"), "cache", "the only one: itself, brought on screen");
  assert.deepEqual([wanting([]), nextWanting([], null), nextWanting([], "cache")], [[], null, null]);
  assert.deepEqual(wanting(calm), []);
  assert.deepEqual([wantingLine(3), wantingLine(1), wantingLine(0)], ["3 tasks need you · show the next", "1 task needs you · show it", ""]);
  assert.equal(wantingLine(1, "step"), "1 step needs you · show it", "a run's page says step");
  assert.equal(wantingLine(wanting(plan).length), "4 tasks need you · show the next");
  // the header's own words (`counts`: `4 need you`) are the engine's sum, suggested steps and questions in it: never those words for this count
  for (let n = 0; n < 30; n++) assert.doesNotMatch(wantingLine(n), /^\d+ needs? you/, `${n}`);
  assert.equal(wantingLine(3).split(" · ").length, 2, "the chip's two halves: narrow, it keeps the count alone");
  assert.match(KEYS.find(([k]) => k === "n")?.[1] ?? "", /next task that needs you/, "the keys' list says the key that walks them");
});

test("the legend lists the marks the plan has, loudest first, each with its word and its count", () => {
  assert.deepEqual(legend(plan), [["you", "to review / asks you", 2], ["back", "needs help", 1], ["yours", "yours", 1], ["working", "working", 1],
                                  ["landed", "done", 2], ["ready", "ready", 1], ["waiting", "waiting", 1], ["suggested", "suggested", 1]]);
  assert.deepEqual(legend(calm), [["working", "working", 1], ["landed", "done", 1], ["ready", "ready", 1], ["waiting", "waiting", 1], ["suggested", "suggested", 1]]);
  assert.deepEqual(legend([]), [], "an empty plan has no legend");
  assert.deepEqual(legend([step("yours", { leaves: true })]), [["you", "asks you", 1]], "a diamond that is no review says what it is");
  assert.deepEqual(legend([], 2), [["suggested", "drafted", 2]], "drafts on an empty canvas: the dashed ring, by its own word");
  assert.deepEqual(legend(calm, 2).at(-1), ["suggested", "suggested / drafted", 3]);
});

test("the goal's row groups the marks by sub-goal, in the order the plan first names each", () => {
  const goals = [{ id: "api", title: "the API serves them" }, { id: "store", title: "the store keeps orders" }];
  assert.deepEqual(goalCells(plan, goals), [
    { id: "store", title: "the store keeps orders", marks: ["landed", "you", "working", "waiting"] },
    { id: "api", title: "the API serves them", marks: ["landed", "back", "ready"] },
    { id: "ui", title: "ui", marks: ["yours"] }, // a sub-goal the snapshot does not name: its id
    { id: "", title: "", marks: ["you", "suggested"] }, // under no sub-goal: where the plan first has one, here last
  ]);
  const loose = [step("ready", { id: "x" }), ...plan.slice(0, 2)];
  assert.deepEqual(goalCells(loose, goals).map((g) => g.id), ["", "store"], "and first when the plan starts with one");
  assert.deepEqual(goalCells([], goals), []);
  assert.equal(goalCells(plan, goals).flatMap((g) => g.marks).length, plan.length, "a cell a task");
});

// ---- the check ----
const CHECK = "uv run pytest -q tests/store/test_cache.py";
const RED = "failed before the work, so it can tell", PASSES = "passed before the work: it proves nothing yet";
const PASSED = "passed after the work, in a clean copy", UNRUN = "not run on the code as it is yet: it runs once before the work starts";
const LANDED = "passed when it landed; reopened, it passes until the check is changed";
const checked = (before: string | null, after: string | null) => ({ before, after });

test("the check's box says what the snapshot said of the check, in the pane's words, and no more", () => {
  const rows: [string, TaskX, CheckMark][] = [
    ["no check: the person's approval, in any state", step("ready"), { box: "approval", tone: "you", words: "no check: your approval finishes it" }],
    ["no check, landed", step("done"), { box: "approval", tone: "you", words: "no check: your approval finishes it" }],
    ["not run yet", step("waiting", { check: CHECK }), { box: "unrun", tone: "dim", words: UNRUN }],
    ["it fails now, as it should: good news, never red", step("ready", { check: CHECK, checked: checked("red", null) }), { box: "tells", tone: "plain", words: RED }],
    ["the same while an agent works", step("running", { check: CHECK, checked: checked("red", null) }), { box: "tells", tone: "plain", words: RED }],
    ["it already passes: it proves nothing yet", step("ready", { check: CHECK, hollow: true, checked: checked("passes", null) }), { box: "hollow", tone: "warn", words: PASSES }],
    ["the cockpit's hollow alone says the same", step("waiting", { check: CHECK, hollow: true }), { box: "hollow", tone: "warn", words: PASSES }],
    ["the verdict alone says the same", step("ready", { check: CHECK, checked: checked("passes", null) }), { box: "hollow", tone: "warn", words: PASSES }],
    ["it fails on a path outside its files", step("ready", { check: CHECK, checked: checked("outside", null) }),
     { box: "hollow", tone: "warn", words: "failed before the work on a path outside its files" }],
    ["it could not be run here", step("running", { check: CHECK, checked: checked("environment", null) }), { box: "hollow", tone: "warn", words: "could not be run here before the work" }],
    ["landed once and reopened", step("ready", { check: CHECK, checked: checked("landed", null) }), { box: "unrun", tone: "dim", words: LANDED }],
    ["failed before the work, passes now", step("done", { check: CHECK, checked: checked("red", "passed") }), { box: "passed", tone: "ok", words: `${RED} · ${PASSED}` }],
    ["to review, the same", step("review", { check: CHECK, checked: checked("red", "passed") }), { box: "passed", tone: "ok", words: `${RED} · ${PASSED}` }],
    ["it passes, as it did before: a tick that warns", step("done", { check: CHECK, hollow: true, checked: checked("passes", "passed") }),
     { box: "passed", tone: "warn", words: `${PASSES} · ${PASSED}` }],
    ["passed, and nobody said what it did before", step("done", { check: CHECK, checked: checked(null, "passed") }), { box: "passed", tone: "ok", words: PASSED }],
    ["failed after the work", step("came back", { check: CHECK, checked: checked("red", "failed") }), { box: "failed", tone: "red", words: `${RED} · failed after the work` }],
    ["a cross outranks a hollow check", step("came back", { check: CHECK, hollow: true, checked: checked("passes", "failed") }),
     { box: "failed", tone: "red", words: `${PASSES} · failed after the work` }],
    ["landed over a failed check, by the person's word: the cross stays true", step("done", { check: CHECK, checked: checked("red", "failed") }),
     { box: "failed", tone: "red", words: `${RED} · failed after the work` }],
    ["your own step, and Mark done failed its check", step("yours", { check: CHECK, checked: checked("red", "failed") }), { box: "failed", tone: "red", words: `${RED} · failed after the work` }],
    // a verdict after the work that no longer stands: `after` is the task's last check row, whichever attempt wrote it
    ["sent back from review: the pass was the rejected work's, no tick", step("ready", { check: CHECK, checked: checked("red", "passed") }), { box: "tells", tone: "plain", words: RED }],
    ["and while an agent redoes it", step("running", { check: CHECK, checked: checked("landed", "passed") }), { box: "unrun", tone: "dim", words: LANDED }],
    ["its check passed and its done was refused (nothing changed): it works on, no tick", step("running", { check: CHECK, checked: checked(null, "passed") }),
     { box: "unrun", tone: "dim", words: "runs in a clean copy when the agent says done" }],
    ["a step of your own, reopened after it landed", step("yours", { check: CHECK, checked: checked("red", "passed") }), { box: "tells", tone: "plain", words: RED }],
    ["came back, the pass an attempt's before this one", step("came back", { check: CHECK, checked: checked("red", "passed") }), { box: "tells", tone: "plain", words: RED }],
    ["tried again: the cross was the last attempt's, this one's verdict is to come", step("running", { check: CHECK, checked: checked("red", "failed") }), { box: "tells", tone: "plain", words: RED }],
    ["ready to be tried again", step("ready", { check: CHECK, checked: checked("red", "failed") }), { box: "tells", tone: "plain", words: RED }],
    ["landed again on the check it landed with: the snapshot's own verdict, and a tick that warns", step("done", { check: CHECK, hollow: true, checked: checked("landed", "passed") }),
     { box: "passed", tone: "warn", words: `${LANDED} · ${PASSED}` }],
    ["landed with no verdict after the work: no tick", step("done", { check: CHECK, checked: checked("red", null) }), { box: "tells", tone: "plain", words: RED }],
    ["landed, hollow, no verdict after: the work is finished, so no hollow box", step("done", { check: CHECK, hollow: true, checked: checked("passes", null) }),
     { box: "unrun", tone: "dim", words: PASSES }],
    // an older CLI: `checked` with both fields null on every task
    ["an older CLI, landed: no verdict, no words", step("done", { check: CHECK }), { box: "unrun", tone: "dim", words: "" }],
    ["an older CLI, to review: the same", step("review", { check: CHECK }), { box: "unrun", tone: "dim", words: "" }],
    ["an older CLI, working: when it runs, not that it has not", step("running", { check: CHECK }), { box: "unrun", tone: "dim", words: "runs in a clean copy when the agent says done" }],
    ["an older CLI, came back", step("came back", { check: CHECK }), { box: "unrun", tone: "dim", words: "runs in a clean copy after the work" }],
    // a command step: its command is its check
    ["a command step before it ran", step("ready", { check: "uv run pytest -q", command: "uv run pytest -q" }),
     { box: "unrun", tone: "dim", words: "it runs once what it waits on has landed" }],
    ["one past the line", step("yours", { check: "gh pr create", command: "gh pr create", leaves: true }), { box: "unrun", tone: "dim", words: "it runs when you approve it" }],
    ["after it ran", step("done", { check: "uv run pytest -q", command: "uv run pytest -q", checked: checked(null, "passed") }), { box: "passed", tone: "ok", words: "it ran, and exited 0" }],
    ["after it failed: a run tries it again", step("ready", { check: "uv run pytest -q", command: "uv run pytest -q", checked: checked(null, "failed") }),
     { box: "failed", tone: "red", words: "it ran, and failed" }],
    ["an older CLI's command step, done: no verdict, no words", step("done", { check: "uv run pytest -q", command: "uv run pytest -q" }), { box: "unrun", tone: "dim", words: "" }],
    ["a command step reopened after it ran: it runs again, no tick", step("ready", { check: "uv run pytest -q", command: "uv run pytest -q", checked: checked(null, "passed") }),
     { box: "unrun", tone: "dim", words: "it runs once what it waits on has landed" }],
  ];
  for (const [why, t, want] of rows) assert.deepEqual(checkMark(t), want, why);
});

// what the engine's own snapshot said of a step on real stores (plan.finish, reopen, release, start again, a done refused, an override), field for field
test("the check's box by what the engine really says: a verdict that outlived its attempt is not worn", () => {
  const said: [string, Word, boolean, string | null, string | null, Box, CheckMark["tone"]][] = [
    ["to review: its check passed", "review", false, "red", "passed", "passed", "ok"],
    ["sent back from review, ready again", "ready", false, "red", "passed", "tells", "plain"],
    ["and red first ran on it again", "ready", false, "landed", "passed", "unrun", "dim"],
    ["an agent is redoing it", "running", false, "landed", "passed", "unrun", "dim"],
    ["landed", "done", false, "red", "passed", "passed", "ok"],
    ["reopened after it landed", "ready", false, "landed", "passed", "unrun", "dim"],
    ["landed again on the check it landed with", "done", true, "landed", "passed", "passed", "warn"],
    ["landed on a check that passed before the work", "done", true, "passes", "passed", "passed", "warn"],
    ["at work: its own done failed the check", "running", false, "red", "failed", "tells", "plain"],
    ["came back after its check failed", "came back", false, "red", "failed", "failed", "red"],
    ["at work again after that: the same fields as its own failed done", "running", false, "red", "failed", "tells", "plain"],
    ["at work: its check passed, its done was refused", "running", false, null, "passed", "unrun", "dim"],
    ["landed over a failed check by the person's word", "done", false, "red", "failed", "failed", "red"],
    ["your own: Mark done failed its check", "yours", false, "red", "failed", "failed", "red"],
    ["your own: done by hand, its check passed", "done", false, "red", "passed", "passed", "ok"],
  ];
  for (const [why, state, hollow, before, after, box, tone] of said) {
    const m = checkMark(step(state, { check: CHECK, hollow, checked: checked(before, after) }));
    assert.deepEqual([m.box, m.tone], [box, tone], why);
  }
});

test("whatever the snapshot says, the box agrees with the pane: its words are the pane's lines, a tick or a cross only for a verdict after the work that stands", () => {
  const stands: Record<string, Word[]> = { passed: ["done", "review"], failed: ["done", "review", "came back", "yours"] }; // not a step open to an attempt again
  for (const state of WORDS) for (const before of [null, "red", "passes", "outside", "environment", "landed", "a verdict of tomorrow"]) {
    for (const after of [null, "passed", "failed", "something else"]) for (const hollow of [false, true]) {
      const t = step(state, { check: CHECK, hollow, checked: checked(before, after) });
      const m = checkMark(t), at = `${state} · before ${before} · after ${after}${hollow ? " · hollow" : ""}`;
      const worn = stands[after ?? ""]?.includes(state) ?? false;
      // the pane's lines for the same fields: the verdict before the work as the snapshot gives it (`hollow` is `passes`
      // only where it gives none), the one after it where it stands, else what the pane says of a check still to run
      const pane = checkWords({ ...t, checked: checked(before ?? (hollow ? "passes" : null), worn ? after : null) });
      // and the lines the pane draws (main.ts `scopeTab`): the snapshot's own verdict before the work, the one after it only where it stands
      assert.deepEqual(checkLines(t), [checkWords(t)[0], pane[1]], `${at}: the pane's Done when`);
      for (const part of m.words ? m.words.split(" · ") : []) assert.ok(pane.some((x) => x.line === part), `${at}: “${part}” is not a line of the pane's`);
      assert.equal(m.box === "passed", worn && after === "passed", `${at}: a tick`);
      assert.equal(m.box === "failed", worn && after === "failed", `${at}: a cross`);
      if (worn) assert.ok(m.words.endsWith(checkWords(t)[1]!.line), `${at}: the verdict it wears is the pane's line for it`);
      else assert.doesNotMatch(m.words, /(passed|failed) after the work/, `${at}: no word of a verdict it does not wear`);
      if (hollow && m.box === "passed") assert.equal(m.tone, "warn", `${at}: a tick on a check that passed before the work warns`);
      if (m.box === "hollow") assert.ok(pane.some((x) => x.tone === "warn") && state !== "done" && state !== "review", `${at}: hollow`);
      if (m.box === "tells") assert.equal(checkWords(t)[0]!.tone, "red", `${at}: tells`);
      if (state === "done" || state === "review") assert.doesNotMatch(m.words, /not run|runs in a clean copy/, `${at}: a finished step is told nothing that has yet to happen`);
      if (m.tone === "red") assert.equal(after, "failed", `${at}: red is for a check that failed after the work`);
    }
  }
});

test("the goal's own check is ticked only once the goal itself is done", () => {
  const real = parseState(readFileSync(new URL("./fixtures/real-auto.json", import.meta.url), "utf8")); // auto's root sub-goal is the goal, with a check of its own
  const root = real.goals.find((g) => !g.parent && g.title === real.goal)!;
  assert.deepEqual([root.check, root.state, goalBox(root)], ["python3 -m unittest", "done", "passed"], "done, which the engine says only once that check passed");
  for (const state of ["open", "waiting", "running", "review", "", "passed"]) assert.equal(goalBox({ state }), "unrun", `${state}: nothing says it ran`);
});

test("a check is cut at its words: its first and what it runs on, else that alone; short ones are left alone; never longer than asked", () => {
  assert.equal(checkCut("uv run pytest -q tests/store/test_cache.py", 24), "uv … test_cache.py");
  assert.equal(checkCut("pytest tests/test_words.py", 22), "pytest … test_words.py");
  assert.equal(checkCut("python -m pytest tests/test_app.py -k log", 22), "python … test_app.py", "a path, not the flag's word after it");
  assert.equal(checkCut("./gradlew test --tests 'app.cookyourbooks.services.impl.RecipeLookupServiceImplTest'", 30), "RecipeLookupServiceImplTest", "a dotted test, by its own name");
  assert.equal(checkCut("./gradlew test --tests 'app.cookyourbooks.services.impl.RecipeLookupServiceImplTest'", 22), "RecipeLookup…ImplTest", "cut only when nothing whole fits, in its middle at its humps: its end says it is the test");
  // Alex's real plan: each test named by its own humps, never cut inside one, and still ending in Test; at 21 characters,
  // and at about the 24 a card's foot holds in the UI's font (it is measured)
  const real = (n: number) => ["RecipeLookup", "Librarian", "Cook", "Planner", "Transformer"].map((x) => checkCut(`./gradlew test --tests 'app.cookyourbooks.services.impl.${x}ServiceImplTest'`, n));
  assert.deepEqual(real(21), ["RecipeLookup…ImplTest", "LibrarianService…Test", "CookServiceImplTest", "PlannerService…Test", "Transformer…ImplTest"]);
  assert.deepEqual(real(24), ["RecipeLookupService…Test", "LibrarianServiceImplTest", "CookServiceImplTest", "PlannerServiceImplTest", "TransformerService…Test"]);
  assert.equal(checkCut("./gradlew test --tests 'app.cli.commands.GeneralCommandTests.unknownCommand_displaysUnknownMessage'", 21), "unknownCommand…");
  // Alex's CLI task runs three tests of one class: its card names that class and how many, never the last test as if it were the check
  const cli = "./gradlew test --tests 'app.cookyourbooks.cli.commands.GeneralCommandTests.quit_displaysGoodbyeAndExits' --tests 'app.cookyourbooks.cli.commands.GeneralCommandTests.exit_displaysGoodbyeAndExits' --tests 'app.cookyourbooks.cli.commands.GeneralCommandTests.unknownCommand_displaysUnknownMessage'";
  // short of room for `· 3 tests` it keeps the count as `×3` (a 240 px card's 27 characters), then the class alone
  assert.deepEqual([44, 30, 27, 22, 21, 12].map((n) => checkCut(cli, n)),
                   ["./gradlew … GeneralCommandTests · 3 tests", "GeneralCommandTests · 3 tests", "GeneralCommandTests ×3", "GeneralCommandTests ×3", "GeneralCommandTests", "GeneralComm…"]);
  assert.equal(checkCut("grep -q /greet README.md", 18), "grep … README.md", "a pattern with a slash is not a second test");
  assert.equal(checkCut("dotnet test App.Tests.csproj", 26), "dotnet … App.Tests.csproj", "a file's type is not a test's name");
  assert.equal(checkCut("grep -q greet README.md", 18), "grep … README.md");
  assert.equal(checkCut("grep -q greet README.md", 12), "README.md", "what it runs on alone, with no ellipsis before it");
  assert.equal(checkCut("npm test", 20), "npm test");
  assert.equal(checkCut("x".repeat(20), 20), "x".repeat(20), "exactly as long as asked: untouched");
  assert.deepEqual([checkCut(CHECK, 2), checkCut(CHECK, 1), checkCut(CHECK, 0), checkCut(CHECK, -3), checkCut(CHECK, Number.NaN)], ["t…", "…", "", "", ""]);
  for (const s of [CHECK, "a  b  c  d  e  f  g  h", "docker build -q .", "…………………………", "./gradlew test --tests 'a.b.c.SomeLongTestName'"]) for (let n = 0; n <= s.length + 2; n++) {
    const out = checkCut(s, n);
    assert.ok(out.length <= Math.max(0, n), `“${out}” is longer than ${n}`);
    if (n >= s.length) assert.equal(out, s);
    // never a word cut in two while a whole one would have fitted: what is cut is the last word, at its end
    if (n < s.length && out.endsWith("…")) assert.ok(!out.includes(" … "), `${n}: “${out}”`);
  }
  // what it is for: the preview's 24 checks read apart at a card's width, where a cut at the end left 16 of them the same
  const checks = big.tasks.map((t) => t.check).filter((c): c is string => c !== null);
  assert.equal(new Set(checks.map((c) => checkCut(c, 22))).size, new Set(checks).size);
  assert.equal(new Set(checks.map((c) => cut(c, 20))).size, 9);
});

test("a cut keeps a whole part of a word where one fills most of the room", () => {
  assert.equal(cutWhole("Input loop, command registry, quit and exit, harness wiring", 18), "Input loop…");
  assert.equal(cutWhole("quit and exit, harness wiring", 16), "quit and exit…");
  assert.equal(cutWhole('Application services: replace every "to be implemented', 44), 'Application services: replace every "to be…');
  assert.equal(cutWhole("CookServiceImpl.java", 18), "CookServiceImpl…");
  assert.equal(cutWhole("b ✓ kept: 4 lines against 12", 22), "b ✓ kept: 4 lines…");
  assert.equal(cutWhole("internationalisation", 10), "internati…", "no whole part fills enough: cut as it was");
  assert.equal(cutWhole("short", 10), "short");
  for (const s of ["RecipeLookupServiceImplTest", "a b c d e f g", "x_y_z.w-v"]) for (let n = 2; n <= s.length; n++) assert.ok(cutWhole(s, n).length <= n, `${s} at ${n}`);
  assert.deepEqual(wrap("Input loop, command registry, quit and exit, harness wiring", 176, (t) => t.length * 8, 2), ["Input loop, command", "registry, quit and…"]);
});

test("a path too long for its chip says its file; a folder's glob keeps its folder", () => {
  assert.equal(tailPath("src/main/java/app/services/impl/RecipeLookupServiceImpl.java"), "…/RecipeLookupServiceImpl.java");
  assert.equal(tailPath("api/create/**"), "…/create/**");
  assert.deepEqual(["README.md", "+1", "**", "files"].map(tailPath), ["README.md", "+1", "**", "files"]);
});

test("a title wraps at its words onto as many lines as it is given, the last cut", () => {
  const mono = (t: string) => t.length * 7;
  assert.deepEqual(wrap("make the app friendlier", 105, mono, 3), ["make the app", "friendlier"]);
  assert.deepEqual(wrap("Show the new Graphene plan on a wide tree by filling in", 105, mono, 3), ["Show the new", "Graphene plan", "on a wide tree…"]);
  assert.deepEqual(wrap("internationalisation everywhere", 105, mono, 3), ["internationali…"], "a first word too long for a line is cut on it");
  assert.deepEqual(wrap("", 105, mono, 2), []);
  for (const most of [1, 2, 3]) assert.ok(wrap("a b c d e f g h i j k l m n o p", 30, mono, most).length <= most);
});

test("after `done when`, the foot says the check cut at its words, or that a command step exits 0", () => {
  assert.equal(doneWhen(step("ready", { check: CHECK }), 24), "uv … test_cache.py");
  assert.equal(doneWhen(step("ready", { check: "gh pr create --draft --fill", command: "gh pr create --draft --fill" }), 20), "it exits 0");
  assert.equal(doneWhen(step("yours"), 20), "", "no check: the box's words say whose approval finishes it");
});

// ---- the files chip, the attempts ----
const FOUR = ["api/create/__init__.py", "api/create/handler.py", "api/create/totals.py", "api/create/validate.py"];
const stop = (path: string) => ({ path, at: "2026-11-21T14:02:11", how: "edit" });

test("the files chip says the latest fact: what it may change, what it has written, what was refused, what it wrote outside", () => {
  const working = step("running", { scope: ["api/create/**"], files: FOUR, filesN: 4, touched: FOUR.slice(1, 3) });
  const rows: [string, TaskX, ReturnType<typeof filesLine>][] = [
    ["not started: the files it may change", step("ready", { scope: ["store/cache.py", "tests/store/**"] }), { tone: "plain", mark: "file", text: "store/cache.py +1", refused: "" }],
    ["no files named: no chip", step("waiting"), { tone: "plain", mark: "", text: "", refused: "" }],
    ["working: how many of its files it has written", working, { tone: "working", mark: "edit", text: "2 of 4 files", refused: "" }],
    ["and how many writes were refused, apart", { ...working, stops: [stop("store/repo.py")] }, { tone: "working", mark: "edit", text: "2 of 4 files", refused: "1 refused" }],
    ["a file it created counts, and one file is a file", step("running", { scope: ["store/audit.py"], touched: ["store/audit.py"], stops: [stop("a"), stop("b")] }),
     { tone: "working", mark: "edit", text: "1 of 1 file", refused: "2 refused" }],
    ["working, nothing written yet", { ...working, touched: [] }, { tone: "working", mark: "edit", text: "0 of 4 files", refused: "" }],
    ["working under an older CLI, which counts no files: the scope, as today", step("running", { scope: ["api/list.py"] }), { tone: "plain", mark: "file", text: "api/list.py", refused: "" }],
    ["working where no file is there yet: the scope, and still the refused write", step("running", { scope: ["src/new/**"], stops: [stop("README.md")] }),
     { tone: "plain", mark: "file", text: "src/new/**", refused: "1 refused" }],
    ["the count is for a step at work: to review, the scope again", { ...working, state: "review", changed: FOUR.slice(1, 3), touched: [], stops: [stop("x")] },
     { tone: "plain", mark: "file", text: "api/create/**", refused: "" }],
    ["came back for a write outside its files: which", step("came back", { scope: ["api/cancel.py"], outside: ["store/repo.py"] }), { tone: "back", mark: "close", text: "wrote store/repo.py", refused: "" }],
    ["and how many more", step("came back", { scope: ["api/cancel.py"], outside: ["store/repo.py", "store/index.py", "README.md"] }),
     { tone: "back", mark: "close", text: "wrote store/repo.py +2", refused: "" }],
    ["came back for another reason: the scope", step("came back", { scope: ["api/cancel.py"] }), { tone: "plain", mark: "file", text: "api/cancel.py", refused: "" }],
    ["`outside` on a step that did not come back says nothing here", step("running", { scope: ["api/cancel.py"], outside: ["store/repo.py"] }),
     { tone: "plain", mark: "file", text: "api/cancel.py", refused: "" }],
    ["a command step keeps its own chip", step("ready", { check: "uv run pytest -q", command: "uv run pytest -q" }), { tone: "plain", mark: "", text: "", refused: "" }],
  ];
  for (const [why, t, want] of rows) assert.deepEqual(filesLine(t), want, why);
});

test("3 agents at once on a step set to attempts that has started none, not tries one after another; an attempt that started wears its own mark", () => {
  const ready = step("ready", { check: CHECK });
  const real = [{ letter: "a", state: "passed", why: "", lines: 41, model: "Nano", usd: 0.007, attempts: 1, idle: null, checkout: null },
                { letter: "b", state: "running", why: "", lines: 9, model: "Nano", usd: 0.002, attempts: 1, idle: 3, checkout: null }];
  const rows: [string, TaskX, number | null, string][] = [
    ["its own number", { ...ready, planned: 3 }, null, "3 agents at once"],
    ["unset on the step: the limits' number", ready, 2, "2 agents at once"],
    ["the step's number comes first, and one attempt is no news", { ...ready, planned: 1 }, 3, ""],
    ["nothing set anywhere", ready, null, ""],
    ["suggested and waiting steps too", step("proposed", { check: CHECK }), 3, "3 agents at once"],
    ["waiting", step("waiting", { check: CHECK, planned: 8 }), null, "8 agents at once"],
    ["no check: it runs as one agent", step("ready", { planned: 3 }), null, ""],
    ["a command step runs once", step("ready", { check: "uv run pytest -q", command: "uv run pytest -q" }), 3, ""],
    ["started: its real attempts are its chips", step("running", { check: CHECK, planned: 3, forks: real }), 3, ""],
    ["working as one agent", step("running", { check: CHECK, planned: 3 }), null, ""],
    ["landed", step("done", { check: CHECK, planned: 3 }), 3, ""],
  ];
  for (const [why, t, limit, want] of rows) assert.equal(attemptsMark(t, limit), want, why);
  assert.equal(attemptsWhy(3), "3 agents work on it at once, each in its own copy; its check keeps one. About 3× the cost.", "its hover says what it costs, in the pane stepper's words");
  assert.deepEqual(["running", "passed", "gave up", "failed", "ended", "", "waiting"].map((state) => forkMark({ state })),
                   ["working", "landed", "ended", "ended", "ended", "waiting", "waiting"]);
});

// ---- a card's status line ----
test("a card's status says its state first and what its other parts do not: a question on it, no attempts as words; what a suggestion covers is its title's second line", () => {
  const real = parseState(readFileSync(new URL("./fixtures/real-auto.json", import.meta.url), "utf8"));
  const race = parseState(readFileSync(new URL("./fixtures/graph-race.json", import.meta.url), "utf8"));
  // what each suggestion covers, as its planner wrote it past its title and a colon; a full text in any other shape says nothing
  assert.deepEqual([covers({ title: "Librarian service", full: "Librarian service: collections, JSON import, ingredient search" }),
                    covers({ title: "the export", full: "Export: CSV for the weekly report" }),
                    covers({ title: "Recipe lookup by title or short ID", full: "Recipe lookup by title or short ID" }),
                    covers({ title: "hello says hello", full: "hello says hello to the person by name" }),
                    covers({ title: "the export", full: "Write the export: CSV for the weekly report" })],
                   ["Collections, JSON import, ingredient search", "CSV for the weekly report", "", "", ""]);
  // a task sent back with a note says so, not ready, as if no agent had touched it
  assert.equal(cardLine(step("ready", { note: "the test only covers one case" }), 40), "sent back");
  assert.notEqual(cardLine(step("ready"), 40), "sent back");
  const suggested = (title: string, full: string) => cardLine(step("proposed", { title, full, check: CHECK }), 60);
  assert.equal(suggested("Planner service", "Planner service: shopping list and Markdown export"), "suggested", "the row says one thing on every suggestion: what it covers is a line of its own");
  assert.equal(suggested("Planner service", "Planner service"), "suggested");
  // on Alex's plan, in a card's line (28 characters): whole items where they fill most of it, else as many whole words
  // as fit, so Planner keeps its Markdown export; never ending on `and…`
  const cards = (full: string, n = 28) => coversIn(covers({ title: full.slice(0, full.indexOf(":")), full }), n);
  assert.deepEqual([cards("Transformer service: scale, convert, house conversions, unit names"),
                    cards("Planner service: shopping list and Markdown export"),
                    cards("Librarian service: collections, JSON import, ingredient search"),
                    cards("the export: a weekly report of every order shipped")],
                   ["Scale, convert, house…", "Shopping list and Markdown…", "Collections, JSON import…", "A weekly report of every…"]);
  assert.equal(cards("Planner service: shopping list and Markdown export", 22), "Shopping list…", "not `Shopping list and…`");
  assert.equal(coversIn("Internationalisation", 10), "", "not even a word fits: nothing");
  // a question on a suggestion is the line's news, as on a step at work
  assert.equal(cardLine(step("proposed", { title: "greet route", full: "greet route: a /greet route", check: CHECK }), 24, "which port does the dev server take?"), "asks you: which port…");
  // the race's main card wears the filled diamond for the question on it: it says so, with the question, and not `agent 3 · 3 attempts`
  const greet = race.tasks.find((t) => t.id === "greet")!, q = race.questions.find((x) => x.about === "greet")!.text;
  assert.equal(stateMark(greet), "you");
  assert.equal(cardLine(greet, 60, q), "asks you: which port does the dev server take?");
  assert.equal(cardLine(greet, 24, q), "asks you: which port…");
  assert.equal(cardLine(greet, 60), "working · agent 3 · $0.31", "no question: working first, its attempts are its rows");
  assert.equal(cardLine({ ...greet, usd: null }, 60), "working · agent 3", "a practice run's card has no cost to say");
  assert.equal(cardLine(step("running", { agent: "4", idle: 20 }), 60), "working · agent 4 · 20 s quiet");
  assert.equal(cardLine(step("review", { check: CHECK }), 60, "which port?"), "to review", "to review is its own news: the question is the pane's");
  // the rest say what words.ts says of them
  for (const t of [...race.tasks, ...real.tasks].filter((x) => !["proposed", "running"].includes(x.state))) assert.equal(cardLine(t, 40), sub(t, 40), t.id);
});

// ---- the one act ----
test("a full card wears one act, the pane's first main one, and never Accept; a replay wears none", () => {
  const pr = step("yours", { check: "gh pr create --draft", command: "gh pr create --draft", leaves: true });
  const rows: [string, TaskX, [string, string] | null][] = [
    ["to review, its changes not opened in this window: they are the act, as Home's", step("review", { check: CHECK }), ["Open changes", "openDiff"]],
    ["came back", step("came back", { check: CHECK }), ["Help it…", "handBack"]],
    ["past the line", pr, ["Approve and run", "markDone"]],
    ["a step of your own", step("yours"), ["Mark done", "markDone"]],
    ["a step of your own with a check", step("yours", { check: CHECK, needs_you: true }), ["Mark done", "markDone"]],
    ["suggested: accepting the plan is one act for them all", step("proposed", { check: CHECK }), null],
    ["working", step("running", { check: CHECK }), null],
    ["working, and a write was stopped: the run waits on the person to allow it", step("running", { check: CHECK, needs_you: true, stopped: ["README.md"] }), ["Allow the write…", "handBack"]],
    ["working, a snapshot that says needs_you and names no stopped write: nothing to allow", step("running", { check: CHECK, needs_you: true }), null],
    ["ready", step("ready", { check: CHECK }), null], ["waiting", step("waiting", { check: CHECK }), null], ["landed", step("done", { check: CHECK }), null],
    ["a command step this side of the line runs by itself", step("ready", { check: "uv run pytest -q", command: "uv run pytest -q" }), null],
    ["a step past the line that has not come up", { ...pr, state: "waiting" }, null],
  ];
  for (const [why, t, want] of rows) {
    const b = cardAct(t, false);
    assert.deepEqual(b && [b.label, b.act], want, why);
    assert.equal(cardAct(t, true), null, `${why}: a replay is watched`);
    if (b) assert.deepEqual(b, actsFor(t, false).find((x) => x.main), `${why}: the pane's own button, not a second one`);
  }
  // its changes opened in this window, a task to review wears Approve, as its pane does, not Open changes again
  const opened = cardAct(step("review", { check: CHECK }), false, true);
  assert.deepEqual(opened && [opened.label, opened.act], ["Approve", "signOff"]);
  assert.deepEqual(opened, actsFor(step("review", { check: CHECK }), false, true).find((x) => x.main));
});

test("Mark done on a step of your own: the pane offers it, the host lets it through, and it runs `graphene node done` on that step", () => {
  const mine = big.tasks.find((t) => t.state === "yours")!;
  const acts = actsFor(mine, false);
  assert.deepEqual(acts.filter((b) => b.act === "markDone").map((b) => [b.label, b.main, b.title]),
                   [["Mark done", true, "you did it yourself: graphene node done finishes it, it has no check to run"]]);
  assert.equal(acts[0]!.act, "markDone", "its first button");
  assert.match(actsFor({ ...mine, check: "npm test" }, false)[0]!.title, /graphene node done runs its check first/);
  assert.ok(acts[0]!.title.includes(`graphene ${markDone(mine.id).slice(0, 2).join(" ")}`), "the hover names the command the click runs");
  assert.deepEqual(check({ type: "act", act: "markDone", id: mine.id }, { state: big }), { type: "act", act: "markDone", id: mine.id, target: undefined, fork: undefined });
  assert.equal(check({ type: "act", act: "markDone", id: mine.id }, { state: { ...big, replay: { shown: "a replay", day: "", repository: "" } } }), null, "not in a replay");
  assert.deepEqual(markDone(mine.id), ["node", "done", mine.id]);
  // one markDone row a step, whichever it is: past the line it approves and runs, and no other state offers it
  for (const state of WORDS) assert.equal(actsFor(step(state, { check: CHECK }), false).filter((b) => b.act === "markDone").length, state === "yours" ? 1 : 0, state);
  assert.deepEqual(actsFor(step("yours", { leaves: true, command: "git push", check: "git push" }), false).filter((b) => b.act === "markDone").map((b) => b.label), ["Approve and run"]);
});

test("Allow the write on a working step the gate stopped: the pane offers it, the host lets it through, and the pick it opens widens that step", () => {
  const blocked = step("running", { id: "audit", check: CHECK, scope: ["store/audit.py"], needs_you: true, stopped: ["store/repo.py", "README.md"] });
  assert.deepEqual(actsFor(blocked, false).filter((b) => b.main), [{ label: "Allow the write…", act: "handBack", icon: "check", main: true,
    title: "it was stopped writing README.md, outside its files: graphene node widen lets it" }]);
  assert.ok(actsFor(blocked, false)[0]!.title.includes(`graphene ${widen(blocked.id).slice(0, 2).join(" ")}`), "the hover names the command the pick runs");
  const plan = { ...big, tasks: [blocked] };
  assert.deepEqual(check({ type: "act", act: "handBack", id: blocked.id }, { state: plan }), { type: "act", act: "handBack", id: blocked.id, target: undefined, fork: undefined });
  assert.equal(check({ type: "act", act: "handBack", id: blocked.id }, { state: { ...plan, replay: { shown: "a replay", day: "", repository: "" } } }), null, "not in a replay");
  // graphene.handBack takes a working step with a stopped write (needsView.ts) and asks with these moves: the widen alone
  assert.deepEqual(offerWords(blocked).map((m) => [m.label, m.argv]), [["Widen its scope to README.md", widen(blocked.id)]]);
  assert.deepEqual(actsFor({ ...blocked, stopped: [] }, false).filter((b) => b.main), [], "the write allowed, `stopped` empties: the button goes");
  // the chip joins the overview to the act: every step it counts wears one, as the engine sends each state
  const sent = [...WORDS.map((w) => step(w, { check: CHECK, needs_you: ["review", "came back", "yours", "proposed"].includes(w) })), blocked,
                step("yours", { id: "pr", check: "git push", command: "git push", leaves: true, needs_you: true })];
  for (const t of sent) assert.equal(cardAct(t, false) !== null, wanting([t]).length === 1, `${t.id} (${t.state})`);
});

// ---- the preview's plan (?fixture=big): every new mark is on it, from values a current CLI would send ----
test("the repo-sized fixture shows every mark, from what a current snapshot says", () => {
  const at = (id: string) => big.tasks.find((t) => t.id === id)!;
  // the cockpit's own rule for `needs_you` (cockpit/model.py), so a step of your own carries it as a real snapshot does
  for (const t of big.tasks) assert.equal(t.needs_you, ["review", "came back", "yours", "proposed"].includes(t.state) || (t.state === "running" && t.stopped.length > 0), t.id);
  assert.equal(big.scoreboard.need_you, big.questions.length + big.tasks.filter((t) => t.needs_you).length);
  // the engine reads a step behind an unmet need as waiting, the person's own too (plan.reads), and `node done` on it is refused
  for (const t of big.tasks) if (t.state !== "waiting" && t.state !== "proposed") assert.deepEqual(t.needs.filter((n) => at(n).state !== "done"), [], `${t.id} is ${t.state} behind an unmet need`);
  assert.deepEqual(big.edges.map(([a, b]) => `${a}>${b}`).sort(), big.tasks.flatMap((t) => t.needs.map((n) => `${n}>${t.id}`)).sort(), "an edge a need, and no other");
  assert.deepEqual(legend(big.tasks), [["you", "to review", 1], ["back", "needs help", 1], ["yours", "yours", 1], ["working", "working", 3],
                                       ["landed", "done", 5], ["ready", "ready", 3], ["waiting", "waiting", 11], ["suggested", "suggested", 1]]);
  const all = tally(big.tasks);
  assert.deepEqual([all.landed, all.total, all.wants.map((w) => w.text)], [5, 26, ["1 to review", "1 needs help", "1 yours"]]);
  assert.deepEqual(goalCells(big.tasks, big.goals).map((g) => `${g.title}: ${g.marks.join(" ")}`), [
    "the store keeps orders: landed landed landed you working waiting",
    "the API serves them: landed back working working ready waiting waiting waiting",
    "the pages show them: yours ready waiting waiting waiting waiting",
    "it runs in CI: landed ready waiting",
    "the docs say so: waiting waiting suggested",
  ]);
  assert.deepEqual(wanting(big.tasks), ["cache", "cancel", "a11y"]);
  // the chip counts the tasks to act on, not the engine's need_you (which has every suggested task and question in it)
  assert.equal(wantingLine(wanting(big.tasks).length), "3 tasks need you · show the next");
  // the check's box, by state: landed and to review ticked, at work and ready telling, one ready step hollow, the rest not run
  const boxes = (state: Word) => [...new Set(big.tasks.filter((t) => t.state === state && t.check).map((t) => checkMark(t).box))].sort();
  assert.deepEqual([boxes("done"), boxes("review"), boxes("running"), boxes("came back"), boxes("ready"), boxes("waiting")],
                   [["passed"], ["passed"], ["tells"], ["tells"], ["hollow", "tells"], ["unrun"]]);
  assert.deepEqual(checkMark(at("docker")), { box: "hollow", tone: "warn", words: "passed before the work: it proves nothing yet" });
  assert.deepEqual([checkMark(at("a11y")).box, checkMark(at("changelog")).box], ["approval", "approval"]);
  // the files chip's three other facts
  assert.deepEqual(filesLine(at("create")), { tone: "working", mark: "edit", text: "2 of 4 files", refused: "" });
  assert.deepEqual(filesLine(at("audit")), { tone: "working", mark: "edit", text: "1 of 1 file", refused: "1 refused" });
  assert.equal(stateMark(at("audit")), "working", "the refused write was its first attempt's: nothing is stopped in the one going now");
  assert.deepEqual(filesLine(at("cancel")), { tone: "back", mark: "close", text: "wrote store/repo.py", refused: "" });
  // 3 agents at once where the limits' three have not started; the two races under way keep their rows
  for (const t of big.tasks) assert.equal(attemptsMark(t, big.envelope.forks), ["ready", "waiting"].includes(t.state) ? "3 agents at once" : "", t.id);
  assert.deepEqual(big.tasks.filter((t) => cardAct(t, false)).map((t) => `${t.id}: ${cardAct(t, false)!.label}`), ["cache: Compare", "cancel: Help it…", "a11y: Mark done"]);
  // Compare, in a word, so the race's `to review` beside it is whole; the pane's own act otherwise, its hover saying what it compares
  const race = big.tasks.find((t) => t.id === "cache")!;
  assert.deepEqual(cardAct(race, false), { ...actsFor(race, false).find((x) => x.main)!, label: "Compare" });
});

test("a command step's box says what its pane says: the workflow fixture's two, and the pane's own lines", () => {
  const wf = parseState(readFileSync(new URL("./fixtures/workflow.json", import.meta.url), "utf8"));
  const suite = wf.tasks.find((t) => t.id === "suite-48")!, pr = wf.tasks.find((t) => t.id === "pr-48")!;
  assert.deepEqual(checkMark(suite), { box: "passed", tone: "ok", words: "it ran, and exited 0" });
  assert.deepEqual(checkMark(pr), { box: "unrun", tone: "dim", words: "it runs when you approve it" });
  assert.deepEqual([stateMark(suite), stateMark(pr), cardAct(pr, false)?.label, doneWhen(pr, 20), filesLine(pr).text], ["landed", "you", "Approve and run", "it exits 0", ""]);
  // the pane's Done when is drawn from this module (`checkLines`; a command step's from `checkMark`): the page
  // reads no verdict of its own, so it cannot say one the card does not wear
  assert.doesNotMatch(readFileSync(new URL("../src/graph/main.ts", import.meta.url), "utf8"), /checkWords|checked\.after/);
});

test("the frame's hand-written fixtures: the header's totals count the cards each one draws, as the legend does", () => {
  for (const name of ["agents", "run-plan", "run-working", "run-review"]) {
    const s = parseState(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
    const marks = s.tasks.filter((t) => t.card).map(stateMark), n = (...m: Mark[]) => marks.filter((x) => m.includes(x)).length;
    assert.deepEqual(s.totals && [s.totals.done, s.totals.working, s.totals.waiting, s.totals.needsYou],
                     [n("over"), n("working"), n("waiting", "ready"), n("you", "yours", "back")], name);
  }
});

import { PAGE_DOTS, pageDots } from "../src/graph/marks.ts";
test("a session's or a run's legend lists what its cards have, each only when one has it", () => {
  const card = (state: string, tests = "", extra = {}) => ({ state, needs_you: false, leaves: false, card: { kind: "step", receipt: tests ? { tests } : null }, ...extra }) as never;
  const words = (ts: never[], drafts = 0) => pageDots(ts, drafts).map(([k, w]) => `${k}:${w}`);
  assert.deepEqual(words([card("done", "passed"), card("done"), card("running", "", { needs_you: true })]), ["landed:passed", "over:done", "you:needs you"]);
  assert.deepEqual(words([card("running"), card("came back", "failed"), card("done", "unseen")]), ["over:done", "working:working", "back:failed", "unseen:result not seen"]);
  assert.deepEqual(words([], 3), ["suggested:drafted"]);
  assert.deepEqual(words([]), []);
});

test("the ? says what a page's marks mean as well as its keys, a line each, short enough to read at a glance", () => {
  const said = PAGE_MARKS.map(([m, w]) => `${m}: ${w}`).join("\n");
  for (const re of [/Claude Code/, /subagent/, /workflow/, /drafted/, /working/, /needs you/, /tick: a test pass that was seen/, /solid/, /dashed/, /dotted/,
                    /files/, /check/, /badge/, /leaves your machine/, /Stop after the plan/]) assert.match(said, re);
  assert.ok(PAGE_MARKS.every(([m, w]) => m.length + w.length <= 110), "a row reads in one breath");
  // and every dot the legend can show, so a canvas too short for the legend still has its key there (main.ts `help`)
  const all = (t: string) => ({ state: t === "running" ? "running" : "done", needs_you: false, leaves: false, card: { kind: "step", receipt: { tests: t } } }) as never;
  const shown = pageDots([all("passed"), all(""), all("running"), all("failed"), all("unseen"), { ...(all("running") as object), needs_you: true } as never], 1).map(([k]) => k);
  assert.deepEqual(shown, PAGE_DOTS.map(([k]) => k), "the legend shows only dots the help has");
  assert.match(readFileSync(new URL("../src/graph/main.ts", import.meta.url), "utf8"), /for \(const \[kind, word\] of PAGE_DOTS\)/);
});

test("a question's badge gives what it goes by the room and cuts the question first; its hover keeps both whole", () => {
  // two answers that begin alike, on a badge 200 wide: each answer whole, the question cut to what is left
  assert.equal(askedRoom(200, 120), 80);
  assert.equal(askedRoom(200, 190), 50, "a long answer leaves the question a quarter, its start");
  assert.equal(askedRoom(200, 40), 160, "a short one leaves it the rest");
  const q = { text: "Should parse('90') read seconds or minutes?", options: ["Accept as seconds", "Accept as minutes"], default: "Accept as seconds" };
  assert.equal(badgeHover({ ...q, answer: "Accept as minutes" }),
               "Should parse('90') read seconds or minutes? (Accept as seconds, Accept as minutes): answered Accept as minutes. A click: its answers, in its step's pane");
  assert.match(badgeHover(q), /: default Accept as seconds\./);
});
