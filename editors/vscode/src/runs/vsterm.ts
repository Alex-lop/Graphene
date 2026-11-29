// The launcher's Host in the editor: its own terminals in the panel, and the run's events file watched. A terminal
// Graphene starts carries its session's id in its environment (GRAPHENE_SESSION), which its creation options keep
// until the window reloads; then it comes back with its name and its process, so it is found by its name.
import { execFile } from "node:child_process";
import { unwatchFile, watchFile } from "node:fs";
import * as vscode from "vscode";
import type { Host, Terminal } from "./launch.ts";

const sessionOf = (t: vscode.Terminal): string =>
  String(((t.creationOptions as vscode.TerminalOptions).env ?? {}).GRAPHENE_SESSION ?? "");

const wrap = (t: vscode.Terminal): Terminal => ({
  name: t.name,
  session: sessionOf(t),
  send: (text) => t.sendText(text, true),
  show: () => t.show(false),
  dispose: () => t.dispose(),
  // its shell's children (pgrep -P, read only): none once Claude Code has exited and the shell waits at its prompt
  running: async () => {
    const pid = await t.processId;
    return !pid || new Promise<boolean>((done) => execFile("pgrep", ["-P", String(pid)], { timeout: 3000 }, (err) => done(!err || (err as { code?: unknown }).code !== 1)));
  },
  // The first Ctrl-C interrupts Claude Code's turn and the tool it runs; the terminal closing is what ends Claude Code
  // (a second Ctrl-C 300 ms on did not, in 0.9 s, on 2.1.332).
  // ponytail: fixed gaps, as a person's keys would be; a shell integration end-of-command would say when it left.
  stop: () => {
    t.sendText("\x03", false);
    setTimeout(() => t.sendText("\x03", false), 300);
    setTimeout(() => t.dispose(), 1200);
  },
});

export const editorHost: Host = {
  terminal({ name, cwd, session }) {
    const t = vscode.window.createTerminal({ name, cwd, env: { GRAPHENE_SESSION: session }, iconPath: new vscode.ThemeIcon("graph") });
    t.show(true);
    return wrap(t);
  },
  terminals: () => vscode.window.terminals.map(wrap),
  onClose: (cb) => vscode.window.onDidCloseTerminal((t) => cb(wrap(t))),
  onExit: (cb) => vscode.window.onDidEndTerminalShellExecution((e) => cb(wrap(e.terminal), e.execution.commandLine.value)),
  watch(file, cb) {
    // ponytail: polling once a second is "within a few seconds"; fs.watch on macOS misses appends to a file made later.
    const listener = () => cb();
    watchFile(file, { interval: 1000 }, listener);
    return { dispose: () => unwatchFile(file, listener) };
  },
};
