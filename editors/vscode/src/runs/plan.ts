// The planner's answer, checked: what types.ts's schema says, and what a schema cannot say (a step that waits for
// one that is not in the plan, steps that wait in a ring, a title past five words). A Plan, or one line that says
// why not. Pure: no VS Code, no file system.
import { MAX_STEPS, MIN_STEPS, TITLE_WORDS, type Plan, type PlanQuestion, type PlanStep } from "./types.ts";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const strs = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]).map((x) => x.trim()).filter(Boolean) : null);

/** A title cut to its first five words: a title is a name, and the prompt keeps the whole of what was meant. */
export const titled = (t: string): string => t.trim().split(/\s+/).slice(0, TITLE_WORDS).join(" ");

/** Whether a step's own words say it leaves the machine: its prompt or its check pushes, opens a pull request or
 *  publishes. A guess from words, so a step the planner did not mark still waits for its click; an agent that
 *  decides by itself to push is not stopped (nothing here holds an agent), and its receipt flags it. */
export function leavesByWords(...words: (string | null | undefined)[]): boolean {
  const text = words.filter(Boolean).join("\n");
  // as a person writes it too: "open a PR", "push main to origin", "publish it to npm" (none of them a command)
  const said = new RegExp([
    String.raw`\bgit\s+push\b`, String.raw`\bgh\s+(?:pr\s+create|release)\b`,
    String.raw`\b(?:open|create|make|raise|submit|file|put\s+up)\s+(?:a\s+|an\s+|the\s+)?(?:draft\s+)?(?:PR(?!-)|pull\s+request|merge\s+request)\b`,
    // not "push the changes onto the undo stack", "push notifications", "the origin" of a drawing, or a clause past a colon
    String.raw`\bpush(?:es|ing)?\s+(?:the\s+|this\s+|your\s+|its\s+)?(?:branch|changes|commits?)\b(?!\s+(?:onto|into|on)\b)`,
    String.raw`\bpush(?:es|ing)?\b(?!\s+notifications?\b)[^.,;:\n]{0,40}\b(?:(?<!the\s)origin|remote|upstream|github|gitlab)\b`,
    String.raw`\b(?:npm|pnpm|yarn|uv|poetry|cargo|vsce|ovsx)\s+publish\b`, String.raw`\btwine\s+upload\b`,
    String.raw`\bpublish(?:es|ing)?\b[^.,;:\n]{0,30}\b(?:npm|pypi|crates\.io|marketplace|open\s?vsx)\b`,
  ].join("|"), "gi");
  // "Do not git push" is not a push: a not, never or n't a few words before, in the same clause ("don't forget to" is)
  return [...text.matchAll(said)].some((m) => !/(?:\b(?:not|never)|n't)\b(?!\s+(?:forget|fail)\b)[^.,;\n]{0,20}$/i.test(text.slice(0, m.index)));
}

/** Steps that wait in a ring, as `a → b → a`; "" when nothing does. */
export function ring(steps: readonly Pick<PlanStep, "id" | "waits_for">[]): string {
  const by = new Map(steps.map((s) => [s.id, s.waits_for])), state = new Map<string, 1 | 2>(), path: string[] = [];
  const visit = (id: string): string => {
    if (state.get(id) === 2) return "";
    if (state.get(id) === 1) return [...path.slice(path.indexOf(id)), id].join(" → ");
    state.set(id, 1); path.push(id);
    for (const w of by.get(id) ?? []) { const r = visit(w); if (r) return r; }
    path.pop(); state.set(id, 2);
    return "";
  };
  for (const s of steps) { const r = visit(s.id); if (r) return r; }
  return "";
}

function question(v: unknown): PlanQuestion | null {
  const q = obj(v), options = strs(q?.options);
  if (!q || typeof q.text !== "string" || !q.text.trim() || !options || options.length < 2 || typeof q.default !== "string") return null;
  return { text: q.text.trim(), options, default: q.default.trim() || options[0]!, answer: null };
}

/** The planner's structured answer as a Plan, or the one line that says why it is not one. */
export function checkPlan(v: unknown): Plan | string {
  const p = obj(v);
  if (!p || !Array.isArray(p.steps)) return "the planner's answer has no steps";
  const n = p.steps.length;
  if (n < MIN_STEPS || n > MAX_STEPS) return `the plan has ${n} step${n === 1 ? "" : "s"}; a plan has ${MIN_STEPS} to ${MAX_STEPS}`;
  const steps: PlanStep[] = [];
  for (const [i, raw] of p.steps.entries()) {
    const s = obj(raw), at = `step ${i + 1}`;
    if (!s) return `${at} of the plan is not a step`;
    const id = typeof s.id === "string" ? s.id.trim() : "";
    if (!id) return `${at} has no id`;
    if (steps.some((x) => x.id === id)) return `two steps are called ${id}`;
    const title = typeof s.title === "string" ? titled(s.title) : "";
    if (!title) return `step ${id} has no title`;
    if (typeof s.prompt !== "string" || !s.prompt.trim()) return `step ${id} has no prompt`;
    const files = strs(s.files ?? []), waits = strs(s.waits_for ?? []);
    if (!files) return `step ${id}'s files are not a list of paths`;
    if (!waits) return `step ${id}'s waits_for is not a list of step ids`;
    const questions = Array.isArray(s.questions) ? s.questions.map(question) : [];
    if (questions.includes(null)) return `step ${id} asks a question without two options and a default`;
    const check = typeof s.check === "string" && s.check.trim() ? s.check.trim() : null;
    // `leaves: "no"` is a person's own word on it (Edit as text), and outweighs the guess
    steps.push({ id, title, prompt: s.prompt.trim(), files, waits_for: [...new Set(waits)], check,
                 questions: questions as PlanQuestion[], leaves: s.leaves === true || (s.leaves !== "no" && leavesByWords(s.prompt, check)) });
  }
  const ids = new Set(steps.map((s) => s.id));
  for (const s of steps) for (const w of s.waits_for) if (!ids.has(w)) return `step ${s.id} waits for ${w}, which is not in the plan`;
  const r = ring(steps);
  if (r) return `steps wait for each other in a ring: ${r}`;
  // a wait another wait already gives (s3 waits for s1 and s2, s2 for s1) goes: the order holds, one curve fewer
  const by = new Map(steps.map((s) => [s.id, s.waits_for]));
  const before = (id: string, seen = new Set<string>()): Set<string> => {
    for (const w of by.get(id) ?? []) if (!seen.has(w)) { seen.add(w); before(w, seen); }
    return seen;
  };
  for (const s of steps) s.waits_for = s.waits_for.filter((w) => !s.waits_for.some((o) => o !== w && before(o).has(w)));
  return { steps, check: typeof p.check === "string" && p.check.trim() ? p.check.trim() : null };
}

/** A goal that asks the person something: "ask me", "ask the user", "check with me"; not "don't ask me". */
const ASKS = /\b(?:ask\s+(?:me|us|the\s+user)|check\s+with\s+(?:me|us|the\s+user))\b/gi;
export const UNASKED = "the goal asked for a question and the plan has none";
/** A plan whose goal asks the person a question and whose steps carry none, in one line; "" for any other. A planner
 *  that writes the question into a step's prompt ("follow the user's answer") leaves nothing drawn and nobody asked. */
export function unasked(goal: string, steps: readonly Pick<PlanStep, "questions">[]): string {
  // "don't ask me", "do not ever ask me", "never ask me", "ask me nothing"; not "if it isn't clear ask me"
  const asks = [...goal.matchAll(ASKS)].some((m) => !/(?:\b(?:not|never)|n't)(?:\s+(?:ever|to|please))?\s+$/i.test(goal.slice(0, m.index))
    && !/^\s+(?:nothing|no\s+questions?)\b/i.test(goal.slice(m.index + m[0].length)));
  return asks && steps.length && !steps.some((s) => s.questions.length) ? UNASKED : ""; // no step: no plan to say it of
}

/** What `claude -p --output-format json --json-schema` printed, as a Plan or one line: the structured answer is
 *  its `structured_output`; a run that ended in an error says so in `result`. A plan with no question its goal asked
 *  for is a plan, and says so (`unasked`). */
export function planOf(stdout: string, goal = ""): Plan | string {
  let out: Raw | null;
  try { out = obj(JSON.parse(stdout.trim().split("\n").at(-1) ?? "")); } catch { out = null; }
  if (!out) return stdout.trim() ? "the planner did not answer in JSON" : "the planner answered nothing";
  const answer = out.structured_output;
  if (answer === undefined || answer === null) {
    const why = typeof out.result === "string" && out.result.trim() ? out.result.trim().split("\n")[0]!.slice(0, 160) : String(out.subtype ?? "no plan");
    return `the planner gave no plan: ${why}`;
  }
  const plan = checkPlan(typeof answer === "string" ? safeParse(answer) : answer);
  const why = typeof plan === "string" ? "" : unasked(goal, plan.steps);
  return why && typeof plan !== "string" ? { ...plan, unasked: why } : plan;
}

const safeParse = (s: string): unknown => { try { return JSON.parse(s); } catch { return null; } };
