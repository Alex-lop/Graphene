// An agent's conversation as a session of its own, so `claude --resume` takes it up and a person can talk to
// the agent. Claude Code resumes only a main conversation (an agent's id is not a session's, 2.1.332), so its
// lines are copied as one: each conversation line kept with its uuid and its parent's (the chain is the
// conversation), its agentId gone, isSidechain false, its sessionId the new id; its cwd and the rest as they were.
// The bookkeeping lines (request logs, data-flow records) carry no uuid and stay behind, as Claude Code's own
// --fork-session leaves the old session's. Pure: lines in, lines out; the file is written by terminals.ts, a line at a time, never over one.

/** What a main conversation's lines carry and an agent's do not: an agent's own marks, taken off. */
const AGENT_ONLY = ["agentId", "attributionAgent"];

/** One line of the agent's transcript as the new session's, or null for one that stays behind (a bookkeeping line,
 *  a blank one, the one still being written). */
export function forkLine(line: string, id: string): string | null {
  let o: unknown;
  try { o = JSON.parse(line); } catch { return null; }
  if (!o || typeof o !== "object" || Array.isArray(o) || typeof (o as { uuid?: unknown }).uuid !== "string") return null;
  const copy: Record<string, unknown> = { ...(o as Record<string, unknown>), isSidechain: false, sessionId: id };
  for (const k of AGENT_ONLY) delete copy[k];
  return JSON.stringify(copy);
}

/** The new session's lines, from the agent's transcript (its lines, an unfinished last one included). */
export const forkLines = (lines: readonly string[], id: string): string[] => lines.map((l) => forkLine(l, id)).filter((l): l is string => l !== null);
