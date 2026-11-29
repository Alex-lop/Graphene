// What a person does to a drafted plan before Run: rename a step, edit its prompt, drop it, add one, link two,
// unlink them, answer a question; and the plan as text and back, for "Edit as text". Each a pure Run -> Run. A step
// that has started is not changed (its prompt was sent); an edit that would not hold (a link that closes a ring,
// a step that is not there) gives back the same run, so the host can tell by `===` and say so.
// Pure: no VS Code, no file system.
import { checkPlan, ring, titled } from "./plan.ts";
import { drafted, type Plan, type PlanQuestion, type Run, type Step } from "./types.ts";

const open = (run: Run, id: string): Step | undefined => run.steps.find((s) => s.id === id && s.state === "drafted");
const change = (run: Run, id: string, f: (s: Step) => Partial<Step>): Run => {
  const s = open(run, id);
  return s ? { ...run, steps: run.steps.map((x) => (x === s ? { ...x, ...f(x) } : x)) } : run;
};

export function rename(run: Run, id: string, title: string): Run {
  const t = titled(title);
  return t && t !== open(run, id)?.title ? change(run, id, () => ({ title: t })) : run;
}

export function editPrompt(run: Run, id: string, prompt: string): Run {
  return prompt.trim() && prompt !== open(run, id)?.prompt ? change(run, id, () => ({ prompt })) : run;
}

/** A step dropped: the steps that waited for it wait for what it waited for, so the order around it holds. */
export function drop(run: Run, id: string): Run {
  const gone = open(run, id);
  if (!gone) return run;
  const steps = run.steps.filter((s) => s !== gone).map((s) => s.waits_for.includes(id)
    ? { ...s, waits_for: [...new Set([...s.waits_for.filter((w) => w !== id), ...gone.waits_for])] } : s);
  return { ...run, steps };
}

/** A new drafted step, `s<n>` with the first n free, at the end. */
export function add(run: Run, step: { title: string; prompt: string; files?: string[]; waits_for?: string[]; check?: string | null }): Run {
  const title = titled(step.title);
  if (!title || !step.prompt.trim()) return run;
  let n = run.steps.length + 1;
  while (run.steps.some((s) => s.id === `s${n}`)) n++;
  const waits = (step.waits_for ?? []).filter((w) => run.steps.some((s) => s.id === w));
  return { ...run, steps: [...run.steps, drafted({ id: `s${n}`, title, prompt: step.prompt, files: step.files ?? [], waits_for: waits, check: step.check ?? null, questions: [], leaves: false })] };
}

/** `to` waits for `from`; not when it would close a ring. */
export function link(run: Run, from: string, to: string): Run {
  const s = open(run, to);
  if (!s || from === to || !run.steps.some((x) => x.id === from) || s.waits_for.includes(from)) return run;
  const next = change(run, to, (x) => ({ waits_for: [...x.waits_for, from] }));
  return ring(next.steps) ? run : next;
}

export function unlink(run: Run, from: string, to: string): Run {
  return open(run, to)?.waits_for.includes(from) ? change(run, to, (x) => ({ waits_for: x.waits_for.filter((w) => w !== from) })) : run;
}

/** A question's answer, one of its options or words of the person's own; null puts the default back. */
export function answer(run: Run, id: string, question: number, value: string | null): Run {
  const q = open(run, id)?.questions[question];
  if (!q) return run;
  const a = value === null || !value.trim() ? null : value.trim();
  return change(run, id, (s) => ({ questions: s.questions.map((x, i) => (i === question ? { ...x, answer: a } : x)) }));
}

// The plan as text: the goal, its check, then a section a step, its fields on lines of their own and its prompt
// after a blank line, whole.
const QUESTION = /^question:\s*(.+?)\s*·\s*(.+?)\s*·\s*default\s+(.+?)(?:\s*·\s*answer\s+(.+))?$/;

export function planText(run: Run): string {
  const out = [`# ${run.goal.replace(/\s+/g, " ")}`, "", `check: ${run.check ?? ""}`, ""];
  for (const s of run.steps) {
    out.push(`## ${s.id} · ${s.title}`);
    if (s.waits_for.length) out.push(`waits for: ${s.waits_for.join(", ")}`);
    if (s.files.length) out.push(`files: ${s.files.join(", ")}`);
    if (s.check) out.push(`check: ${s.check}`);
    if (s.leaves) out.push("leaves: yes");
    for (const q of s.questions) out.push(`question: ${q.text} · ${q.options.join(" | ")} · default ${q.default}${q.answer ? ` · answer ${q.answer}` : ""}`);
    out.push("", s.prompt.trim(), "");
  }
  return out.join("\n");
}

/** The text back as a Plan, its answers kept, or one line that says what is wrong with it. */
export function planFromText(text: string): Plan | string {
  const [head = "", ...parts] = text.replace(/\r\n/g, "\n").split(/^## /m);
  const check = /^check:\s*(.*)$/m.exec(head)?.[1]?.trim() || null;
  const answers: (string | null)[][] = [];
  const steps = parts.map((part, i) => {
    const [first = "", ...lines] = part.split("\n"), m = /^(\S+)\s*·\s*(.*)$/.exec(first.trim());
    const blank = lines.findIndex((l) => !l.trim());
    const fields = blank < 0 ? lines : lines.slice(0, blank), prompt = blank < 0 ? "" : lines.slice(blank + 1).join("\n").trim();
    const field = (k: string) => fields.find((l) => l.startsWith(`${k}:`))?.slice(k.length + 1).trim() ?? "";
    const list = (k: string) => field(k).split(",").map((x) => x.trim()).filter(Boolean);
    const qs = fields.map((l) => QUESTION.exec(l)).filter((q): q is RegExpExecArray => q !== null);
    answers[i] = qs.map((q) => q[4]?.trim() || null);
    return { id: m?.[1] ?? first.trim(), title: m?.[2] ?? "", prompt, files: list("files"), waits_for: list("waits for"), check: field("check") || null,
             questions: qs.map((q) => ({ text: q[1]!, options: q[2]!.split(/\s\|\s/).map((o) => o.trim()).filter(Boolean), default: q[3]! })), leaves: /^yes$/i.test(field("leaves")) };
  });
  const plan = checkPlan({ steps, check });
  if (typeof plan === "string") return plan;
  plan.steps.forEach((s, i) => { s.questions = s.questions.map((q: PlanQuestion, j) => ({ ...q, answer: answers[i]?.[j] ?? null })); });
  return plan;
}

/** A plan in place of a run's drafted one: a step that kept its id keeps what happened to it. */
export function withPlan(run: Run, plan: Plan): Run {
  return { ...run, check: plan.check, steps: plan.steps.map((p) => {
    const was = run.steps.find((s) => s.id === p.id);
    return was && was.state !== "drafted" ? was : drafted(p);
  }) };
}
