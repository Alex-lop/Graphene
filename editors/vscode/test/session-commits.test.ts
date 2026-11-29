// A session's commits as its cards (src/sessions/commits.ts, snapshot.ts `groups`), on a hand-made file
// (test/fixtures/sessions/commits.jsonl) and on lines made here.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, symlinkSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { commitsOf, pushes, saidMade } from "../src/sessions/commits.ts";
import { empty, fold, type Call } from "../src/sessions/model.ts";
import { GROUPS, groups, lead, snapshot, type Commit } from "../src/sessions/snapshot.ts";
import { at, read } from "./sessions.ts";

const CWD = "/work/app";
const subjects = (line: string) => commitsOf(line, CWD).map((c) => [c.subject, c.amend]);

test("a commit's subject is read out of its command however the message was passed", () => {
  assert.deepEqual(subjects('git add a && git commit -q -m "words: one" -m "a body"'), [["words: one", false]]);
  assert.deepEqual(subjects("git commit -qm 'two'"), [["two", false]]);
  assert.deepEqual(subjects('git commit --message="three"'), [["three", false]]);
  assert.deepEqual(subjects(`git commit -m "$(cat <<'EOF'\nfour\n\nits body\nEOF\n)"`), [["four", false]]);
  assert.deepEqual(subjects("git commit -F - <<'EOF'\nfive\n\nbody\nEOF"), [["five", false]]);
  assert.deepEqual(subjects("git commit -F /tmp/msg.txt"), [["", false]]); // a file's words are not in the line: git's output says them
  assert.deepEqual(subjects('git -C . -c user.name="A B" commit -q -m six'), [["six", false]]);
  // a function that commits, called once a commit
  assert.deepEqual(subjects('c() { git add "${@:2}" && git commit -q -m "$1"; }; c "seven" a.py && c "eight" b.py'), [["seven", false], ["eight", false]]);
  assert.deepEqual(subjects("git commit -q --amend --no-edit && git commit --fixup abc1234"), [["", true], ["", true]]);
});

test("a commit in another folder is not the session's, and a commit named in quotes is no commit", () => {
  assert.deepEqual(subjects('cd /tmp/scratch && git commit -qm "theirs"'), []);
  assert.deepEqual(subjects('S=/tmp/scratch && cd $S && git commit -qm "theirs"'), []);
  assert.deepEqual(subjects('git -C /elsewhere commit -m "theirs"'), []);
  assert.deepEqual(subjects('R=$(mktemp -d) && cd $R && git commit -qm "a folder the line does not say"'), []);
  assert.deepEqual(subjects('cd /work/app/sub && git commit -qm "below it"'), [["below it", false]]);
  // the session's folder by another name of the same folder (/tmp is /private/tmp on a Mac): a link to it here
  const real = realpathSync(mkdtempSync(path.join(os.tmpdir(), "gr-commits-"))), link = `${real}-link`;
  symlinkSync(real, link);
  assert.deepEqual(commitsOf(`cd ${link} && git commit -qm "the same folder"`, real).map((c) => c.subject), ["the same folder"]);
  assert.deepEqual(subjects('R=/work/app/scratch && mkdir -p $R && cd $R && git init -q && git commit -qm "a scratch repository below it"'), []);
  assert.deepEqual(subjects('cd sub && git commit -m "mine, below the folder"'), [["mine, below the folder", false]]);
  assert.deepEqual(subjects(`grep -n "git commit -m x" README.md && echo 'git commit -m y'`), []);
  assert.deepEqual(subjects("python3 - <<'EOF'\nprint('git commit -m z')\nEOF"), []);
});

test("a push is a git push among the line's commands; git's own words name the commits it made", () => {
  assert.equal(pushes("git -c credential.helper= -c credential.helper='!gh auth git-credential' push -q origin HEAD"), true);
  assert.equal(pushes('npm test && git push'), true);
  assert.equal(pushes('grep -rn "git push" README.md'), false);
  assert.deepEqual(saidMade("[main 1a2b3c4] a subject\n 1 file changed"), [{ sha: "1a2b3c4", subject: "a subject" }]);
  assert.deepEqual(saidMade("[main (root-commit) 1a2b3c4] first"), [{ sha: "1a2b3c4", subject: "first" }]);
});

test("a session's commits as groups: a push closes one, and so does the end of a request; an amend is said on the commit it changed", async () => {
  const m = await read("commits.jsonl");
  assert.deepEqual(groups(m).map((g) => [g.turn, g.pushed, g.commits.map((c) => [c.subject, c.amended])]), [
    [1, true, [["words: a hyphenated word counts once", 0], ["tests: two hyphens in a row are two words", 1]]],
    // a commit that failed made none, one in /tmp/scratch is not this folder's, and one an agent made is the session's
    [2, false, [["slug: lowercase words joined by hyphens", 0], ["docs: how a slug is made", 0]]],
  ]);
});

const LOG = [
  { sha: "a".repeat(40), at: "2026-11-24T10:00:04.000Z", subject: "words: a hyphenated word counts once" },
  // the amended one is in the log under its subject; a hook's commit after the push is no call's
  { sha: "b".repeat(40), at: "2026-11-24T10:00:06.000Z", subject: "tests: two hyphens in a row are two words" },
  { sha: "c".repeat(40), at: "2026-11-24T10:01:05.500Z", subject: "chore: a formatter's commit, from a hook" },
  // the second request's two are not in it: reset away since
];

test("git's log, where it was read: a commit no call made joins in its time, and one reset away says so", async () => {
  const m = await read("commits.jsonl");
  assert.deepEqual(groups(m, LOG).map((g) => g.commits.map((c) => [c.subject, c.call ? "call" : "log", c.gone])), [
    [["words: a hyphenated word counts once", "call", false], ["tests: two hyphens in a row are two words", "call", false]],
    [["chore: a formatter's commit, from a hook", "log", false], ["slug: lowercase words joined by hyphens", "call", true], ["docs: how a slug is made", "call", true]],
  ]);
});

test("a session's commits are its cards: a group a card, fanning out from the request that led to them as its agents do", async () => {
  const m = await read("commits.jsonl");
  const s = snapshot([m], at("2026-11-24T10:05:00.000Z"));
  assert.deepEqual(s.tasks.map((t) => [t.card!.kind, t.title, t.note, t.card!.says]), [
    ["request", "Count hyphenated words as one, and commit as you go.", "Committed and pushed.", "done"],
    ["commit", "words: a hyphenated word counts once", "2 commits", "pushed"], // pushed is what the card says, once: its line reads "pushed · 2 commits"
    ["request", "Now a slug, and have an agent write its docs.", "The slug is in, and its docs.", "done"],
    ["commit", "slug: lowercase words joined by hyphens", "2 commits", "committed"],
    ["subagent", "Write the slug docs", "done", "done"], // the agent stays a card under the request
  ]);
  const [, first, , second] = s.tasks;
  assert.equal(first!.full, "words: a hyphenated word counts once\ntests: two hyphens in a row are two words  (amended once)");
  // its files and its checks: what the session wrote and ran since the commit before
  assert.deepEqual([first!.changed, first!.card!.receipt!.tests], [["wordcount.py", "tests/test_wordcount.py"], "passed"]);
  assert.deepEqual([second!.changed, second!.card!.receipt!.checks.map((c) => c.verdict)], [["slug.py", "docs/slug.md"], ["failed", "passed"]]);
  assert.deepEqual(s.edges.map((e) => e.map((x) => x.split("/").pop())), [["r1", "r1c1", "needs"], ["r1", "r2", "needs"], ["r2", "r2c1", "needs"], ["r2", "r2s1", "needs"]]);
});

test("a long session reads in one screen: past the newest groups, a request's older ones fold into one card", () => {
  const m = empty("claude", "x", "s");
  m.cwd = CWD;
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "Build it, piece by piece.", side: "" });
  let n = 0;
  const run = (cmd: string) => {
    const id = `c${++n}`, t = `2026-11-24T10:${String(n).padStart(2, "0")}:00.000Z`;
    fold(m, { k: "tool", at: t, id, name: "Bash", input: { command: cmd }, side: "" });
    fold(m, { k: "result", at: t, id, error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  };
  for (let p = 1; p <= GROUPS + 2; p++) { run(`git commit -qm "piece ${p}: its first" && git commit -qm "piece ${p}: its second"`); run("git push"); }
  const s = snapshot([m], at("2026-11-24T11:00:00.000Z")), drawn = s.tasks.filter((t) => t.card!.kind === "commit");
  assert.equal(drawn.length, GROUPS + 1);
  assert.deepEqual([drawn[0]!.title, drawn[0]!.full.split("\n").length], ["2 earlier pushes · 4 commits", 4]); // folded, never lost
  assert.deepEqual(drawn.slice(1).map((t) => t.title), Array.from({ length: GROUPS }, (_, i) => `piece ${i + 3}: its first`));
  assert.ok(drawn.every((t) => t.card!.says === "pushed"));
});

test("a group is titled by the first commit of its largest landing, not by a fix made alone before it", () => {
  const call = (id: string) => ({ id }) as Call, one = call("1"), two = call("2");
  const c = (subject: string, by: Call): Commit => ({ subject, at: "", call: by, amended: 0, gone: false });
  assert.equal(lead([c("what a reader of the last piece found", one), c("piece: its first", two), c("piece: its second", two)]).subject, "piece: its first");
  assert.equal(lead([c("alone", one), c("alone too", two)]).subject, "alone");
});

test("a session with no commits stays a card a request", async () => {
  const s = snapshot([await read("requests.jsonl")], at("2026-11-24T10:00:40.000Z"));
  assert.ok(s.tasks.every((t) => t.card!.kind === "request"));
});

test("a commit card says what git's log says of its commits, where the page's git facts carry it", async () => {
  const m = await read("commits.jsonl");
  const facts = { noted: true, compared: true, commits: 3, dropped: 2, unexplained: [], log: LOG };
  const card = snapshot([m], at("2026-11-24T10:05:00.000Z"), new Map(), new Map([[m.id, facts]])).tasks.filter((t) => t.card!.kind === "commit")[1]!;
  assert.deepEqual(card.full.split("\n"), ["chore: a formatter's commit, from a hook  (in git's log, by no command of the session's)",
    "slug: lowercase words joined by hyphens  (no longer in git's log: reset or rebased away)", "docs: how a slug is made  (no longer in git's log: reset or rebased away)"]);
  // and nothing of the log is carried to the page
  assert.equal("log" in snapshot([m], 0, new Map(), new Map([[m.id, facts]])).sessions![0]!.git!, false);
});

test("a page opened after the session's commits says none of them was reset: git's log begins where the session was first seen", async () => {
  const m = await read("commits.jsonl");
  const later = { noted: true, compared: true, commits: 0, dropped: 0, unexplained: [], log: [], since: "2026-11-24T10:04:00.000Z" };
  const full = snapshot([m], at("2026-11-24T10:05:00.000Z"), new Map(), new Map([[m.id, later]])).tasks.filter((t) => t.card!.kind === "commit").map((t) => t.full).join("\n");
  assert.doesNotMatch(full, /reset/);
  // seen before them, the same log says the second request's two were reset away
  assert.deepEqual(groups(m, LOG, "2026-11-24T09:59:00.000Z").flatMap((g) => g.commits.filter((c) => c.gone).map((c) => c.subject)), ["slug: lowercase words joined by hyphens", "docs: how a slug is made"]);
});

test("an amend after a push changes the commit that was pushed", () => {
  const m = empty("claude", "x", "s");
  m.cwd = CWD;
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "Commit it.", side: "" });
  ['git commit -qm "first subject"', "git push", 'git commit -q --amend -m "fixed subject"', "git push -f"].forEach((cmd, i) => {
    const t = `2026-11-24T10:0${i + 1}:00.000Z`;
    fold(m, { k: "tool", at: t, id: `c${i}`, name: "Bash", input: { command: cmd }, side: "" });
    fold(m, { k: "result", at: t, id: `c${i}`, error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  });
  assert.deepEqual(groups(m).flatMap((g) => g.commits.map((c) => [c.subject, c.amended])), [["fixed subject", 1]]);
});

test("a commit card keeps its id when older groups fold, and one older group is drawn as itself", () => {
  const m = empty("claude", "x", "s");
  m.cwd = CWD;
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "Build it, piece by piece.", side: "" });
  let n = 0;
  const run = (cmd: string) => {
    const id = `c${++n}`, t = `2026-11-24T10:${String(n).padStart(2, "0")}:00.000Z`;
    fold(m, { k: "tool", at: t, id, name: "Bash", input: { command: cmd }, side: "" });
    fold(m, { k: "result", at: t, id, error: false, out: "", err: "", interrupted: false, exit: 0, more: {} });
  };
  const shown = () => new Map(snapshot([m], at("2026-11-24T11:00:00.000Z")).tasks.filter((t) => t.card!.kind === "commit").map((t) => [t.id.split("/").pop(), t.title]));
  for (let p = 1; p <= GROUPS + 1; p++) { run(`git commit -qm "piece ${p}"`); run("git push"); }
  const before = shown();
  assert.deepEqual([before.size, before.get("r1c1")], [GROUPS + 1, "piece 1"]);
  run(`git commit -qm "piece ${GROUPS + 2}"`); run("git push");
  const after = shown();
  for (const [id, title] of after) if (before.has(id)) assert.equal(title, before.get(id), id);
  assert.deepEqual([after.size, after.get("r1cm")], [GROUPS + 1, "2 earlier pushes · 2 commits"]);
});

test("an agent sent a commit's hash reviews what just landed: its launch closes a group, and the request's pushes then cut nothing", () => {
  const m = empty("claude", "x", "s");
  m.cwd = CWD;
  fold(m, { k: "ask", at: "2026-11-24T10:00:00.000Z", text: "Build it in pieces, each reviewed.", side: "" });
  let n = 0;
  const t = () => `2026-11-24T10:${String(++n).padStart(2, "0")}:00.000Z`;
  const run = (cmd: string) => { const at = t(), id = `c${n}`; fold(m, { k: "tool", at, id, name: "Bash", input: { command: cmd }, side: "" }); fold(m, { k: "result", at, id, error: false, out: "", err: "", interrupted: false, exit: 0, more: {} }); };
  const launch = (prompt: string) => { const at = t(); fold(m, { k: "tool", at, id: `a${n}`, name: "Agent", input: { description: "an agent", prompt }, side: "" }); };
  run('git commit -qm "one: its landing" && git commit -qm "one: its test"');
  launch("Review git diff 1a2b3c4d..HEAD and report.");
  run('git commit -qm "what a reader of one found" && git commit -qm "its test, steadier"'); // a reader's fix, then the next landing, then one push
  n += 10; // the next landing, a while after the fix
  run('git commit -qm "two: its landing" && git commit -qm "two: its test"');
  run('git commit -qm "two: its words" && git push');
  launch("Review 5e6f7a8b..HEAD.");
  launch("Follow the README in an empty folder."); // names no commit: it reviews no landing, and cuts nothing
  run('git commit -qm "what a stand-in stumbled on"');
  run('git commit -qm "three: its landing" && git push');
  assert.deepEqual(groups(m).map((g) => [g.commits.length, g.pushed, lead(g.commits).subject]), [
    [2, false, "one: its landing"],
    [5, true, "two: its landing"], // a fix and a landing of the same size: the landing, the larger in a run of commands minutes apart
    [2, true, "what a stand-in stumbled on"],
  ]);
});
