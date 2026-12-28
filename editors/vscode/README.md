# Graphene for VS Code

**Plan a goal as a graph, run it, and see into every agent. Nothing to set up.**

**New run.** Type a goal. Claude Code plans it in your folder, in 10 to 40 seconds, and the page draws the plan:
a few steps, what waits on what, a question with its default. Change it where it is drawn, then press **Run**. Each
step is one Claude Code session in the editor's own terminal, and steps that can run at once each get a git
worktree. **Review** shows each step's diff and receipt, merges it on a click, and runs the goal's check.

![A run at work in VS Code. Across the top: the goal, then Plan, Run with 2 working, and Review, and the run's totals: 1 done, 3 working, 3 waiting, 369k tokens, about $0.12. In the region "This machine · 2 worktrees, one per agent": the plan, then "Subtract, renamed" and "Add multiply and divide" at work side by side, the second with the agent it launched, "Write test_muldiv.py unittest file" on haiku, beside it; "Write README listing functions" says it waits for "Subtract, renamed" and one more; the whole goal's check runs once every step has landed, and "asks you" stands before the push. On the right, the agent's pane open on its Prompt tab](media/run.png)

**Any session you start yourself.** Start Claude Code, Codex or Cursor's own agent as you always do: a page opens
beside your file and draws that session as a graph, with nothing to set up. Click a card for its terminal. When it
finishes, each card carries a receipt: the files it changed and whether its tests passed.

![Graphene in VS Code. In the side bar, Home with New run… and the folder's session. In the editor, the session's page, laid top to bottom: the request, done, with the two files it changed and a ticked "unittest passed"; the two subagents it launched side by side, "Review count_words for bugs" and "Review slug for bugs", each on haiku with what it found; and the follow-up request, done, with its own ticked test. Under each card its files, time and cost, and in the header the page's totals: 4 done, 486k tokens, about $0.02](media/session.png)

*A real Claude Code session in a scratch repository, as its page drew it.*

**Into every agent.** Each agent a session or a step launched is a card under the one that launched it. Its pane
opens on the exact prompt it was sent. **Open in terminal** follows it while it works, and **Talk to this agent**
takes its conversation up in a new `claude` you can talk to.

![An agent a run's step launched, seen into. "Add multiply and divide" launched "Write test_muldiv.py unittest file", a card beside it with its haiku chip and the file it wrote. Its pane is open on Prompt: general-purpose, claude-haiku-5-5, working, and what it was sent, 1,690 characters, then Open in terminal and Talk to this agent. Under the page, the agent's own terminal shows the end of its prompt, its two reads, its write of test_muldiv.py and the test it runs](media/agents.png)

Nothing refuses, delays or holds your agent.

## Install

From [the release](https://github.com/Alex-lop/Graphene/releases/latest), 0.12.1:

```sh
curl -LO https://github.com/Alex-lop/Graphene/releases/download/v0.12.1/graphene-0.12.1.vsix
code --install-extension graphene-0.12.1.vsix
```

In Cursor: `cursor --install-extension graphene-0.12.1.vsix`. No `code` or `cursor` on your PATH? Extensions → ⋯ →
**Install from VSIX…**. From a clone instead: `npm ci && npm run package` in `editors/vscode` (Node 22+). Nothing
else to install.

If VS Code opens your folder in Restricted Mode, click **Manage**, then **Trust**. Graphene's icon
appears after that.

## Using it

1. **New run.** Click the Graphene icon in the activity bar for **Home** (in Cursor, whose agent layout hides the
   bar, **View: Show Graphene** in the palette), choose **New run…** (**Graphene: New Run…** in the palette), and
   type a goal, then pick its model: **Default** is your Claude Code's own. Claude Code plans it in the open folder
   with nothing installed (`graphene.runs.claude` names another command than `claude`), and the plan draws drafted, kept in the extension's own storage, never in your
   repository. Rename a step, change its prompt, drop one, add one, link two, answer a question, or **Edit as
   text**; nothing starts until **Run**.
2. **Run.** Each ready step starts as a Claude Code session in one of the editor's terminals, in your own permission
   mode: answer its prompts there. In a folder Claude Code has not been told to trust, each step's terminal asks
   first, and its highlighted answer is No: arrow down to Yes, then Enter. A step starts when every step it waits for
   is done; in a git repository each works in its own worktree. **Needs you** comes from hooks Graphene passes to
   that session alone with `--settings`, so nothing in your own settings changes, and clears when Claude Code's own
   record of the session (`~/.claude/sessions`, only read) says you answered. A step that pushes, opens a pull
   request or publishes waits, in the **leaves your machine** region, for your click. One that fails or stops offers
   **Retry** (a new session, told the old one's last words and the check that failed) and **Resume**; one whose
   check failed, **Merge anyway**, which takes its work as it is. **Stop** and **Merge all** are in the header.
3. **Review.** Each step's receipt and diff, a button that merges it into the branch the run started from (a
   conflict said in one line), and the goal's check, run once after the merges.
4. **A session of your own.** Start Claude Code or Codex in any folder, git or not, in a terminal or in its own
   panel. A few seconds after the session's first line a page opens in the editor area, beside your file if one is
   open, once for each session in a window, and the file keeps the keyboard. Until then the ◆ in the status bar
   says how many sessions it sees. A session that was there before the window opened gets no page until it writes
   again; **Home**, in the side bar, lists them all, live ones first.
5. **Read the cards.** One for each request you made; under a request, the tasks on the agent's own list or the
   agents it launched (a workflow's fan out from its card). A session's commits are cards too: a group of commits
   a card, a push closing a group, a request's older groups folded into one; a commit's card says pushed or
   committed and how many commits, and its pane's Activity lists them. On a run's page a step's commits are not
   cards: they are in its Changed tab and its diff. `/clear`, `/model` and other housekeeping commands are not cards. A card at work says **working** and its last move; **needs you** when it waits for your answer (a
   run's step through its hooks, a session of your own when its file shows it); otherwise **idle**, **done**,
   **interrupted** or **failed**. Its foot line: files · time · cost.
6. **Click a card.** The terminal it runs in comes forward; a session running outside the editor opens as a view of
   what it writes. **Resume in terminal** picks up one that is idle or finished, with the agent's own command
   (`claude --resume`, `codex resume`), and never one that is still writing.
7. **See into an agent.** Its pane opens on **Prompt**: the exact text it was sent, in full, with Copy, its type,
   model and effort, which card launched it, and what it returned. **Open in terminal** shows its session the way
   Claude Code's own screen would, following it while it works. **Talk to this agent** (**Graphene: Talk to an
   Agent…** in the palette) copies its conversation into a new session, never over a file, and runs `claude
   --resume` on it in a terminal.
8. **Read the receipt.** At a card's foot, the tests it ran: **passed** (ticked, only for a pass that was seen),
   **failed**, **ran no tests**, or **ran, result not seen**; a card that changed no code and ran no tests says
   nothing of tests. A suite is matched by what it runs, however it is spelled. In its pane: each file it changed,
   opening its diff; each test and check with what decided it; and what is worth a second look (a write outside the
   folder, a forced git command, a hard reset, a test edited after it failed, a delete, a push), the first three
   shown and the rest behind a count, each with the line that shows it.
9. **Tokens.** Each card and page counts its tokens, and a cost marked ≈, an estimate at API prices: on a
   subscription you pay none of it per token.
10. **Put sessions together.** **Add to page…** puts another session on this page as a band; the × on a band takes
    it off again. Pages and runs come back when the window reloads.

No session yet? **Graphene: Open the Graph** opens an empty page with **New run…** and **Replay a recorded
session**. `graphene.graph.openOnStart`, off, keeps pages from opening
by themselves.

**The marks**, also behind the page's **?**. A card's tile letter is who works there: C Claude Code, S a subagent,
W a workflow's agents, X Codex. A dashed card is drafted. Its corner says working, needs you, or a tick for a test
pass that was seen. A solid line is what waits on what, a dashed one that moves leads into a card at work, and a
dotted one into a card that waits. A card's chips are the files it changed and its check; a badge over it is what is
worth a look, or a step that waits for your click. A run has two regions, this machine and leaves your machine, and
**Stop after the plan**, in its header, keeps a plan waiting for **Run**.

## Strict mode

Graphene as it was through 0.10, now opt-in, a folder at a time: your agent proposes a plan before it writes (Cursor's
own Agent does not plan with Graphene yet), and Graphene draws it as a graph. Read it, change it, start it, and
approve what the agents did. Each task runs in its own copy of your repository, held to the files it may change, and
lands only when its check passes and, if you keep approval on, when you approve it.

![Graphene's graph in an editor tab. Across the top: the goal, then Plan, Run and Review. On the graph: four task cards under one sub-goal, three done and one working with its three attempts, each card with its files and, at its foot, its check, all leading into the goal. Beside them, the selected task's Scope pane: the files it may change, its check failing before the work and passing after it, what it may run, how a write outside its files is held, and the write it was stopped from making](media/graph.png)

*The graph, replaying the bundled demo: a scripted stand-in, no model ran.*

It needs the CLI from PyPI (Python 3.12+ and [uv](https://docs.astral.sh/uv/)): `uv tool install graphene-map`
(installed already: `uv tool upgrade graphene-map`), or `uv tool install .` from a clone. Then **Home → Strict
mode…**, or **Graphene: Set Up This Folder** in the palette. A folder that already has a Graphene plan opens in strict
mode as it always did.

### The first five minutes

1. **Click Graphene in the activity bar.** The graph opens full size in an editor tab. **Home**, in the side bar,
   sets the folder up in one click (**Strict mode…**, then Claude Code or Codex); leave approval on and nothing
   lands without you.
2. **Ask Claude Code or Codex, in its own chat.** Graphene's hooks have it propose its plan (`graphene plan
   propose`) before it writes. Each task is a card: the files it may
   change and, at its foot, the check that proves it.
3. **Read and change the plan.** Click a card: its pane opens on **Scope**, and **Edit** changes its files, check,
   attempts and approval. Answer the plan's questions; **Add task** draws a task; a card's dot links it to another.
4. **Start.** An agent takes each ready task. Home's **Working now** shows what each is editing and what it has
   spent; **Stop all** stops them. A task that needs help says why and offers its fixes as buttons.
5. **Review.** Each finished task shows what it changed and the check that passed. **Open changes** opens the diff;
   **Approve** lands it; **Send back…** returns it with a note. When two attempts pass, you compare and keep one.

**Stop after the plan**, under Home's Settings, is on by default: the plan waits for **Start**. Off, a plan runs as
soon as it appears, within your limits; a question with no default still stops it. The tab opens by itself when work
starts, without taking the keyboard: beside your file in VS Code, over it in Cursor, whose agent chat already narrows
the editor. Close it and it stays closed until **Open the Graph**.

**Save as workflow** writes the plan to `workflows/<name>.md`, with the values you name as inputs; Home lists them,
and **Run** proposes the plan again with no planner call. A `run:` line is a command with no agent; one that pushes
or opens a pull request (`git push`, `gh pr`) waits past the **leaves your machine** line for **Approve and run**.

**Graphene: Watch the Demo** plays a recorded run in a graph of its own: no key, no model, no network.

### The words on screen

| On screen | What it means | The CLI's word |
| --- | --- | --- |
| task | one piece of the plan, a card on the graph: the files it may change and the check that proves it | leaf |
| suggested | proposed by your agent or the planner; nothing runs until you start it | proposed |
| working | an agent is on it now | running |
| to review | its check passed; it waits for your approval | review |
| needs help | it stopped before its check passed, and says why | came back |
| asks you | it waits on you: a question to answer, or a command that leaves your machine | yours, or needs_you |
| yours | a task you do yourself (**I will do this one**); **Mark done** finishes it | yours |
| attempt | one of several agents on the same task at once (`3 agents at once` on its card); one that passes is kept | fork |
| approve | land it in your repository | sign off |
| send back | open it again, with a note for the next agent | reopen |
| on its own | **Stop after the plan** is off: it plans, runs and fixes the goal in rounds, within your limits | auto |

## Commands and settings

Five commands in the palette, under `Graphene:`: **Home**, **Open the Graph**, **New Run…**, **Talk to an Agent…**
and **Set Up This Folder** (the way into strict mode). In strict mode **Talk to an Agent…** goes and four more come:
**Watch the Demo**, **Stop All Agents**, **Install Graphene…** and **Set API Key…**. Everything else is a button on
Home, on the graph, or in a diff's title (**Keep This Attempt**, **Approve**).

| Setting | Default | What it does |
| --- | --- | --- |
| `graphene.path` | `graphene` | the command: a name on PATH or an absolute path, from your own settings only |
| `graphene.pollMs` | `1500` | how often the plan is read again when the CLI has no `--watch` stream |
| `graphene.advanced` | off | every command in the palette, and the Needs You, Agents, Plan and Rounds views |
| `graphene.runs.claude` | `claude` | the command a run starts Claude Code with, its flags passed on (`claude --model sonnet`) or a wrapper of yours; a model picked in **New run…** wins over one named here; from your own settings only |
| `graphene.graph.openOnStart` | on | a page opens by itself when a session begins (in strict mode, when work starts), beside your file and without the keyboard; off, only **Open the Graph** opens it |

## Trust and privacy

- **It reads, and sends nothing.** With no plan in the folder it reads the session files Claude Code, Codex and
  Cursor's agent write on your machine (`~/.claude/projects`, `~/.codex/sessions`, `~/.cursor/projects`;
  `CLAUDE_CONFIG_DIR` and `CODEX_HOME` are honoured) and Claude Code's records of its running processes
  (`~/.claude/sessions`), lists running processes (`ps`) to find the terminal a session runs in, and runs read-only
  `git` for the session's folder, with git's optional locks off so an agent's own `git add` is never refused for it.
  It runs no `graphene` command and no `uv`, and for a session you started yourself it writes nothing into your
  folder.
- **A run is yours to start.** Its plan and steps are Claude Code sessions, which talk to Anthropic as Claude Code
  always does; the extension itself sends nothing. A run is kept in the extension's own storage. Its steps'
  worktrees live in the folder under `.graphene/steps/`, which ignores itself so `git status` stays empty, and a
  step lands in your branch only when you click **Merge**. Each step gets its hooks with `--settings`, for that session alone. The extension itself runs the
  checks in the plan, as you, with no permission prompt of Claude Code's: each step's in its worktree when the
  step ends, and the goal's in your folder after the merges.
- **A thin client in strict mode.** Everything it shows there is `graphene state --json`, streamed with `--watch`, and everything it
  changes is one `graphene` command, run as you in the folder: the same ones the terminal cockpit runs.
- **Off in Restricted Mode.** In a folder you have not trusted it does nothing: it would run commands there.
- **Your settings only.** `graphene.path` is never read from a folder's settings: a cloned repository cannot
  choose what the extension runs.
- **A page's words reach a shell only as one quoted argument**, once the extension has checked the message
  against the plan. **Start**, **Run** and **Approve and run** type a `graphene` line into a terminal you can stop.
- **A click in VS Code is the person's.** An editor started from an agent's shell inherits its marks (`CLAUDECODE`,
  `CODEX_SESSION_ID`, …); the extension takes them out of everything it runs, so your approval is a person's.
- **No network of its own.** No request, no telemetry. The demo plays in a directory under the OS temp dir.

## Limits

- VS Code 1.95 or later, or Cursor 3.25.6 or later (its agent layout hides the side bar: Home needs the classic
  layout).
- On Claude Code 2.1.332, on macOS, on scratch repositories: sessions started in a terminal were walked in VS Code
  and in Cursor; runs were walked whole in VS Code, from the plan through steps at once in the editor's own
  terminals and worktrees, needs you, their checks, Retry and Merge anyway, Review, the merges and the goal's check,
  and in Cursor, its page 680 px beside a file, all of that but Retry and Merge anyway; an agent's terminal and Talk to this agent ran on real
  agents. A run starts only Claude Code. A Codex session was drawn in a real VS Code and a real Cursor window only
  from a hand-made file in the shape Codex writes, never from one Codex itself wrote, and `codex resume` was not run; a
  session of Cursor's own agent was drawn in a real Cursor window only from a hand-made file in the shape Cursor
  writes, never from one its agent wrote; nothing ran on Windows or Linux, and a run's hooks need a POSIX shell.
- A step is over at its turn's end; one whose background agent is still at work stays working until the turn
  that takes that agent's report. A step's worktree starts
  from the last commit: changes you have not committed are not in it. Nor is anything git ignores, no
  `node_modules` or `.venv`: a step's check installs what it needs (`npm ci && npm test`, `uv run pytest`), as the
  planner is told to write it. A folder that is not a git repository runs
  its steps one at a time, in place: they change its files and commit nothing. A cost is an estimate at API
  prices, not what a subscription charges.
- What waits for your click is a step the plan or its prompt marks as leaving (a push, a pull request, a publish):
  a guess from its words. An agent that decides by itself to push is not stopped; its receipt flags the push. A
  step's prompt and its agents' prompts hold absolute paths, so a picture of them shows your folder's path.
- A run leaves the worktrees and `graphene/<run>/<step>` branches of steps not merged, under `.graphene/steps/`:
  `git worktree remove .graphene/steps/<run>/<step>` and `git branch -D graphene/<run>/<step>` clear one. Not yet:
  a button that discards a run and its worktrees, a plan that says beforehand that a step will launch an agent, and
  taking a finished run's terminals out of the terminal list.
- Only the first workspace folder's sessions are drawn. A Codex command that runs for more than two minutes reads
  as idle until it writes again (Codex keeps no record of its process to ask); a Claude Code session whose process
  is killed reads as idle once that is seen.
- A receipt reads the session's file and git, nothing else: a file a shell command changed shows only as changed
  with no tool call, a test whose result never reached the session (sent to a file, run in the background) is
  **ran, result not seen**, and a session you started yourself that waits on a permission prompt does not say
  **needs you** (the prompt is not in its file; a run's steps say it through their hooks).
- Cursor's own agent writes no time but the minute a request was typed, no tokens and no tool's result. Its page
  says when each request was asked, never how long anything took, and no tokens or cost; a test it ran is **ran,
  result not seen**, never a tick, and a flag says only that a command ran. It says **needs you** only while a
  question it asked is its file's last line. No **Resume** and no **Talk to this agent**: Cursor takes its agent's
  session up in its own chat, and no command opens one. Each subagent is read from its own file, tied to the call
  that launched it by the prompt it was sent (all 24 on one Mac); its model shows only where that call named one.
  None of those 24 launched an agent of its own, so one that does may not draw.
- A commit's card lists the files the session wrote since the group before it, so commits of work written
  elsewhere show few files. A reset shows only through git's log, and the commits of requests folded into
  **earlier** are not drawn.
- Strict mode needs Graphene 0.10.0's CLI (with 0.9.0's every task's pane says **Not held** and no check's box is
  ticked), and shows one plan per window: the first workspace folder with a store. Nobody has used it on a real
  run yet: it was checked against a fixture and a scripted stand-in.

Source, issues and the CLI: [github.com/Alex-lop/Graphene](https://github.com/Alex-lop/Graphene). Licence Apache-2.0.
