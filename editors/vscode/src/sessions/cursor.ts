// Cursor's own agent, a line at a time: ~/.cursor/projects/<folder>/agent-transcripts/<id>/<id>.jsonl. A line is a
// person's request ({"role":"user"}), the agent's words and tool calls ({"role":"assistant"}, `tool_use` blocks
// with a name and an input and no id), or the end of a turn ({"type":"turn_ended"}). It says no result of any
// call, no tokens, no folder, and no time but the minute a request was typed, inside its own text. So a call
// is read as made and its outcome as not seen: a command ran, never passed; a write changed its file by what
// the call asked. Undocumented, and read here as Cursor wrote it in November 2026. Pure: a line in, events out.
import { COMMAND, json, list, obj, slim, str, type Ev, type Raw } from "./events.ts";

/** "Sunday, Nov 29, 2026, 2:15 AM (UTC-5)", as Cursor stamps a request: ISO, to the minute; "" for another shape. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function stamped(text: string): string {
  const m = /<timestamp>[^,<]*,\s*([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4}), (\d{1,2}):(\d\d) ([AP]M) \(UTC([+-]\d{1,2})(?::(\d\d))?\)<\/timestamp>/.exec(text);
  const mon = m ? MONTHS.indexOf(m[1]!) : -1;
  if (!m || mon < 0) return "";
  const h = (Number(m[4]) % 12) + (m[6] === "PM" ? 12 : 0), off = Number(m[7]), sign = off < 0 ? -1 : 1;
  const t = Date.UTC(Number(m[3]), mon, Number(m[2]), h, Number(m[5])) - sign * (Math.abs(off) * 60 + Number(m[8] ?? 0)) * 60_000;
  return Number.isFinite(t) ? new Date(t).toISOString() : "";
}

/** A person's words out of the tags Cursor wraps them in: what is inside <user_query>, the stamp taken out. */
function asked(text: string): string {
  const q = /<user_query>([\s\S]*?)<\/user_query>/.exec(text)?.[1];
  return (q ?? text.replace(/<timestamp>[\s\S]*?<\/timestamp>/g, "")).trim();
}

/** The files a patch names (`*** Add File: <path>`, `*** Update File:`, `*** Delete File:`), with what it does to each. */
function patched(patch: string): [string, string][] {
  return [...patch.matchAll(/^\*\*\* (Add|Update|Delete) File: (.+)$/gm)].map((m) => [m[1]!, m[2]!.trim()]);
}

/** Cursor's tools as the rest reads them, by Claude Code's names: a command, a write, a subagent, the task list. */
function named(name: string, input: unknown): { name: string; input: Raw; more: Raw }[] {
  const i = obj(input), path = str(i.path);
  switch (name) {
    case "Shell": return [{ name: COMMAND, input: { command: str(i.command), description: str(i.description) }, more: {} }];
    case "Write": return [{ name: "Write", input: { file_path: path, content: str(i.contents).slice(0, 2000) }, more: {} }];
    case "StrReplace": return [{ name: "Edit", input: slim({ ...i, file_path: path }), more: {} }];
    case "Delete": return [{ name: "Edit", input: { file_path: path }, more: { type: "delete" } }];
    case "ApplyPatch": return patched(str(input)).map(([how, file]) => ({ name: how === "Add" ? "Write" : "Edit", input: { file_path: file }, more: how === "Delete" ? { type: "delete" } : how === "Add" ? { type: "create" } : {} }));
    case "Task": case "Subagent":
      // launched; a background one is left running behind the request, and Cursor says its end nowhere in this file
      return [{ name: "Agent", input: { description: str(i.description), prompt: str(i.prompt), subagent_type: str(i.subagent_type), model: str(i.model) }, more: i.run_in_background === true ? { isAsync: true, status: "async_launched" } : {} }];
    case "TodoWrite": {
      // a merge that names a task by its id alone changes the list it is merged into, which a line cannot see
      const todos = list(i.todos).map(obj);
      if (i.merge === true && todos.some((t) => !str(t.content))) return [{ name: "UpdateTodos", input: {}, more: {} }];
      return [{ name: "TodoWrite", input: { todos: todos.map((t) => ({ content: str(t.content), status: str(t.status) })) }, more: {} }];
    }
    case "Read": case "ReadFile": return [{ name: "Read", input: { file_path: path }, more: {} }];
    case "Grep": case "rg": return [{ name: "Grep", input: { pattern: str(i.pattern), path }, more: {} }];
    case "Glob": return [{ name: "Glob", input: { pattern: str(i.glob_pattern) }, more: {} }];
    case "AskQuestion": return [{ name: ASK, input: { questions: list(i.questions) }, more: {} }];
  }
  return [{ name, input: slim(typeof input === "string" ? { input: input.slice(0, 2000) } : i), more: {} }];
}

/** How many calls were read, by any reader of any file: a call has no id of its own, and two of one text (the tests
 *  run in two requests) are two.
 *  ponytail: a file read again from its start gives its calls new ids (a subagent's card is named by its call); its
 *  line's place in the file would keep them, and Reader.line is not handed it. */
let calls = 0;

/** A question put to the person: Cursor waits on it inside its turn, and writes nothing more until it is answered. */
const ASK = "AskUserQuestion";

const answered = (id: string, more: Raw = {}): Ev => ({ k: "result", at: "", id, error: false, out: "", err: "", interrupted: false, exit: null, more });

/** One Cursor transcript's reader, a line at a time: as cursorLine, with a question it put to the person open
 *  until the file's next line (the answer is not in it; that the agent went on, or its turn ended, is). One a file. */
export function cursorReader(): (line: string) => Ev[] {
  let open: string[] = [];
  return (line) => {
    const evs = cursorLine(line);
    if (!evs.length) return evs; // a line it does not know proves nothing
    const was = open.map((id) => answered(id));
    open = evs.flatMap((e) => (e.k === "tool" && e.name === ASK ? [e.id] : []));
    return [...was, ...evs];
  };
}

/** One line of a Cursor transcript as events; none for a line it does not understand. */
export function cursorLine(line: string): Ev[] {
  const o = json(line);
  if (!o) return [];
  // an "error" end is an abort, a provider's or the connection's: the turn did not finish by itself
  if (o.type === "turn_ended") return [{ k: o.status === "error" ? "stop" : "end", at: "", side: "" }];
  const blocks = list(obj(o.message).content).map(obj);
  if (o.role === "user") {
    const text = blocks.filter((b) => b.type === "text").map((b) => str(b.text)).join("\n");
    const words = asked(text);
    return words ? [{ k: "ask", at: stamped(text), text: words, side: "" }] : [];
  }
  if (o.role !== "assistant") return [];
  const out: Ev[] = [];
  blocks.forEach((b) => {
    if (b.type === "text" && str(b.text).trim()) out.push({ k: "say", at: "", text: str(b.text).trim(), side: "", model: "" });
    if (b.type !== "tool_use" || !str(b.name)) return;
    named(str(b.name), b.input).forEach((c) => {
      const id = `cursor-${++calls}`;
      out.push({ k: "tool", at: "", id, name: c.name, input: c.input, side: "" });
      // made, its outcome not seen: done, no error, no exit code, no output; a question stays open (cursorReader)
      if (c.name !== ASK) out.push(answered(id, c.more));
    });
  });
  return out;
}
