// Codex's rollout, a line at a time: ~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl. Its first line is
// `session_meta`; a turn runs from `task_started` to `task_complete` (or `turn_aborted`); and what happened in
// it is said twice, as the model's own calls (a script in Codex's tool language) and as `item_completed`
// records that name the command, its exit code and the files a patch changed. A subagent writes a rollout of its own,
// whose session_meta names its parent (find.ts spawnedBy), read as its thread (follow.ts). This reads the records: they
// say what ran, not how it was asked for. Undocumented, and read here as 0.150 to 0.170 write it.
// A record arrives when its work is over, so a command shows once it has ended. Pure: a line in, events out.
import { clip, COMMAND, json, list, obj, str, type Ev, type Raw } from "./events.ts";

/** A command as a person would type it: Codex wraps each in `shell -lc "<command>"`. */
function typed(command: unknown): string {
  const argv = list(command).filter((x): x is string => typeof x === "string");
  if (argv.length === 3 && /^-l?c$/.test(argv[1]!)) return argv[2]!;
  return argv.join(" ") || str(command);
}

/** A subagent's thread, by its task's name: the last part of its path (/root/check_docs), or the name it was given. */
const task = (name: string): string => name.split("/").filter(Boolean).pop() ?? "";

const texts = (content: unknown): string => list(content).map(obj).map((c) => str(c.text)).filter(Boolean).join("\n");

/** One line of a Codex rollout as events; none for a line it does not understand. */
export function codexLine(line: string): Ev[] {
  const o = json(line);
  if (!o) return [];
  const at = str(o.timestamp), p = obj(o.payload), type = str(o.type), kind = str(p.type);
  if (type === "session_meta") {
    const git = obj(p.git);
    return [{ k: "meta", id: str(p.id) || undefined, cwd: str(p.cwd) || undefined, branch: str(git.branch) || undefined, head: str(git.commit_hash) || undefined }];
  }
  // the model a turn runs on, said at its start: a model the person picks mid-session is the newest turn's
  if (type === "turn_context") return str(p.model) ? [{ k: "meta", model: str(p.model) }] : [];
  if (type === "event_msg" && kind === "task_complete") return [{ k: "end", at, side: "" }];
  if (type === "event_msg" && kind === "turn_aborted") return [{ k: "stop", at, side: "" }];
  // a model call's tokens: its own (`last_token_usage`), counted once by the session's running total, which only grows.
  // Codex's input counts its cached part; a card's does not
  if (type === "event_msg" && kind === "token_count") {
    const info = obj(p.info), u = obj(info.last_token_usage), n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    const total = n(obj(info.total_token_usage).total_tokens);
    if (!total || !("output_tokens" in u)) return [];
    const cached = n(u.cached_input_tokens);
    return [{ k: "use", at, side: "", msg: `total ${total}`, model: "", hour: 0, fast: false,
              usage: { input: Math.max(0, n(u.input_tokens) - cached), cacheWrite: n(u.cache_write_input_tokens), cacheRead: cached, output: n(u.output_tokens) } }];
  }
  // a subagent asked for: the call names it; whether it was launched is its answer's to say
  if (type === "response_item" && kind === "function_call" && str(p.name) === "spawn_agent" && str(p.call_id)) {
    const args = json(str(p.arguments)) ?? {};
    return [{ k: "tool", at, id: str(p.call_id), name: "Agent", input: { description: str(args.task_name), prompt: str(args.message), model: str(args.model), effort: str(args.reasoning_effort) }, side: "" }];
  }
  // a call's answer, read for spawn_agent's (model.ts drops one whose call it does not hold): launched, it names the
  // agent's path, its thread by the path's last part (/root/<task>), and the agent is left running behind the request;
  // refused (Codex's thread limit, an unknown model, a path that already exists), it is Codex's words alone, and no
  // agent ran. A JSON answer naming no path (request_user_input's) is not one: that call stays open (model.ts)
  if (type === "response_item" && kind === "function_call_output" && str(p.call_id)) {
    const out = str(p.output), said = json(out), path = str(said?.task_name);
    if (path) return [{ k: "result", at, id: str(p.call_id), error: false, out: "", err: "", interrupted: false, exit: null, more: { isAsync: true, status: "async_launched", agentId: task(path) } }];
    return said || !out.trim() ? [] : [{ k: "result", at, id: str(p.call_id), error: true, out: clip(out), err: "", interrupted: false, exit: null, more: {} }];
  }
  // a question put to the person: answered by their next request, so its call stays open until then (model.ts)
  if (type === "response_item" && kind === "function_call" && /^request_user_input/.test(str(p.name)) && str(p.call_id)) {
    const args = json(str(p.arguments)) ?? {};
    const questions = list(args.questions).map(obj).map((q) => ({ question: str(q.title), options: list(q.options).map((o) => ({ label: str(o) })) }));
    return [{ k: "tool", at, id: str(p.call_id), name: "AskUserQuestion", input: { questions }, side: "" }];
  }
  if (type !== "event_msg" || kind !== "item_completed") return [];
  const item = obj(p.item), id = str(item.id);
  switch (str(item.type)) {
    // what a subagent did, said in its parent's file by its path: its end (Codex 0.170; an older one may say none)
    case "SubAgentActivity": {
      const side = task(str(item.agent_path)), how = str(item.kind);
      return side && (how === "completed" || how === "interrupted") ? [{ k: how === "completed" ? "end" : "stop", at, side }] : [];
    }
    case "UserMessage": {
      const text = texts(item.content).trim();
      return text ? [{ k: "ask", at, text, side: "" }] : [];
    }
    case "AgentMessage": {
      const text = texts(item.content).trim();
      return text ? [{ k: "say", at, text, side: "", model: "" }] : [];
    }
    case "CommandExecution": {
      if (!id) return [];
      const exit = typeof item.exit_code === "number" ? item.exit_code : null;
      return [
        { k: "tool", at, id, name: COMMAND, input: { command: typed(item.command) }, side: "" },
        { k: "result", at, id, error: exit !== 0, out: clip(str(item.aggregated_output) || str(item.stdout)), err: clip(str(item.stderr)), interrupted: false, exit, more: {} },
      ];
    }
    case "FileChange": {
      // one patch may change several files: a write each, named as Claude Code names its own
      const out: Ev[] = [], failed = str(item.status) !== "completed";
      for (const [file, change] of Object.entries(obj(item.changes))) {
        const how = str(obj(change).type), call = `${id}:${file}`;
        const more: Raw = how === "add" ? { type: "create" } : how === "delete" ? { type: "delete" } : {};
        out.push({ k: "tool", at, id: call, name: how === "add" ? "Write" : "Edit", input: { file_path: str(obj(change).move_path) || file }, side: "" },
                 { k: "result", at, id: call, error: failed, out: "", err: failed ? str(item.stderr) : "", interrupted: false, exit: null, more });
      }
      return out;
    }
  }
  return [];
}
