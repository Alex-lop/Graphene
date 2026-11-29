// An agent's conversation as a session of its own, so `claude --resume` takes it up and a person can talk to
// the agent. Claude Code resumes only a main conversation (an agent's id is not a session's, 2.1.332), so its
// lines are copied as one: each conversation line kept with its uuid and its parent's (the chain is the
// conversation), its agentId gone, isSidechain false, its sessionId the new id; its cwd and the rest as they were.
// The bookkeeping lines (request logs, data-flow records) carry no uuid and stay behind, as Claude Code's own
// --fork-session leaves the old session's. Pure: lines in, lines out; the file is written by hub.ts, never over one.

/** What a main conversation's lines carry and an agent's do not: an agent's own marks, taken off. */
const AGENT_ONLY = ["agentId", "attributionAgent"];

/** The new session's lines, from the agent's transcript (its lines, an unfinished last one included). */
export function forkLines(lines: readonly string[], id: string): string[] {
  const out: string[] = [];
  for (const line of lines) {
    let o: unknown;
    try { o = JSON.parse(line); } catch { continue; } // a blank line, or the one still being written
    if (!o || typeof o !== "object" || Array.isArray(o) || typeof (o as { uuid?: unknown }).uuid !== "string") continue;
    const copy: Record<string, unknown> = { ...(o as Record<string, unknown>), isSidechain: false, sessionId: id };
    for (const k of AGENT_ONLY) delete copy[k];
    out.push(JSON.stringify(copy));
  }
  return out;
}
