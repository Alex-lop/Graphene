// Graphene for VS Code. In any folder it draws the folder's Claude Code and Codex sessions as a graph, from
// their own files, with nothing installed and nothing set up (sessions/hub.ts). In a folder that has a
// Graphene plan (strict mode) it is a thin client over the CLI: it reads `graphene state --json` in the folder
// that holds the plan, again when the store's files change or on a poll while a view is open, and every change
// it makes is a graphene command run as the person (the agent marks are taken out of the environment).
import { existsSync } from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import * as C from "./commands.ts";
import { GraphHost } from "./graph.ts";
import { HomeHost } from "./home.ts";
import { behind, which } from "./find.ts";
import { owner } from "./owners.ts";
import { autoNews, headline, mdText, SAY, summary, type Task } from "./state.ts";
import { newsWords, topLine } from "./graph/words.ts";
import { DROPPABLE, keyTrouble } from "./needs.ts";
import { parseLog, rounds, type LogRow } from "./rounds.ts";
import { RoundsTree } from "./roundsView.ts";
import { PlanTree } from "./tree.ts";
import { planFolder, Session, STORE, type UI } from "./session.ts";
import { BEFORE, Hub, PAGE } from "./sessions/hub.ts";
import { RUN_PAGE, Runs } from "./runs/host.ts";
import { Launcher, type Host } from "./runs/launch.ts";
import { claudeSetting } from "./runs/planner.ts";
import { editorHost } from "./runs/vsterm.ts";
import * as needs from "./needsView.ts";
import * as agents from "./agentsView.ts";
import * as find from "./setup.ts";
import * as diff from "./diff.ts";
import * as planDoc from "./planDoc.ts";
import * as step from "./step.ts";
import * as demo from "./demo.ts";
import * as files from "./files.ts";

export { Session } from "./session.ts";

type Arg = string | { id?: string; task?: Task; after?: boolean; under?: boolean } | undefined;

export function activate(context: vscode.ExtensionContext) {
  const session = new Session(undefined, context.workspaceState);
  const tree = new PlanTree();
  const treeView = vscode.window.createTreeView("graphene.plan", { treeDataProvider: tree, showCollapseAll: true });
  const roundsTree = new RoundsTree();
  const roundsView = vscode.window.createTreeView("graphene.rounds", { treeDataProvider: roundsTree });
  // auto mode's rounds, from the plan's log while their view is open: only the rows after the last read, none
  // asked for when the snapshot's cursor says nothing was logged since, and all again if the log starts over
  let logged: LogRow[] = [];
  let read = 0;
  let reading = false;
  const readRounds = async () => {
    const s = session.state;
    if (!roundsView.visible || !s || reading) return;
    if (s.cursor < read) [logged, read] = [[], 0]; // a new store: its ids start again
    if (read > 0 && s.cursor === read) return;
    reading = true;
    try {
      const out = await session.run(C.logJson(read));
      if (out.code !== 0) return;
      const fresh = parseLog(out.stdout).filter((r) => r.id > read);
      logged = logged.concat(fresh);
      read = Math.max(read, ...fresh.map((r) => r.id));
      roundsTree.set(rounds(logged));
    } finally {
      reading = false;
    }
  };
  context.subscriptions.push(roundsView, roundsView.onDidChangeVisibility(() => void readRounds()));
  const graph = new GraphHost(context, session);
  // strict mode is a folder that has a Graphene plan; any other folder shows its sessions, and runs no graphene
  const hub = new Hub(context);
  const runs = new Runs(context, hub); // a run's page a reload brings back, and New run…
  context.subscriptions.push(runs, vscode.window.registerWebviewPanelSerializer(RUN_PAGE, runs));
  // Run and what comes after: each step a session in the editor's own terminal, the run's, its card's click that terminal
  const runHost: Host = { ...editorHost, terminal(o) {
    const t = editorHost.terminal(o);
    hub.theirs.add(o.session);
    const own = vscode.window.terminals.find((x) => (x.creationOptions as vscode.TerminalOptions).env?.GRAPHENE_SESSION === o.session);
    if (own) hub.terminals.step(o.session, own);
    return t;
  } };
  runs.host = runHost;
  runs.launcher = new Launcher(runHost, runs.store, runs.store.dir, (r) => runs.changedRun(r), claudeSetting(vscode.workspace.getConfiguration("graphene").get<string>("runs.claude", "claude")).line);
  // ponytail: graphene.runs.claude is read at activation for the steps (the planner reads it each time); a reload takes a new one
  context.subscriptions.push(runs.launcher);
  void runs.restore(); // a reload mid-run brings it back
  const strict = () => (vscode.workspace.workspaceFolders ?? []).some((f) => existsSync(path.join(f.uri.fsPath, STORE)));
  let mode = "";
  const setMode = () => {
    const now = strict() ? "strict" : "sessions";
    if (now === mode) return;
    mode = now;
    void vscode.commands.executeCommand("setContext", "graphene.mode", mode);
    if (mode === "sessions") hub.start(); else hub.stop();
  };
  const home = new HomeHost(context, session, (on) => graph.sidebar(on), { hub, on: () => mode === "sessions", runs });
  // a session's page a reload brings back: the hub takes it up with the sessions it drew
  context.subscriptions.push(hub, vscode.window.registerWebviewPanelSerializer(PAGE, hub), vscode.workspace.registerTextDocumentContentProvider(BEFORE, { provideTextDocumentContent: (uri) => hub.before(uri) }));
  const bar = vscode.window.createStatusBarItem("graphene", vscode.StatusBarAlignment.Left, 50);
  bar.name = "Graphene";
  bar.command = "graphene.home";
  bar.text = "◆ Graphene";
  bar.show();
  context.subscriptions.push(treeView, bar, vscode.window.registerWebviewViewProvider("graphene.home", home, { webviewOptions: { retainContextWhenHidden: true } }));

  // the Explorer marks each file a live task owns, a running one's with its agent's number: whose is whose
  const owners = new vscode.EventEmitter<undefined>();
  let held = "";
  context.subscriptions.push(owners, vscode.window.registerFileDecorationProvider({
    onDidChangeFileDecorations: owners.event,
    provideFileDecoration(uri) {
      const root = session.folder?.uri.fsPath;
      if (!root || !session.state || uri.scheme !== "file") return undefined;
      const rel = path.relative(root, uri.fsPath).split(path.sep).join("/");
      if (rel.startsWith("../") || rel === ".." || path.isAbsolute(rel)) return undefined;
      const o = owner(rel, session.state.tasks);
      if (!o) return undefined;
      return new vscode.FileDecoration(o.badge, o.tooltip, new vscode.ThemeColor(o.colour)); // the step's own colour, as on its card
    },
  }));

  session.onDidChange(() => {
    tree.set(session.state);
    const now = JSON.stringify((session.state?.tasks ?? []).filter((t) => t.state !== "done" && t.state !== "proposed")
      .map((t) => [t.id, t.state, t.agent, t.model, t.scope, t.forks.length]));
    if (now !== held) { held = now; owners.fire(undefined); } // only when whose is whose changed
    void readRounds();
    const s = session.state;
    const said = s ? autoNews(session.before, s) : null; // auto mode needs you, plans a fix, or is done
    if (said) {
      const show = said.kind === "waits" ? vscode.window.showWarningMessage : vscode.window.showInformationMessage;
      const key = keyTrouble(said.text); // it waits on a key, refused or missing: set it from here
      void show(C.plain(said.text), ...(key.key ? ["Set API Key", "Open Home"] : said.kind === "waits" ? ["Open Home", "Open the Graph"] : ["Open the Graph"])).then((pick) => {
        if (pick === "Set API Key") void vscode.commands.executeCommand("graphene.setKey", key.endpoint ?? undefined);
        if (pick === "Open Home") void vscode.commands.executeCommand("graphene.home");
        if (pick === "Open the Graph") void vscode.commands.executeCommand("graphene.showGraph");
      });
    }
    if (mode === "sessions") return; // no plan here: the status bar says the folder's sessions (below)
    if (s && (session.status.kind === "ok" || session.status.kind === "empty")) {
      bar.text = `◆ ${summary(s)}`;
      const md = new vscode.MarkdownString(undefined, true);
      md.appendMarkdown(`**${mdText(headline(s) || "no goal yet")}**\n\n`); // the plan's words as text, not markup
      const top = topLine(s); // a replay, or a race against the scripted stand-in: not a paid run, said as the graph says it
      if (top) md.appendMarkdown(`${mdText(top)}\n\n`);
      for (const line of s.news.slice(-4)) md.appendMarkdown(`- ${mdText(newsWords(line))}\n`); // suggested, as every screen says it
      md.appendMarkdown(`\n${mdText(which(session.file || session.path, session.version))}${session.found ? ", off this editor's PATH" : ""}\n\n`);
      md.appendMarkdown(session.stream.live ? "live: `graphene state --json --watch`\n\n" : "");
      md.appendMarkdown("Click for Graphene's Home");
      bar.tooltip = md;
    } else {
      const k = session.status.kind;
      const words: Partial<Record<typeof k, string>> = { missing: "not installed", uninitialised: "no plan", nofolder: "no folder", reading: "reading…" };
      bar.text = `◆ Graphene · ${words[k] ?? k}`;
      bar.tooltip = k === "missing" || k === "nofolder" ? session.status.text : `${session.status.text}\n\n${which(session.file || session.path, session.version)}`;
    }
    if (behind(session.version)) bar.text = `◆ ${session.version} · older`; // a click opens Home, which says it, with Upgrade
  });

  // read again when the store's own files change (graphene.db, its WAL, the run lock: not an agent's save
  // under the worktrees) and on a poll while a view is open; a burst of changes is one read. While the stream
  // is live (`state --json --watch`) it brings every change, and both rest.
  let due: NodeJS.Timeout | undefined;
  const soon = () => { setMode(); if (session.stream.live || mode !== "strict") return; clearTimeout(due); due = setTimeout(() => void session.refresh(), 250); };
  if (session.folder) {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(session.folder, ".graphene/{graphene.db,graphene.db-wal,run.lock}"));
    watcher.onDidChange(soon); watcher.onDidCreate(soon); watcher.onDidDelete(soon);
    context.subscriptions.push(watcher);
  }
  let poll: NodeJS.Timeout | undefined;
  const arm = () => {
    clearInterval(poll);
    poll = setInterval(() => { if (mode === "strict" && (treeView.visible || graph.open || home.open) && !session.stream.live) void session.refresh(); }, session.pollMs);
  };
  arm();
  context.subscriptions.push(session, { dispose: () => { clearInterval(poll); clearTimeout(due); } });
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration("graphene")) { arm(); session.moved(); if (mode === "strict") void session.refresh(); }
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => { session.folder = planFolder(); session.moved(); setMode(); if (mode === "strict") void session.refresh(); else void hub.scan(); }));
  // a folder with no plan: the status bar says its sessions, and a click opens Home, which lists them
  let counted = 0;
  const count = () => {
    if (mode !== "sessions") return;
    const n = hub.found.length, mine = ++counted;
    // counted by reading: an older count that ends after a newer one is not written over it; a run's sessions by its steps at work
    void hub.working().then((live) => { live += runs.working(); if (mine === counted && mode === "sessions") bar.text = live ? `◆ ${live} working` : n ? `◆ ${n} session${n > 1 ? "s" : ""}` : "◆ Graphene"; });
    bar.tooltip = "This folder's Claude Code and Codex sessions, read from their own files on this machine. Click for Graphene's Home";
  };
  hub.onDidChange(count);
  runs.onDidChange(count);

  const taskOf = (arg: Arg): Task | undefined => {
    const id = typeof arg === "string" ? arg : arg?.task?.id ?? arg?.id;
    return id ? session.tasks().find((t) => t.id === id) : undefined;
  };
  const pick = async (arg: Arg, placeHolder: string, among = session.tasks()): Promise<Task | undefined> => {
    const given = taskOf(arg);
    if (given) return given;
    if (!among.length) { void vscode.window.showInformationMessage("No task to choose from."); return undefined; }
    const chosen = await vscode.window.showQuickPick( // a planner's title as text: a label reads `$(name)` as an icon
      among.map((t) => ({ label: C.plain(t.title), description: `${SAY[t.state]} · ${t.id}`, detail: C.plain(t.scope.join("  ")), t })), { placeHolder });
    return chosen?.t;
  };
  const cmd = (name: string, fn: (arg?: Arg) => unknown) =>
    context.subscriptions.push(vscode.commands.registerCommand(`graphene.${name}`, (arg?: Arg) => fn(arg)));

  cmd("refresh", () => session.refresh());
  cmd("home", () => vscode.commands.executeCommand("graphene.home.focus"));
  cmd("newRun", (arg) => runs.newRun(typeof arg === "string" ? arg : undefined));
  cmd("talkToAgent", () => hub.talkPick());
  cmd("showGraph", (arg) => (mode === "sessions" ? hub.show(typeof arg === "string" ? arg : undefined) : graph.show(taskOf(arg)?.id)));
  cmd("openCockpit", () => session.terminal("graphene watch", C.watch()));
  cmd("runReady", () => session.terminal("graphene run", C.runReady()));
  cmd("stop", () => session.act(C.stop()));
  cmd("envelope", async () => {
    // the settings `graphene auto` and an agent's proposals stay inside, set once, as `graphene config set` does
    const e = session.state?.envelope;
    const now = (v: unknown, unset: string) => (v === null || v === undefined || v === "" ? unset : String(v));
    const items = [
      { key: "auto", label: "Auto", description: now(e?.auto, "off"), detail: "on: a plan that fits the envelope is accepted at once, from any agent" },
      { key: "budget", label: "Budget", description: e?.budget != null ? `$${e.budget}` : "unset", detail: "dollars every run may spend while auto is on" },
      { key: "tasks", label: "Tasks", description: now(e?.tasks, "12"), detail: "how many tasks the envelope may accept for you, all told" },
      { key: "rounds", label: "Rounds", description: now(e?.rounds, "2"), detail: "fix rounds after the goal's check fails" },
      { key: "forks", label: "Attempts", description: now(e?.forks, "1"), detail: "agents at once on every task; its check keeps one" },
      { key: "checks", label: "Checks", description: e?.checks?.length ? e.checks.join(", ") : "any one plain command",
        detail: "the commands the envelope runs as a task's check, comma-separated" },
    ];
    const chosen = await vscode.window.showQuickPick(items, { placeHolder: "the limits: what Graphene may do without asking you" });
    if (!chosen) return;
    const value = chosen.key === "auto"
      ? (await vscode.window.showQuickPick(["on", "off"], { placeHolder: "auto" }))
      : await vscode.window.showInputBox({ prompt: `${chosen.label}: ${chosen.detail}`,
                                           value: chosen.key === "checks" ? (e?.checks ?? []).join(", ") : chosen.description.replace(/^\$/, "").replace("unset", ""),
                                           ignoreFocusOut: true,
                                           validateInput: (v) => (chosen.key === "checks" || (Number(v) >= 0 && v.trim()) ? undefined : "a number") });
    if (value === undefined || !value.trim()) return;
    await session.act(C.setting(chosen.key, value.trim()));
  });
  cmd("accept", async (arg) => {
    const t = await pick(arg, "the suggested task to accept", session.tasks().filter((x) => x.state === "proposed"));
    if (t) await session.act(C.accept(t.id));
  });
  cmd("acceptAll", async () => {
    const n = session.tasks().filter((x) => x.state === "proposed").length;
    if (!n) return void vscode.window.showInformationMessage("Nothing is suggested.");
    const ok = await vscode.window.showWarningMessage(`Accept all ${n} suggested task${n > 1 ? "s" : ""}?`, { modal: true }, "Accept");
    if (ok) await session.act(C.acceptAll());
  });
  cmd("link", async (arg) => {
    const a = await pick(arg, "the task that must land first");
    if (!a) return;
    const b = await pick(undefined, `the task that waits on “${a.title}”`, session.tasks().filter((t) => t.id !== a.id));
    if (b) await session.act(C.link(a.id, b.id));
  });
  cmd("editStep", async (arg) => {
    const t = await pick(arg, "the task to edit");
    if (!t) return;
    const field = await vscode.window.showQuickPick([
      { label: "title", description: C.plain(t.title), f: "title" as C.Field },
      { label: "scope", description: C.plain(t.scope.join("  ")) || "none", f: "scope" as C.Field },
      { label: "check", description: C.plain(t.check ?? "none"), f: "check" as C.Field },
    ], { placeHolder: C.plain(`what to change on “${t.title}”`) });
    if (!field) return;
    const value = await vscode.window.showInputBox({
      prompt: field.f === "scope" ? "The files it may write (globs, spaces or commas between)" : field.f === "check" ? "The command that passes only when it is done" : "The title",
      value: field.f === "scope" ? t.scope.join(" ") : field.f === "check" ? t.check ?? "" : t.title, ignoreFocusOut: true,
    });
    if (value === undefined || !value.trim()) return;
    await session.act(C.editStep(t.id, field.f, field.f === "scope" ? C.globs(value) : value.trim()));
  });
  cmd("dropStep", async (arg) => {
    const t = await pick(arg, "the task to remove", session.tasks().filter((x) => DROPPABLE.includes(x.state)));
    if (!t) return;
    const ok = await vscode.window.showWarningMessage(`Remove “${t.title}”? \`graphene plan undo\` puts it back.`, { modal: true }, "Remove");
    if (ok) await session.act(C.dropStep(t.id));
  });
  cmd("tell", async (arg) => {
    const t = await pick(arg, "the task whose agent hears it");
    if (!t) return;
    const text = await vscode.window.showInputBox({ prompt: `A line for the agent on “${t.title}”`, placeHolder: "keep both routes", ignoreFocusOut: true });
    if (!text?.trim()) return;
    if (await session.act(C.tell(t.id, text.trim()))) { // said back, and the note shows on the task's row and hover
      void vscode.window.showInformationMessage(C.plain(`Told the agent on “${t.title}”: ${text.trim()}`));
    }
  });

  // the features, each in a module of its own (dev/process/editor/CONTRACT.md says who writes which)
  const ui: UI = { graph, tree, treeView };
  for (const m of [needs, agents, find, diff, planDoc, step, demo, files]) m.register(context, session, ui);

  setMode();
  if (mode === "strict") void session.refresh(); // no plan here: no graphene is run, installed or not
}

export function deactivate() {}
