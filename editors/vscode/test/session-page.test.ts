// What the graph's page says of a page of sessions (src/graph/words.ts, marks.ts): the one renderer, a second source.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cardAct, cardLine, cornerMark, filesLine, legend, receiptFoot, receiptMark, stateMark } from "../src/graph/marks.ts";
import { actsFor, headerFor, receiptLine, sessionChips, sessionsLine, sub, testsWords, who } from "../src/graph/words.ts";
import { parseState } from "../src/state.ts";

const fixture = (name: string) => parseState(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

test("a page of one session: its title, who and what it is doing, and no stages to be at", () => {
  const s = fixture("session"), h = headerFor(s);
  assert.equal(h.goal, "Review the parser and the printer, each on its own, then run the release workflow.", "its title whole: the header's width cuts it");
  assert.equal(h.auto, "Claude Code · working · main · 1 file changed · ran no tests"); // and its receipt as a whole
  assert.deepEqual(h.stages, []); // a session is not a plan to start
});

test("a page of two sessions says how many, and what they are doing between them", () => {
  const s = fixture("sessions");
  assert.equal(headerFor(s).goal, "2 sessions");
  assert.equal(headerFor(s).auto, "2 working");
  const [a, b] = s.sessions!;
  assert.equal(sessionsLine([{ ...a!, status: "needs you" }, { ...b!, status: "idle" }]), "1 need you · 1 idle");
  assert.equal(sessionsLine([{ ...a!, error: "cannot read /x/s.jsonl: EACCES" }, b!]), "cannot read /x/s.jsonl: EACCES"); // a file it cannot read: one line
});

test("a session's card says what its border does not, then what it is doing; its files are what it wrote", () => {
  const s = fixture("sessions"), by = (title: string) => s.tasks.find((t) => t.title.startsWith(title))!;
  assert.equal(cardLine(by("Fix the word counter"), 60), "Fixed, and both tests pass.", "no leading done: its border says it");
  assert.equal(cardLine(by("/review"), 60), "interrupted · $ git diff --stat");
  assert.equal(cardLine(by("Now make it count"), 60), "29 s quiet · $ python3 -m unittest");
  assert.equal(cardLine(by("Say it in the README"), 60), "not started");
  assert.equal(sub(by("Now make it count"), 60), "29 s quiet · $ python3 -m unittest"); // and as a lane, in a narrow tab
  assert.equal(cardLine({ ...by("Fix the word counter"), note: "" }, 60), "", "a bare done has no line");
  assert.deepEqual(filesLine(by("Fix the word counter")), { tone: "plain", mark: "edit", text: "wordcount.py +1", refused: "" });
  assert.deepEqual(filesLine(by("/review")), { tone: "plain", mark: "", text: "", refused: "" }); // it wrote nothing: no chip
  assert.equal(stateMark(by("Now make it count")), "working");
  // watched: no card of a session asks anything of a plan
  assert.ok(s.tasks.every((t) => cardAct(t, true) === null && actsFor(t, true).length === 0));
});

test("a card's foot is its receipt: a tick only for a pass that was seen, and the three states said as they are", () => {
  const s = fixture("sessions"), by = (title: string) => s.tasks.find((t) => t.title.startsWith(title))!.card!.receipt!;
  const passed = by("Fix the word counter");
  assert.deepEqual([receiptMark(passed).box, receiptMark(passed).tone, receiptFoot(passed, 60)], ["passed", "ok", "unittest passed"]);
  assert.equal(receiptMark(passed).words, "unittest passed: its output says Ran 2 tests in 0.001s, OK"); // the hover says what decided it
  assert.equal(receiptLine(passed), "2 files changed · unittest passed");
  const none = by("/review"); // it ran git diff, and no test, and wrote nothing: there was nothing to test
  assert.deepEqual([receiptMark(none).box, receiptMark(none).tone, receiptFoot(none, 60)], ["unrun", "dim", ""]);
  const out = by("Now make it count"); // its test run is still out: no result yet, no tick
  assert.deepEqual([receiptMark(out).box, testsWords(out), testsWords({ ...out, changed: [{ file: "wordcount.py", how: "edited", outside: false }] })], ["unrun", "", "ran no tests"]);
  const failed = { ...passed, tests: "failed" as const, checks: [{ ...passed.checks[0]!, verdict: "failed" as const, why: "its output says FAILED (" }], flags: [{ kind: "push" as const, line: "git push", note: "", guess: false }] };
  assert.deepEqual([receiptMark(failed).box, receiptMark(failed).tone, receiptFoot(failed, 60)], ["failed", "red", "unittest failed"]); // its flag is the badge over the card
  const idle = { ...passed, tests: "none" as const };
  assert.deepEqual([receiptFoot(idle, 60), receiptFoot(idle, 60, true)], ["ran no tests", ""]); // never while it works
  const unseen = { ...passed, tests: "unseen" as const, checks: [{ ...passed.checks[0]!, verdict: "unseen" as const }] };
  assert.deepEqual([receiptMark(unseen).box, receiptMark(unseen).tone, receiptFoot(unseen, 60)], ["hollow", "warn", "unittest ran, result not seen"]);
  assert.deepEqual([receiptMark(null).box, receiptFoot(null, 60)], ["unrun", ""]); // a plan's step: no receipt, no foot
});

test("a session's card that is over wears no tick of its own, and its tile says who worked on it", () => {
  const s = fixture("session"), by = (title: string) => s.tasks.find((t) => t.title.startsWith(title))!;
  // over is over: a dot in the legend, nothing on the card's corner. The tick is its foot's, for a test seen to pass
  assert.deepEqual([stateMark(by("Review the parser and")), cornerMark(by("Review the parser and"))], ["over", ""]);
  assert.deepEqual([stateMark(by("Review the printer")), cornerMark(by("Review the printer"))], ["working", "working"]);
  assert.deepEqual(legend(s.tasks), [["working", "working", 2], ["over", "done", 4]]); // the workflow's agent is a card of its own
  assert.deepEqual(stateMark(fixture("running").tasks.find((t) => t.state === "done")!), "landed"); // a plan's task that landed still wears its tick
  // who: the session's agent on a request, S on a subagent, W on a workflow
  assert.deepEqual(who(by("Review the parser and"), ""), { kind: "claude", mark: "C", label: "Claude Code" });
  assert.deepEqual(who(by("Review the printer"), ""), { kind: "sub", mark: "S", label: "a subagent (Explore)" });
  assert.deepEqual(who(by("release-check"), ""), { kind: "sub", mark: "W", label: "a workflow's agents" });
  assert.equal(who({ ...by("Review the parser and"), agent: "Codex" }, "").mark, "X");
});

test("a plan's snapshot says nothing of sessions, and reads as it did", () => {
  const s = fixture("running");
  assert.equal(s.sessions, undefined);
  assert.ok(s.tasks.every((t) => t.card === undefined));
  assert.ok(headerFor(s).stages.length > 0);
});

test("a page of one session: its line says who, status, branch and files, and what is worth a look is at most three chips and +N", () => {
  const one = fixture("sessions").sessions![0]!;
  const f = (kind: "delete" | "force" | "push" | "outside the folder", n = 1) => Array.from({ length: n }, () => ({ kind, line: `${kind} x`, note: "", guess: false }));
  const receipt = { changed: [{ file: "a.py", how: "edited" as const, outside: false }, { file: "b.py", how: "edited" as const, outside: false }],
                    checks: [{ tool: "pytest", kind: "test" as const, command: "pytest", verdict: "unseen" as const, why: "", at: "" }],
                    tests: "unseen" as const, flags: [...f("outside the folder", 6), ...f("force"), ...f("delete", 22), ...f("push", 7)] };
  const s = { ...one, status: "idle" as const, branch: "main", requests: 1, receipt };
  assert.equal(sessionsLine([s]), "Claude Code · idle · main · 2 files changed");
  const chips = sessionChips([s]);
  assert.deepEqual(chips.map((c) => [c.text, c.tone]), [["pytest ran, result not seen", "warn"], ["wrote outside the folder ×6", "bad"], ["used --force", "bad"], ["+29 more", "more"]]);
  assert.equal(chips.at(-1)!.title, "deleted files ×22 · pushed ×7");
  assert.deepEqual(sessionChips([s, s]), []); // a page of several: its line counts them
  assert.deepEqual(sessionChips([{ ...s, receipt: { ...receipt, tests: "passed" as const, flags: [] } }]), []);
  assert.equal(sessionsLine([{ ...s, receipt: { ...receipt, tests: "passed" as const, checks: [{ ...receipt.checks[0]!, verdict: "passed" as const }], flags: [] } }]), "Claude Code · idle · main · 2 files changed · pytest passed");
});
