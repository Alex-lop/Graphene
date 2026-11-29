// A run going: each ready step a Claude Code session in one of the editor's own terminals, named after the step,
// started with an id Graphene picks (so its file is known before its first line) and hooks of its own (hooks.ts).
// What happened goes in the run's events file, and the run is always the fold of it (schedule.ts), so a reload
// loses nothing. The editor is behind `Host`, so all of this runs in a test with a stand-in terminal.
// Nothing here refuses, delays or holds an agent: each step runs in the person's own permission mode, and they
// answer its prompts in its terminal. The one wait is a step that leaves the machine: it starts on a click.
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { encoded } from "../sessions/find.ts";
import { quote } from "./hooks.ts";
import type { Step } from "./types.ts";

/** One of the editor's terminals. `session`: the session Graphene started in it ("" for anyone else's). */
export interface Terminal { readonly name: string; readonly session: string; send(text: string): void; show(): void; dispose(): void }

/** What the launcher needs of the editor. */
export interface Host {
  terminal(opts: { name: string; cwd: string; session: string }): Terminal;
  terminals(): readonly Terminal[];
  onClose(cb: (t: Terminal) => void): { dispose(): void };
  watch(file: string, cb: () => void): { dispose(): void };
}

/** The command a step's terminal is sent. The prompt is read from its file, so no prompt is ever cut or mangled
 *  by the shell's quoting. `command claude` passes over a shell function of that name. */
export function startLine(o: { session: string; title: string; settings: string; promptFile: string; claude?: string }): string {
  return `${o.claude ?? "command claude"} --session-id ${o.session} -n ${quote(o.title)} --settings ${quote(o.settings)} "$(cat ${quote(o.promptFile)})"`;
}

/** The command that takes a step's session up again in a terminal, with the same hooks. */
export const resumeLine = (o: { session: string; settings: string; claude?: string }): string =>
  `${o.claude ?? "command claude"} --resume ${o.session} --settings ${quote(o.settings)}`;

/** Where Claude Code writes a session started in `cwd`: its folder's real path, encoded, then the id (2.1.332:
 *  /tmp/x is written under -private-tmp-x). */
export const sessionFile = async (cwd: string, session: string, home = homedir()): Promise<string> =>
  join(home, ".claude", "projects", encoded(await realpath(cwd).catch(() => cwd)), `${session}.jsonl`);

/** The terminal a step's session runs in: the one Graphene made for it, else one named after it. */
export const terminalOf = (host: Host, step: Step): Terminal | undefined =>
  (step.session && host.terminals().find((t) => t.session === step.session)) || host.terminals().find((t) => t.name === step.title);
