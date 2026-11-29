// Claude Code's transcript, a line at a time: ~/.claude/projects/<folder>/<session id>.jsonl, one JSON object a
// line. The format is undocumented and changes between versions (read here as 2.1.317 to 2.1.331 write it), so
// every field is optional, a line of a type this does not know says nothing, and nothing here throws.
// Pure: a line in, events out.
import { clip, FINAL, json, kept, list, obj, slim, str, type Ev, type Raw } from "./events.ts";

/** What a person's line starts with when Claude Code wrote it for them: a slash command's echo, a `!` command's
 *  output, a reminder, a background task's notice, the summary a compacted session continues from. None is a
 *  request. */
const NOT_ASKED = /^\s*(<(local-command-[a-z]+|command-(message|args)|system-reminder|task-notification|bash-(input|stdout|stderr)|user-prompt-submit-hook)>|Caveat:|This session is being continued from|\[(Your previous response|Usage limit|Earlier usage))/;
const INTERRUPTED = /^\s*\[Request interrupted by user/;
/** An exit code as Claude Code says it at the start of a failed command's result. */
const EXIT = /^(?:Error: )?Exit code (\d+)/;

/** A person's words out of a line's content: a string, or the text blocks of a list. */
function words(content: unknown): string {
  if (typeof content === "string") return content;
  return list(content).map(obj).filter((b) => b.type === "text").map((b) => str(b.text)).join("\n");
}

/** Claude Code's own commands that do their work on the spot (`/model`, `/clear`), for a line whose shape does not
 *  say so: a fallback, never the rule. */
const HOUSEKEEPING = /^\/?(clear|model|config|compact|resume|effort|context|cost|status|usage|help|login|logout|mcp|plugins?|agents|hooks|permissions|memory|theme|vim|exit|rename|add-dir|ide|terminal-setup|rate-limit-options)$/;
/** Claude Code's own commands that echo their name first and then send the model a prompt (`/goal`, as 2.1.x writes
 *  it: the echo, its output, a meta line with the prompt, the model's turn): work, and a card. */
const PROMPTS = /^\/?(goal)$/;

/** A slash command as the person typed it (`/review 12`), out of the tags Claude Code records it in; null for one
 *  that is housekeeping. Claude Code says which in the line's own shape: a command that runs on the spot and gets no
 *  turn of the model's echoes `<command-name>` first (then its output, or a line of its own); one that sends the model
 *  a prompt (a skill, `/review`, a custom command) starts with `<command-message>`. "" for a line that is no command. */
function slash(text: string): string | null {
  const name = /<command-name>\s*([^<]+?)\s*<\/command-name>/.exec(text)?.[1];
  if (!name) return "";
  const said = text.indexOf("<command-message>");
  if (!PROMPTS.test(name) && (HOUSEKEEPING.test(name) || (said >= 0 && text.indexOf("<command-name>") < said))) return null;
  const args = /<command-args>\s*([^<]*?)\s*<\/command-args>/.exec(text)?.[1] ?? "";
  return `${name.startsWith("/") ? name : `/${name}`}${args ? ` ${args}` : ""}`;
}

/** A tool result's text: a string, or the text blocks of a list (an image is not text). */
function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  return list(content).map(obj).map((b) => str(b.text)).filter(Boolean).join("\n");
}

/** One line of a Claude Code transcript as events; none for a line it does not understand. */
export function claudeLine(line: string): Ev[] {
  const o = json(line);
  if (!o) return [];
  const type = str(o.type), at = str(o.timestamp);
  if (type === "ai-title") return str(o.aiTitle) ? [{ k: "meta", title: str(o.aiTitle) }] : [];
  // a subagent's lines carry its id; on the session's own thread there is none. An older Claude Code wrote a
  // subagent's lines into the session's own file with no id: they are a thread apart all the same, never the session's
  const side = o.isSidechain === true ? str(o.agentId) || "sidechain" : "";
  if (type === "system") return str(o.subtype) === "turn_duration" ? [{ k: "end", at, side }] : [];
  if (type !== "user" && type !== "assistant") return [];
  const out: Ev[] = [];
  const meta: Ev = { k: "meta", id: str(o.sessionId) || undefined, cwd: str(o.cwd) || undefined, branch: str(o.gitBranch) || undefined };
  if (meta.id || meta.cwd) out.push(meta);
  const message = obj(o.message), content = message.content;
  if (type === "assistant") {
    // Claude Code's own stand-in for a reply that never came (an error, a stop) names no model
    const model = str(message.model) === "<synthetic>" ? "" : str(message.model);
    for (const b of list(content).map(obj)) {
      if (b.type === "text" && str(b.text).trim()) out.push({ k: "say", at, text: str(b.text), side, model });
      // an agent's last call is what it returned: whole, whatever its fields are called
      if (b.type === "tool_use" && str(b.id)) out.push({ k: "tool", at, id: str(b.id), name: str(b.name), input: FINAL.includes(str(b.name)) ? obj(b.input) : slim(obj(b.input)), side });
    }
    const u = obj(message.usage), n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    if (str(message.id) && "output_tokens" in u) {
      out.push({ k: "use", at, side, msg: str(message.id), model, hour: n(obj(u.cache_creation).ephemeral_1h_input_tokens), fast: u.speed === "fast",
                 usage: { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) } });
    }
    // the last line of a reply says why it stopped: by itself, or to wait for a tool. A reply's thinking is a line
    // of its own before its words, and carries the same reason: the turn ends once, with the words
    const why = str(message.stop_reason), blocks = list(content).map(obj);
    const last = !blocks.length || blocks.some((b) => b.type !== "thinking" && b.type !== "redacted_thinking");
    if (why && why !== "tool_use" && why !== "pause_turn" && last) out.push({ k: "end", at, side });
    return out;
  }
  const results = list(content).map(obj).filter((b) => b.type === "tool_result" && str(b.tool_use_id));
  for (const b of results) {
    const r = o.toolUseResult, more: Raw = obj(r), text = resultText(b.content);
    const exit = EXIT.exec(text)?.[1];
    out.push({
      k: "result", at, id: str(b.tool_use_id), error: b.is_error === true,
      out: clip(str(more.stdout) || text), err: clip(str(more.stderr)), interrupted: more.interrupted === true, // a failed command: what the agent was shown
      // Claude Code says a failed command's code and nothing for one that exited 0; a refusal has neither
      exit: exit !== undefined ? Number(exit) : b.is_error === true ? null : 0, more: kept(more),
    });
  }
  if (results.length) return out;
  const text = words(content);
  if (INTERRUPTED.test(text)) return [...out, { k: "stop", at, side }];
  // what Claude Code wrote into the person's turn is not a request: flagged so, or come from somewhere else
  const origin = str(obj(o.origin).kind);
  if (o.isMeta === true || o.isCompactSummary === true || (origin && origin !== "human")) return out;
  // an agent's first line is the prompt it was sent, kept as it was written
  const raw = Boolean(side) && Boolean(text.trim()) && !NOT_ASKED.test(text);
  const command = raw ? "" : slash(text);
  if (command === null) return out; // housekeeping is never a card
  const asked = raw ? text : command || (NOT_ASKED.test(text) ? "" : text.trim());
  if (asked) out.push({ k: "ask", at, text: asked, side });
  return out;
}
