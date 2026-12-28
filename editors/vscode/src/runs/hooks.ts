// What a session Graphene starts tells it, and what Graphene notes itself: one file of lines a run, read whole
// from its start, so a run's state never depends on memory (schedule.ts folds it). The session's side is hooks
// passed with `--settings <file>`, for that session alone: nothing in the person's own settings changes. Each hook
// appends the JSON Claude Code gives it on stdin, with the time, and exits 0 whatever happens, so a hook that fails
// never stops or slows the session (Claude Code 2.1.332, checked in a scratch repository on 28 November).
// Pure but for the two writers at the end.
import { appendFile, writeFile } from "node:fs/promises";

/** The events that say what a session is doing. PermissionRequest comes the moment a prompt is on screen;
 *  Notification (`permission_prompt`) some seconds later; a tool's Pre/Post or a new prompt says it was answered
 *  and the work goes on; Stop ends its turn; SessionEnd ends the session. SubagentStop is left out: it comes for
 *  Claude Code's own prompt suggestion too, and a step's agents are read from their transcripts. */
export const EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest", "Notification", "Stop", "SessionEnd"] as const;

/** A string as one word for a POSIX shell. */
export const quote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** The most of what a hook is given that its line keeps. A tool's whole output rides on PostToolUse; what the fold
 *  needs comes before it, and a line cut short is read by its fields (`parseEvents`). */
export const KEPT_BYTES = 4000;

/** The settings a session Graphene starts is given: one hook an event, each appending a line to `file`. `busy` before
 *  the cut: whether an agent is still at work in the background (a Stop's `background_tasks` comes after its last
 *  words, which a cut can take; a quote inside a JSON string is escaped, so the pattern is only ever a field). `dd`
 *  writes the line whole, in one write: macOS's sh prints in pieces of 1024 bytes, and two hooks at the same moment
 *  wrote into each other's lines, one of them lost. `notrunc`: Ubuntu 26.04's dd cuts the file where its own line
 *  ends, and with it the lines other hooks wrote since. */
export function hookSettings(file: string): { hooks: Record<string, unknown> } {
  const command = `in=$(cat); case "$in" in *'"status":"running"'*) b=true;; *) b=false;; esac; ` +
    `{ printf '{"at":"%s","busy":%s,"e":%.${KEPT_BYTES}s}\\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$b" "$in" | dd obs=65536 conv=notrunc; } 2>/dev/null >> ${quote(file)}; exit 0`;
  return { hooks: Object.fromEntries(EVENTS.map((e) => [e, [{ matcher: "", hooks: [{ type: "command", command, timeout: 5 }] }]])) };
}

/** What Graphene notes itself: a step's session started (or was resumed) and where, a step that could not start,
 *  its terminal closed, its check's result, a click on a step that leaves, a merge, the goal's check. */
export type Own =
  | { kind: "start"; step: string; session: string; worktree: string; branch: string; resume?: boolean; from?: string }
  | { kind: "failed"; step: string; line: string }
  | { kind: "closed"; session: string }
  | { kind: "stopped"; step: string }
  | { kind: "check"; session: string; ok: boolean; line: string }
  | { kind: "approve"; step: string }
  | { kind: "merged"; step: string; ok: boolean; line: string; tip?: string; left?: string } // left: what git would not remove
  | { kind: "goal"; ok: boolean | null; line: string }
  | { kind: "exited"; session: string } // its command ended in its terminal (its start line noted it, or the editor's shell integration saw it)
  | { kind: "record"; session: string; waiting: boolean } // Claude Code's own record of the session turned to waiting on the person, or off it (schedule.ts `recorded`)
  | { kind: "silent"; session: string }; // a while after its start, no line from it and no file of it

/** One line of the file: what a session said through a hook, or what Graphene noted. */
export type Ev =
  | { at: string; hook: string; session: string; type: string; last: string; busy?: boolean } // busy: a Stop with an agent still at work in the background
  | ({ at: string; hook?: undefined } & Own);

/** A hook's line cut at KEPT_BYTES, read by its fields: Claude Code writes them before the tool's output. */
function cut(line: string): any {
  const head = /^\{"at":"([^"]*)",(?:"busy":(true|false),)?"e":/.exec(line), at = head?.[1];
  const field = (k: string) => new RegExp(`"${k}":"([^"\\\\]*)"`).exec(line)?.[1];
  const hook_event_name = field("hook_event_name");
  if (at === undefined || !hook_event_name) return null;
  return { at, e: { hook_event_name, session_id: field("session_id"), notification_type: field("notification_type"), reason: field("reason"), last_assistant_message: lastOf(line) }, busy: head?.[2] === "true" };
}

/** A Stop line's last words, as far as the cut kept them: from the field's opening quote to its closing one or to
 *  the end of the line (less the hook's closing brace, and an escape the cut split). */
function lastOf(line: string): string | undefined {
  const key = '"last_assistant_message":"', i = line.indexOf(key);
  if (i < 0) return undefined;
  const kept = /^(?:[^"\\]|\\.)*/.exec(line.slice(i + key.length).replace(/\}$/, ""))![0].replace(/\\u[0-9a-fA-F]{0,3}$/, "");
  try { return JSON.parse(`"${kept}"`); } catch { return undefined; }
}

/** The file's lines, in order; a hook's line cut short is read by its fields, any other line that is not JSON is
 *  passed over. */
export function parseEvents(text: string): Ev[] {
  const out: Ev[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let j: any;
    try { j = JSON.parse(line); } catch { j = cut(line); }
    if (!j || typeof j !== "object") continue;
    const at = typeof j.at === "string" ? j.at : "";
    if (j.e && typeof j.e === "object" && typeof j.e.hook_event_name === "string") {
      const e = j.e;
      const busy = j.busy === true || (Array.isArray(e.background_tasks) && e.background_tasks.some((t: { status?: unknown } | null) => t?.status === "running"));
      out.push({ at, hook: e.hook_event_name, session: String(e.session_id ?? ""), type: String(e.notification_type ?? e.reason ?? ""), last: typeof e.last_assistant_message === "string" ? e.last_assistant_message : "", ...(busy ? { busy } : {}) });
    } else if (j.g && typeof j.g === "object" && typeof j.g.kind === "string") out.push({ at, ...j.g });
  }
  return out;
}

/** Notes a thing Graphene did, as one line. */
export const note = (file: string, own: Own, at = new Date().toISOString()): Promise<void> =>
  appendFile(file, JSON.stringify({ at, g: own }) + "\n");

/** Writes the settings file a run's sessions are given. */
export const writeSettings = (settingsFile: string, eventsFile: string): Promise<void> =>
  writeFile(settingsFile, JSON.stringify(hookSettings(eventsFile)));
