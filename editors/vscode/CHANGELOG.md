# Changelog

## Unreleased

- A run's step goes back to **working** within about a second of your answer to its prompt. Before, its card said
  **needs you** until the command you had just approved ended, and a long command looked like a question.
- When an agent asks for two commands at once and the first one ends, its card says **needs you** for the second within
  about two seconds. Before, it said **working** until Claude Code's own reminder, about six seconds in.
- Two hooks that write at the same moment no longer write into each other's lines in a run's events file. On macOS
  and Alpine one of the two events could be lost, and a lost end of turn would have left its step at **working**.
- A push step's card is as tall as what it holds: its check no longer runs over the card's bottom edge.
- A correction to 0.12.1's first line: with **Haiku** picked, Claude Code itself (2.1.358) writes the plan with Sonnet,
  since that is what it uses for Haiku in plan mode. The steps run on Haiku.

## 0.12.1 (26 December 2026)

- **New run…** asks for a model after the goal: **Default** (your Claude Code's own, or what `graphene.runs.claude`
  names), Opus, Sonnet or Haiku. The run keeps it for its plan, every step, **Retry** and **Resume**.
- A run's steps follow a change to `graphene.runs.claude` at once; before, only the plan did until a reload.
- Home's list and the status bar say a session is over when its page does. In 0.12.0 they could stay on **working**
  for up to two minutes after a turn ended, or while the session's page was behind another tab.
- A file on a merged step's card opens as its diff again. Its worktree goes with the merge, and the diff was empty.

## 0.12.0 (14 December 2026)

Runs, and agents you can see into (28 and 29 November 2026). Type a goal and the page draws its plan as a graph,
runs each step as a Claude Code session and shows each agent's prompt and receipt. On Claude Code 2.1.332 on macOS,
on scratch repositories, runs were walked whole in VS Code, their steps in the editor's own terminals, Retry, Resume
and Merge anyway among them, and their first four steps in Cursor. It includes 0.11.0, which was never released.

- **New run…** on Home, on the empty page and in the palette (**Graphene: New Run…**): one box for the goal. Claude
  Code plans it in the open folder in about half a minute, and the plan draws drafted, kept in the extension's own
  storage and back after a reload. Rename a step, edit its prompt, drop, add, link, answer a question, or **Edit as
  text**; nothing starts until **Run**.
- **Run.** Each step is one Claude Code session in the editor's own terminal, with a session id Graphene picks;
  steps that can run at once each get a git worktree. **Needs you** from hooks passed with `--settings` to that
  session alone. **Retry** and **Resume** on a step that fails or stops, **Merge anyway** on one whose check failed; a step that pushes or opens a pull request
  waits for a click, in the **leaves your machine** region. **Stop** and **Merge all** in the header.
- **Review.** Each step's diff and receipt, a button that merges it, and the goal's check run once after the
  merges.
- **Every agent a card**, under the card that launched it, a workflow's fanning out from its card: its type, its
  model, working or done from its own file. Finished agents no longer say waiting.
- **A session's commits are cards**: a group of commits a card, a push closing a group, a request's older groups
  folded into one, each saying pushed or committed and how many, its pane's Activity listing them. On a run's page a step's
  commits stay in its Changed tab and its diff.
- **The Prompt tab.** An agent's pane opens on the exact text it was sent, with Copy, its type, model and effort,
  and what it returned. **Open in terminal** shows its session as Claude Code's screen would, following it live.
  **Talk to this agent** copies its conversation into a new session, never over a file, and runs `claude --resume`.
- **Tokens and cost.** Per card and per page, from each reply's usage; the cost is marked ≈, an estimate at API
  prices from one dated table. The header has the run's stages and totals, a card's foot files · time · cost, its
  pane the tabs Prompt, Changed, Checks, Activity and Cost.
- **Receipts that say less and more.** A card that changed no code and ran no tests says nothing of tests. A suite
  is matched by what it runs, however it is spelled. Flags are ranked, three shown and the rest behind a count.
  `/clear`, `/model` and other housekeeping commands are not cards.
- **`graphene.runs.claude`**: the command a run starts Claude Code with.
- **Cursor's own agent.** A session of Cursor's agent draws too, from `~/.cursor/projects`: a card a request, and
  each subagent from its own file, with its prompt, its activity, what it changed and its terminal view. Cursor
  writes no time but a request's minute, no tokens and no tool's result, so its page says no duration and no cost
  and never ticks a test; it offers no Resume and no Talk to this agent. Read from its files on one Mac, not walked
  in an editor.

## 0.11.0 (never released: it ships inside 0.12.0)

Sessions, with nothing to set up (24 November 2026). Start Claude Code or Codex as you always do and a page draws
that session as a graph; strict mode, the Graphene of 0.10, is opt-in. Walked on real Claude Code sessions in VS
Code and Cursor on macOS (`e2e/sessions.mjs`); Codex is read from its files and was not walked in an editor.

- **No setup.** The extension wakes in any folder and reads the session files Claude Code and Codex write
  (`~/.claude/projects`, `~/.codex/sessions`). No `graphene` command, no hooks, nothing written to your folder,
  nothing sent anywhere. Nothing refuses, delays or holds an agent.
- **A page for each session.** It opens by itself beside your file, once in a window, without the keyboard, and
  not for a session that was there before the window opened until it writes again (`graphene.graph.openOnStart`
  turns it off). Cards: each request,
  under it the tasks on the agent's own list or the subagents and workflows it started. **Needs you** only when
  the session's file shows it waiting for your answer.
- **Home lists the folder's sessions**, live ones first. **Add to page…** puts a session on a page as a band, and
  the × takes it off; pages come back when the window reloads. An empty page replays a recorded session.
- **The terminal on a click.** A card reveals the editor terminal its session runs in; a session outside the
  editor, and a subagent, open as a view of what they write. **Resume in terminal** runs the agent's own resume
  command for a session that is idle or finished, never for one still writing.
- **Receipts.** At a card's foot, its tests: passed (ticked only for a pass that was seen), failed, ran no tests,
  or ran, result not seen. In its pane: each file it changed with its diff, each test and what decided it, what is
  worth a second look (push, pull request, delete, force, hard reset, a test edited after it failed, a file two
  sessions wrote, a write outside the folder) with the line that shows it, and what git says changed with no tool
  call of the session's.
- **The look.** The graph flows left to right by default, each line one curve from a card's port; a tile says who
  works on a card, its border its state, and one line under it what it is doing. Fit on open, zoom, the type sizes
  and the check at a card's foot are as they were.
- **Strict mode** is a folder with a Graphene plan, as on 0.10.0, reached from **Home → Strict mode…** or
  **Graphene: Set Up This Folder**. Its commands and views show only there.

## 0.10.0 (23 November 2026)

The graph is where you watch and shape agent work: whole, in a tab of its own, with a plan from your agent's chat
(10 to 23 November 2026). It needs Graphene 0.10.0's CLI: with 0.9.0's every task's pane says Not held and no
check's box is ticked. Nothing here ran with a real agent: every walk used the scripted stand-in.

The tab:

- A click on Graphene's icon opens the graph whole in the editor area; the side bar's narrow Graph view is gone,
  and Home is the side bar's one page. Show Graph is Open the Graph: in the palette, on Home's title bar and as
  Home's first card.
- It opens by itself when work starts (a plan with work left, a plan appearing, a run starting), without the
  keyboard: beside your file in VS Code, in front of it in Cursor, whose agent chat already narrows the editor.
  Closed, it stays closed in that window until Open the Graph (`graphene.graph.openOnStart`).
- No box to type a goal in, on Home or in the palette (Plan it and Graphene: Auto… are gone): a plan comes from
  your coding agent's chat, a workflow, or Add task. In Cursor, one dim line says its own Agent does not plan
  with Graphene yet. An empty plan points to your agent's chat or to Add task. A plan Claude Code is still
  writing is drawn task by task, as `graphene ask` reads it; a Codex plan appears whole.

The header:

- Two rows: the goal and its buttons, then Plan, Run and Review with their counts and, for a plan running on its
  own, its round. One main act: Start for a suggested plan (it accepts, then runs, as Home's), Run, or Stop while
  a run goes; Home's Wait for every answer holds Start while a question is open. Save as workflow, Lanes and
  Keys and mouse are icons.
- Stop after the plan is Home's, under its Settings: beside Start and Stop it read as another stop. A practice
  run or a replay shows no cost anywhere.

The canvas:

- The whole plan opens in view, fitted again when the window or the plan changes until you pan or zoom (`f`,
  the fit button, a double click). Whole cards only where their smallest words read at 11 px, else rows: a mark
  and a title. Zoom 20% to 300%. Choosing a card moves nothing.
- A sub-goal's tasks are grouped under its header (a ring, `3 of 6`, what wants you there), loose tasks side by
  side; edges are square, in the gaps between cards, one from each sub-goal into the goal; a chosen card's lines
  are lit. No frame round a plan that stays on this machine; the leaves your machine region shows only once a
  task would push or open a pull request.
- A chip walks what needs you (`3 tasks need you · show the next`, `n`), and an open question has a chip of its
  own that says what Start or Run picks for it (`1 question · Run picks “json and csv”`). The legend is the marks
  with their words and counts; the minimap shows only while the plan moves; `g` still brings the goal.

The cards:

- A card is whole and inside its border: its title on two lines, its files, a status, and at its foot its check,
  with a box only Graphene ticks (ticked passed, crossed failed, dotted not run). No letter tile: who does a task
  is in its pane.
- A card wears its state on its mark, and colour only where it wants you (to review, needs help, asks you); blue
  round a card is the selection alone. Its status says what nothing else on it does: what a suggestion covers,
  the agent on a working task, `3 agents at once` for attempts not started.
- The one act a task needs from you is a button on its card: Open changes, then Approve once they are open,
  Answer…, Help it…, Compare, Approve and run, Mark done, Allow the write…; quiet but for those the run waits on,
  and left to the pane once the card is chosen. A task sent back says so. Drafts are grey dashes.

The pane, an inspector:

- Its head says the state and who does the task; its tabs are Scope, Edit and Activity; its foot holds what you
  do to the task now, and adding, linking, messaging and removing sit in a … menu. A task to review is opened
  before it is approved, with Send back… beside Approve.
- Scope: the files it may change, under their folders; done when, and what its check said before and after the
  work; what it may run; how a write outside its files is held (no more than the tests prove); the writes stopped.
- Edit is a form: title, files, check, attempts (a stepper, 1 to 8), wait for my approval, I will do this one.
  Add task, the + past a card and the `+` key draw a draft that joins the plan once it has files and a check.

Home:

- Its first card opens the graph; Settings at its foot has Stop after the plan, approval, and Wait for every
  answer, which holds Start for every open question. One filled act a card at most, a card's state said once,
  paths cut at whole folders.
- Working now in amber, a plan's cost said at list price, a question named by its sub-goal, Install only when
  graphene is missing, and Set Up says before the click what it writes. Home lists the folder's workflows and
  runs one on new inputs with no planner call; a `run:` task that pushes or opens a pull request waits past the
  leaves your machine line for Approve and run.

The look and the words:

- One set of colours, lines and corners for the graph and Home (`media/tokens.css`), none read from what Cursor's
  themes leave weak; `media/preview.html` and `media/home-preview.html` draw both in Cursor's themes and VS
  Code's with no editor (`?theme=`).
- One word a thing on every screen: task, suggested, working, to review, needs help, done, attempt, card (`3 tasks
  need you`, `2 of 7 done`, Remove where it said Drop). The README is half as long.

## 0.9.0 (29 October 2026)

Beside Graphene 0.9.0: the editor night (26 to 27 October 2026), then Home (28 October).

- Home leads the side bar and does everything with a click: set the folder up (one pick: Claude Code, Codex or
  Nemotron), say what you want and Plan it, read the suggested tasks (what each is for, the files it may change,
  what proves it), Start, then review each finished task: Open changes, Approve, or Send back… with a note.
- Approving a task whose changes you never opened asks first; Set Up turns on `review: every` (each finished task
  waits for your approval) unless you untick it; two attempts that both passed are compared and one kept first.
- Seven commands in the palette (Home, Show Graph, Watch the Demo, Stop All Agents, Set Up This Folder, Install
  Graphene…, Set API Key…); the rest, and the Needs You, Agents, Plan and Rounds views, with `graphene.advanced`.
- Plain words on screen: suggested, working, to review, needs help, attempt, approve, send back, limits.

- Needs You, first in the sidebar: questions, proposals, hand-backs, sign-offs and auto mode waiting, each with
  its move inline; nothing sends you to the cockpit.
- Agents: every running agent with its task, model, fork, what it edits now, seconds quiet and dollars; a click
  opens its changes so far.
- Diffs in the diff editor: a task or a fork against its base, a race's forks side by side, keep one from there.
- Edit Plan as Text: the plan's text form in an editor tab; save applies it, refusals are diagnostics.
- Add Step… takes one sentence and the planner proposes the step; Add Step by Hand… keeps the four boxes.
- A file a running task owns says whose it is and offers Diff with the Agent's Copy.
- Watch the Demo plays a scripted run in the graph with no key and no network, and says so in its header.
- The graph reads at every width: no text under 11 px, the goal always in reach, forks with their progress and
  the kept one's reason, a task that came back in red with why.
- Live: `graphene state --json --watch` when the CLI has it, a poll on an older one; the watcher covers the
  store's own files only.
- First run: finds `graphene` in `~/.local/bin` and uv's tool dir, offers to install it after you say yes; Set
  Up This Folder is two quick picks.
- Ready for the Marketplace and Open VSX: an icon, a README for the listing page, and a workflow that
  publishes the `.vsix` to both. The `.vsix` is named for the version in package.json.
- A refused key offers Set Key (`graphene key set` in a terminal); Mark Your Task Done finishes a task of your
  own; Auto…'s first choice is Plan first; a task that came back can be dropped.
- Rounds counts each round's own accepts; a race on the stand-in says so first; link mode disarms from outside
  and offers Cancel; the pane's acts stay in reach under a long note.
- Tried in Cursor 3.25.6 (VS Code 1.128) by the harness in `editors/vscode/e2e`: the `.vsix` installs and
  activates, and the end-to-end check passes there.

## 0.8.0

The first release, beside Graphene 0.8.0.

- The Plan view: goal → sub-goals → tasks with a codicon per state, `model · forks · $`, the contract in the tooltip.
- The graph: boxes by state in the cockpit's words, sub-goals as bands, the goal at the right, forks fanning out
  with their model and the kept one marked, the auto header; a details pane with Add step after / under, Link
  to…, Edit, Drop, Accept, Tell; wheel zoom, drag pan, arrow keys.
- Commands: Show Plan Graph, Open Cockpit, Auto…, Run Ready Tasks, Stop, Accept, Accept All, Add Step…, Link…,
  Edit Step…, Drop Step, Tell Agent…, Refresh.
- A status bar item: `◆ 2 running · 1 needs you · $0.42`.
- Reads `graphene state --json`; refreshes on changes under `.graphene/` and on a poll while a view is open;
  every change is a graphene command run as the person, the agent marks taken out of the environment.
