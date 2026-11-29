// What a person does to a drafted plan before Run: rename a step, edit its prompt, drop it, add one, link two,
// unlink them, answer a question; and the plan as text and back, for "Edit as text". Each a pure Run -> Run. A step
// that has started is not changed (its prompt was sent); an edit that would not hold (a link that closes a ring,
// a step that is not there) gives back the same run, so the host can tell by `===` and say so.
// Pure: no VS Code, no file system.
import { checkPlan, leavesByWords, ring, titled } from "./plan.ts";
import type { Launcher } from "./launch.ts";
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
  return prompt.trim() && prompt !== open(run, id)?.prompt ? change(run, id, (s) => ({ prompt, leaves: s.leaves || leavesByWords(prompt) })) : run;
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
  return { ...run, steps: [...run.steps, drafted({ id: `s${n}`, title, prompt: step.prompt, files: step.files ?? [], waits_for: waits, check: step.check ?? null, questions: [], leaves: leavesByWords(step.prompt, step.check) })] };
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

// The plan as text: the goal, its check, then a section a step (`## <id> · <title>`), its fields on lines of their
// own (a question on its own line, each of its options, its default and its answer on the lines after it) and its
// prompt after a blank line, whole: a heading in a prompt that is not a step's (`## Acceptance`) stays in it.
const STEP = /^## (?=[\w-]+ · )/m;

export function planText(run: Run): string {
  const out = [`# ${run.goal.replace(/\s+/g, " ")}`, "", `check: ${run.check ?? ""}`, ""];
  for (const s of run.steps) {
    out.push(`## ${s.id} · ${s.title}`);
    if (s.waits_for.length) out.push(`waits for: ${s.waits_for.join(", ")}`);
    if (s.files.length) out.push(`files: ${s.files.join(", ")}`);
    if (s.check) out.push(`check: ${s.check}`);
    if (s.leaves || leavesByWords(s.prompt, s.check)) out.push(`leaves: ${s.leaves ? "yes" : "no"}`);
    for (const q of s.questions) out.push(`question: ${q.text}`, ...q.options.map((o) => `option: ${o}`), `default: ${q.default}`, ...(q.answer ? [`answer: ${q.answer}`] : []));
    out.push("", s.prompt.trim(), "");
  }
  return out.join("\n");
}

/** The text back as a Plan, its answers kept, or one line that says what is wrong with it. */
export function planFromText(text: string): Plan | string {
  const [head = "", ...parts] = text.replace(/\r\n/g, "\n").split(STEP);
  const check = /^check:\s*(.*)$/m.exec(head)?.[1]?.trim() || null;
  const answers: (string | null)[][] = [];
  const steps = parts.map((part, i) => {
    const [first = "", ...lines] = part.split("\n"), m = /^(\S+)\s*·\s*(.*)$/.exec(first.trim());
    const blank = lines.findIndex((l) => !l.trim());
    const fields = blank < 0 ? lines : lines.slice(0, blank), prompt = blank < 0 ? "" : lines.slice(blank + 1).join("\n").trim();
    const field = (k: string) => fields.find((l) => l.startsWith(`${k}:`))?.slice(k.length + 1).trim() ?? "";
    const list = (k: string) => field(k).split(",").map((x) => x.trim()).filter(Boolean);
    const qs: (PlanQuestion & { answer: string | null })[] = [];
    for (const l of fields) {
      const [, k, v = ""] = /^(question|option|default|answer):\s*(.*)$/.exec(l) ?? [];
      const q = qs.at(-1), w = v.trim();
      if (k === "question") qs.push({ text: w, options: [], default: "", answer: null });
      else if (q && k === "option" && w) q.options.push(w);
      else if (q && k === "default") q.default = w;
      else if (q && k === "answer") q.answer = w || null;
    }
    answers[i] = qs.map((q) => q.answer);
    return { id: m?.[1] ?? first.trim(), title: m?.[2] ?? "", prompt, files: list("files"), waits_for: list("waits for"), check: field("check") || null,
             questions: qs.map(({ text, options, default: d }) => ({ text, options, default: d })), leaves: /^yes$/i.test(field("leaves")) || (/^no$/i.test(field("leaves")) ? "no" : undefined) };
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

/** What a run's page may ask: the drawing's own acts (graph/check.ts `check` reads them, against the State the
 *  page was sent), and a run's own, `{ type: "run", act, id?, value? }`: the plan's edits from the pane (prompt,
 *  title, files, check, wait and unwait a step by its task id, drop, add a step by its title, answer a question by
 *  its id `<run>/<step>/q<n>`), the host's own (Edit as text, Try again, Cancel, the switch), and the launcher's. */
export const RUN_ACTS = ["prompt", "title", "files", "check", "wait", "unwait", "drop", "add", "answer", "text", "replan", "cancel", "stopAfterPlan", "leaves",
                         "run", "stop", "retry", "resume", "approve", "merge", "mergeAll", "checkGoal"] as const;
export type RunAct = (typeof RUN_ACTS)[number];
export type FromRunPage = { type: "run"; act: RunAct; id: string; value: string | boolean | null };
/** The acts on one step: their `id` is a step's task id the run has. */
const ON_STEP: readonly RunAct[] = ["leaves", "prompt", "title", "files", "check", "wait", "unwait", "drop", "retry", "resume", "approve", "merge"];
const WORDS: readonly RunAct[] = ["prompt", "title", "files", "check", "wait", "unwait", "add"];

/** A run's own message, or null. `id` a task id the page was sent (`<run>/<step>`), where the act takes one. */
export function checkRun(m: unknown, run: Run): FromRunPage | null {
  const r = m && typeof m === "object" ? (m as Record<string, unknown>) : null;
  if (r?.type !== "run" || !(RUN_ACTS as readonly unknown[]).includes(r.act)) return null;
  const act = r.act as RunAct, id = typeof r.id === "string" ? r.id : "";
  if (act === "stopAfterPlan") return typeof r.value === "boolean" ? { type: "run", act, id: "", value: r.value } : null;
  if (act === "leaves") return typeof r.value === "boolean" && stepOf(run, id) ? { type: "run", act, id, value: r.value } : null;
  if (act === "answer") {
    const q = /^(.+)\/q\d+$/.exec(id);
    return q && stepOf(run, q[1]!) && (r.value === null || (typeof r.value === "string" && r.value.length <= 2000)) ? { type: "run", act, id, value: r.value as string | null } : null;
  }
  if (ON_STEP.includes(act) && !stepOf(run, id)) return null;
  if (WORDS.includes(act)) {
    if (typeof r.value !== "string" || r.value.length > 100_000) return null;
    if ((act === "wait" || act === "unwait") && !stepOf(run, r.value)) return null;
    return { type: "run", act, id: ON_STEP.includes(act) ? id : "", value: r.value };
  }
  return { type: "run", act, id: ON_STEP.includes(act) ? id : "", value: null };
}

/** A run's own message that edits its drafted plan, as the run it makes (the same run when the edit does not hold);
 *  null for any other act. */
export function runEdit(run: Run, m: FromRunPage): Run | null {
  const id = stepOf(run, m.id) ?? "", v = typeof m.value === "string" ? m.value : "";
  switch (m.act) {
    case "prompt": return editPrompt(run, id, v);
    case "title": return rename(run, id, v);
    case "files": { const files = v.split(/[\s,]+/).filter(Boolean); return open(run, id) && files.join() !== open(run, id)!.files.join() ? change(run, id, () => ({ files })) : run; }
    case "check": return open(run, id) && (v.trim() || null) !== open(run, id)!.check ? change(run, id, (s) => ({ check: v.trim() || null, leaves: s.leaves || leavesByWords(v) })) : run;
    case "leaves": return open(run, id) && typeof m.value === "boolean" && m.value !== open(run, id)!.leaves ? change(run, id, () => ({ leaves: m.value === true })) : run;
    case "wait": return link(run, stepOf(run, v) ?? "", id);
    case "unwait": return unlink(run, stepOf(run, v) ?? "", id);
    case "drop": return drop(run, id);
    case "add": return add(run, { title: v, prompt: v });
    case "answer": {
      const q = /^(.+)\/q(\d+)$/.exec(m.id)!, step = stepOf(run, q[1]!)!;
      return answer(run, step, Number(q[2]) - 1, typeof m.value === "string" ? m.value : null);
    }
  }
  return null;
}

/** What the launcher does (launch.ts `Launcher`), as a run's page asks for it. */
export type Acts = Pick<Launcher, "start" | "stop" | "retry" | "resume" | "approve" | "merge" | "mergeAll" | "checkGoal">;

/** Whether the whole goal's check is due on its own: the run has a check that has not run, and the work on this
 *  machine has landed, as the drawing has it: every step that does not leave the machine merged, or done in a folder
 *  outside git, where nothing merges. A step that leaves comes after the check, so it is not waited for. */
export const goalDue = (run: Run): boolean => {
  const here = run.steps.filter((s) => !s.leaves);
  return Boolean(run.check) && !run.checked && here.length > 0 && here.every((s) => s.merged || (!run.base && s.state === "done"));
};

/** What a step that leaves says as it is let go before the whole goal's check has passed: one line, and it goes
 *  all the same (nothing holds it); "" when the check passed, or the plan names none. */
export const goesUnchecked = (run: Pick<Run, "check" | "checked">): string =>
  !run.check || run.checked === "passed" ? "" : `it goes though the whole goal's check ${run.checked === "failed" ? "failed" : run.checked === "running" ? "is still running" : "has not run"}`;

/** The whole goal's check on its own, as a run is folded again (after a merge, or a step done outside git): once a
 *  run, `asked` the runs it was asked of in this window, so two folds that come together do not run it twice. */
export function goalOnItsOwn(l: Pick<Acts, "checkGoal">, run: Run, asked: Set<string>): Promise<Run> | null {
  if (!goalDue(run) || asked.has(run.id)) return null;
  asked.add(run.id);
  return l.checkGoal(run);
}

/** A run's own message that the launcher does, done: Run starts, Stop stops, and so on. The run as it is after;
 *  null for an act that is not one. The goal's check after the last merge is the host's (`goalOnItsOwn`). */
export async function launchAct(l: Acts, run: Run, m: FromRunPage): Promise<Run | null> {
  const step = stepOf(run, m.id) ?? "";
  switch (m.act) {
    case "run": return l.start(run);
    case "stop": return l.stop(run);
    case "retry": return l.retry(run, step);
    case "resume": return l.resume(run, step);
    case "approve": return l.approve(run, step);
    case "merge": return l.merge(run, step);
    case "mergeAll": return l.mergeAll(run);
    case "checkGoal": return l.checkGoal(run);
    default: return null;
  }
}

/** A step's id from a card's task id, where the run has that step. */
export const stepOf = (run: Run, task: string): string | null => {
  const id = task.startsWith(`${run.id}/`) ? task.slice(run.id.length + 1) : "";
  return run.steps.some((s) => s.id === id) ? id : null;
};

/** The drawing's acts on a drafted plan, as checked by graph/check.ts: link (`target` waits for `id`), unlink (`id`
 *  stops waiting for `target`), drop, add-after (a step after `id`, named by `sentence`), answer (`id` a question's,
 *  `target` an option, none: the default), set title, files or check. The run as it was for anything else. */
export function pageEdit(run: Run, m: { act: string; id: string; target?: string; field?: string; value?: unknown; sentence?: string }): Run {
  const id = stepOf(run, m.id), target = m.target === undefined ? null : stepOf(run, m.target);
  switch (m.act) {
    case "link": return id && target ? link(run, id, target) : run;
    case "unlink": return id && target ? unlink(run, target, id) : run;
    case "drop": return id ? drop(run, id) : run;
    case "add-after": return id && m.sentence ? add(run, { title: m.sentence, prompt: m.sentence, waits_for: [id] }) : run;
    case "answer": {
      const q = /^(.+)\/q(\d+)$/.exec(m.id), step = q ? stepOf(run, q[1]!) : null;
      return step ? answer(run, step, Number(q![2]) - 1, m.target ?? null) : run;
    }
    case "set": {
      if (!id || typeof m.value !== "string") return run;
      if (m.field === "title") return rename(run, id, m.value);
      if (m.field === "scope") return change(run, id, () => ({ files: m.value === "" ? [] : String(m.value).split(/[\s,]+/).filter(Boolean) }));
      if (m.field === "check") return change(run, id, (s) => ({ check: String(m.value).trim() || null, leaves: s.leaves || leavesByWords(String(m.value)) }));
      return run;
    }
  }
  return run;
}

/** The run a page's saved state names (`page: ["run:<id>"]`), or "". */
export const runOfPage = (saved: unknown): string => {
  const page = (saved as { page?: unknown } | null | undefined)?.page;
  const first = Array.isArray(page) && typeof page[0] === "string" ? page[0] : "";
  return first.startsWith("run:") ? first.slice(4) : "";
};
