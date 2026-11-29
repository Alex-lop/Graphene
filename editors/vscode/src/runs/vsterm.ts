// The launcher's Host in the editor: its own terminals in the panel, and the run's events file watched. A terminal
// Graphene starts carries its session's id in its environment (GRAPHENE_SESSION), which its creation options keep
// until the window reloads; then it comes back with its name and its process, so it is found by its name.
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
});

export const editorHost: Host = {
  terminal({ name, cwd, session }) {
    const t = vscode.window.createTerminal({ name, cwd, env: { GRAPHENE_SESSION: session }, iconPath: new vscode.ThemeIcon("graph") });
    t.show(true);
    return wrap(t);
  },
  terminals: () => vscode.window.terminals.map(wrap),
  onClose: (cb) => vscode.window.onDidCloseTerminal((t) => cb(wrap(t))),
  watch(file, cb) {
    // ponytail: polling once a second is "within a few seconds"; fs.watch on macOS misses appends to a file made later.
    const listener = () => cb();
    watchFile(file, { interval: 1000 }, listener);
    return { dispose: () => unwatchFile(file, listener) };
  },
};
