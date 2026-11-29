<p align="center"><img src="https://raw.githubusercontent.com/Alex-lop/Graphene/main/docs/assets/graphene-mark.svg" alt="The Graphene mark"></p>

<h1 align="center">Graphene</h1>

**Plan a goal as a graph, run it, and see into every agent. Nothing to set up.**

**New run.** Type a goal. Claude Code plans it in your folder, in 10 to 40 seconds, and the page draws the plan:
a few steps, what waits on what, a question with its default. Change it where it is drawn, then press **Run**. Each
step is one Claude Code session in the editor's own terminal, and steps that can run at once each get a git
worktree. **Review** shows each step's diff and receipt, merges it on a click, and runs the goal's check.

![A run at work in VS Code. Across the top: the goal, then Plan, Run with 2 working, and Review, and the run's totals: 1 done, 3 working, 3 waiting, 369k tokens, about $0.12. In the region "This machine · 2 worktrees, one per agent": the plan, then "Subtract, renamed" and "Add multiply and divide" at work side by side, the second with the agent it launched, "Write test_muldiv.py unittest file" on haiku, beside it; "Write README listing functions" says it waits for "Subtract, renamed" and one more; the whole goal's check runs once every step has landed, and "asks you" stands before the push. On the right, the agent's pane open on its Prompt tab](https://raw.githubusercontent.com/Alex-lop/Graphene/main/editors/vscode/media/run.png)

**Any session you start yourself.** Start Claude Code, Codex or Cursor's own agent as you always do: a page opens
beside your file and draws that session as a graph, with nothing to set up. Click a card for its terminal.

![Graphene in VS Code. In the side bar, Home with New run… and the folder's session. In the editor, the session's page, laid top to bottom: the request, done, with the two files it changed and a ticked "unittest passed"; the two subagents it launched side by side, "Review count_words for bugs" and "Review slug for bugs", each on haiku with what it found; and the follow-up request, done, with its own ticked test. Under each card its files, time and cost, and in the header the page's totals: 4 done, 486k tokens, about $0.02](https://raw.githubusercontent.com/Alex-lop/Graphene/main/editors/vscode/media/session.png)

*A real Claude Code session in a scratch repository, as its page drew it.*

**Into every agent.** Each agent a session or a step launched is a card under the one that launched it. Its pane
opens on the exact prompt it was sent. **Open in terminal** follows it while it works, and **Talk to this agent**
takes its conversation up in a new `claude` you can talk to.

![An agent a run's step launched, seen into. "Add multiply and divide" launched "Write test_muldiv.py unittest file", a card beside it with its haiku chip and the file it wrote. Its pane is open on Prompt: general-purpose, claude-haiku-5-5, working, and what it was sent, 1,690 characters, then Open in terminal and Talk to this agent. Under the page, the agent's own terminal shows the end of its prompt, its two reads, its write of test_muldiv.py and the test it runs](https://raw.githubusercontent.com/Alex-lop/Graphene/main/editors/vscode/media/agents.png)

Nothing refuses, delays or holds your agent.

<p align="center">
  <a href="https://pypi.org/project/graphene-map/"><img src="https://img.shields.io/pypi/v/graphene-map?color=5e5d59" alt="PyPI"></a>
  <a href="https://pypi.org/project/graphene-map/"><img src="https://img.shields.io/pypi/pyversions/graphene-map?color=5e5d59" alt="Python"></a>
  <a href="https://github.com/Alex-lop/Graphene/actions/workflows/ci.yml"><img src="https://github.com/Alex-lop/Graphene/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/Alex-lop/Graphene/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-5e5d59" alt="License"></a>
</p>

Every mark on the page answers one of four questions:

- **What is it doing?** A card for each step, each request you made, each task on the agent's own list and each
  agent launched; `/clear`, `/model` and the like are not cards. In a session of your own, its commits are cards
  too: a group of commits a card, a push closing a group, a request's older groups folded into one. A commit's card
  says pushed or committed and how many commits, and its pane's Activity lists them. The one at work says so, with
  its last move, and each card and page counts its tokens.
- **Does it need me?** A run's step says **needs you** when it waits for your answer; a session of your own, when
  its file shows it.
- **What did it change?** The files each card wrote. Click one for its diff.
- **Did it work?** The tests it ran and what they said: passed, failed, or ran, result not seen. A tick only for a
  pass that was seen, and at most three things worth a second look (a write outside the folder, a force flag, a
  push), the rest behind a count. A card that changed code and ran no test runner it knows says **ran no tests**;
  one that changed no code says nothing of tests.

**The marks**, also behind the page's **?**. A card's tile letter is who works there: C Claude Code, S a subagent,
W a workflow's agents, X Codex. A dashed card is drafted. Its corner says working, needs you, or a tick for a test
pass that was seen. A solid line is what waits on what, a dashed one that moves leads into a card at work, and a
dotted one into a card that waits. A card's chips are the files it changed and its check; a badge over it is what is
worth a look, or a step that waits for your click. A run has two regions, this machine and leaves your machine, and
**Stop after the plan**, in its header, keeps a plan waiting for **Run**.

## Try it

The extension, 0.12.0, from the [release](https://github.com/Alex-lop/Graphene/releases/latest) (it is not on the
Marketplace or Open VSX yet):

```sh
curl -LO https://github.com/Alex-lop/Graphene/releases/download/v0.12.0/graphene-0.12.0.vsix
code --install-extension graphene-0.12.0.vsix
```

In Cursor: `cursor --install-extension graphene-0.12.0.vsix`. No `code` or `cursor` on your PATH? In the editor,
Extensions → ⋯ → **Install from VSIX…**. From a clone instead: `npm ci && npm run package` in `editors/vscode`
(Node 22+). Then:

1. **A run.** Open a folder and click the Graphene icon in the activity bar: that is **Home**. (In Cursor, whose
   agent layout hides the bar, type **View: Show Graphene** in the palette.) Choose **New run…** there (**Graphene:
   New Run…** in the palette), and type a goal. It needs Claude Code on your PATH; `graphene.runs.claude` names
   another command. The plan is kept in the extension's own storage, never in your repository. Edit it, press
   **Run**, and answer each step's prompts in its terminal, in your own permission mode. In a folder Claude Code
   has not been told to trust, each step's terminal asks first, and its highlighted answer is No: arrow down to
   Yes, then Enter. A step that pushes, opens a pull request or publishes waits for your click; one that fails or
   stops offers **Retry** and **Resume**, and one whose check failed **Merge anyway** too.
2. **A session of your own.** Start Claude Code or Codex in any folder (git or not), in a terminal or in its own
   panel. A few seconds after its first line a page opens beside your file, and the file keeps the keyboard.
   (`graphene.graph.openOnStart` turns that off.)
3. **An agent.** Click its card: its pane opens on **Prompt**, the text it was sent in full, and what it returned.
   **Open in terminal** shows it the way Claude Code's own screen would; **Talk to this agent** copies its
   conversation into a new session, never over a file, and runs `claude --resume` on it (in the palette:
   **Graphene: Talk to an Agent…**).
4. **Home**, in the side bar, lists the folder's runs and sessions, live ones first. **Add to page…** puts another
   session on a page as a band, and **Resume in terminal** picks an idle one up again.

No session yet? **Graphene: Open the Graph** opens an empty page with **New run…** and **Replay a recorded
session**. In a folder the editor has not been told to trust
(Restricted Mode), the extension is off.

## Strict mode

Graphene as it was through 0.10, now opt-in, a folder at a time: your agent proposes a plan before it writes, each
task owns its files and a Git worktree, and Graphene runs each task's check itself and merges only what passes. It
needs the CLI (Python 3.12+, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Git; macOS or Linux):

```sh
uv tool install graphene-map     # installed already: uv tool upgrade graphene-map
cd your-repo
graphene init    # choose the planner and executor; installs the Claude Code and Codex hooks
graphene watch   # the cockpit: the plan the editor shows
```

In the editor, **Home → Strict mode…** sets the folder up. In the cockpit, `A` accepts the plan and `R` runs ready
tasks; it asks first when more than one task could start. `graphene plan first off` lets quick changes through,
`graphene init --remove` removes the hooks, and `uvx graphene-map demo --auto` is a scripted replay of a run: no
key, nothing written to your project. The [extension guide](https://github.com/Alex-lop/Graphene/blob/main/editors/vscode/README.md#strict-mode) and
[How it works](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md) have the rest.

## Know the limits

Graphene is early, and nobody outside has used it yet.

- **What ran on real sessions.** Claude Code 2.1.332 on macOS, on scratch repositories: runs walked whole in VS
  Code, from the plan through steps at once in the editor's own terminals and worktrees, needs you, their checks,
  Retry and Merge anyway, Review, the merges and the goal's check, and in Cursor (its page 680 px beside a file)
  all of that but Retry and Merge anyway; agents' prompts, terminals and Talk to this
  agent; and sessions started in a terminal (`claude` and `claude -p`), in VS Code and in Cursor. **What did
  not:** a run starts only Claude Code; a Codex session was drawn in a real VS Code and a real Cursor window only
  from a hand-made file in the shape Codex writes, never from one Codex itself wrote, and `codex resume` was not run;
  a session of Cursor's own agent was drawn in a real Cursor window only from a hand-made file in the shape Cursor
  writes, never from one its agent wrote; nothing ran on
  Windows or Linux, and a run's hooks need a POSIX shell.
- **What a run cannot see.** A step is over at its turn's end; one whose background agent is still at work stays working until the turn
  that takes that agent's report.
  Its worktree starts from the last commit: changes you have not committed are not in it. Nor is anything git
  ignores, no `node_modules` or `.venv`: a step's check installs what it needs (`npm ci && npm test`,
  `uv run pytest`), as the planner is told to write it. A folder that is not a
  git repository runs its steps one at a time, in place: they change its files and commit nothing. A dollar figure is an estimate, what the tokens would cost at API
  prices; on a subscription you pay none of it per token.
- **What a run does not stop.** What waits for your click is a step the plan or its prompt marks as leaving (a
  push, a pull request, a publish): a guess from its words. An agent that decides by itself to push is not
  stopped; its receipt flags the push. A step's prompt and its agents' prompts hold absolute paths, so a picture
  of them shows your folder's path.
- **What a run leaves behind.** The worktrees and `graphene/<run>/<step>` branches of steps not merged, under
  `.graphene/steps/`. `git worktree remove .graphene/steps/<run>/<step>` and `git branch -D graphene/<run>/<step>`
  clear one. Not yet: a button that discards a run and its worktrees, a plan that says beforehand that a step will
  launch an agent, and taking a finished run's terminals out of the terminal list.
- **What a receipt cannot see.** It reads the session's file and git, nothing else. A file a shell command changed
  is listed only as changed with no tool call, and only for a session Graphene saw begin; git does not say who
  changed it. It knows the common test runners (pytest, unittest, Jest, Vitest, `node --test`, npm, pnpm, yarn
  and bun test scripts, go, cargo, `make test`, and by name mvn, gradle, rspec, dotnet), and a suite by what it
  runs, however it is spelled. A test whose result never reached the session (sent to a file, run in the
  background) is **ran, result not seen**. A flag says what was run (`git push`), not what it did. A session you
  started yourself that waits on a permission prompt does not say **needs you**: the prompt is not in its file.
  A commit's card lists the files the session wrote since the group before it, so commits of work written
  elsewhere show few files; a reset shows only through git's log; and the commits of requests folded into
  **earlier** are not drawn. A check is only as strong as your tests.
- **What a Cursor session's page cannot say.** Cursor's own agent writes no time but the minute a request was
  typed, no tokens and no tool's result. So its page says when each request was asked, never how long anything
  took, and no tokens or cost; a test it ran is **ran, result not seen**, never a tick, and a flag says only that a
  command ran. It says **needs you** only while a question it asked is its file's last line. It has no **Resume** and
  no **Talk to this agent**: Cursor takes its agent's session up in its own chat, and no command opens one. Each of
  its subagents is read from its own file, tied to the call that launched it by the prompt it was sent (all 24 on
  one Mac); its model shows only where that call named one. None of those 24 launched an agent of its own, so one
  that does may not draw.
- **Private by construction.** The extension reads the session files Claude Code, Codex and Cursor's agent write on
  your machine (`~/.claude/projects`, `~/.codex/sessions`, `~/.cursor/projects`) and Claude Code's records of its
  running processes, lists running processes to find a session's terminal, and runs `git` for the folder: read-only
  for a session, taking no lock; for a run, its worktrees and the merges you click. For a run it also runs, as you,
  the checks in its plan: each step's in its worktree when the step ends, and the goal's in your folder after the
  merges, with no permission prompt of Claude Code's. It runs no `graphene` command and sends nothing anywhere: no
  request, no telemetry. A run's plan and steps are Claude Code sessions, which talk to Anthropic as Claude Code
  always does. The hooks a step gets go to that session alone (`--settings`): nothing of your settings changes.
- **Strict mode** is file coordination, not a security sandbox. Its live auto mode is not yet validated, and its
  graph and workflows were checked against a scripted stand-in, not a real run.
  [Enforcement limits](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md#where-each-mechanism-ends)
  · [privacy](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md#privacy).

[How it works](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md)
· [A real run](https://github.com/Alex-lop/Graphene/blob/main/docs/A_RUN.md)
· [Comparisons](https://github.com/Alex-lop/Graphene/blob/main/docs/COMPARE.md)
· [Changelog](https://github.com/Alex-lop/Graphene/blob/main/CHANGELOG.md)
· [Contributing](https://github.com/Alex-lop/Graphene/blob/main/CONTRIBUTING.md)
· [Feedback](https://github.com/Alex-lop/Graphene/issues/new?template=first-hour.yml)
