<p align="center"><img src="https://raw.githubusercontent.com/Alex-lop/Graphene/main/docs/assets/graphene-mark.svg" alt="The Graphene mark"></p>

<h1 align="center">Graphene</h1>

<p align="center">
<a href="https://pypi.org/project/graphene-map/"><img src="https://img.shields.io/pypi/v/graphene-map?color=5e5d59" alt="PyPI"></a>
<a href="https://pypi.org/project/graphene-map/"><img src="https://img.shields.io/pypi/pyversions/graphene-map?color=5e5d59" alt="Python"></a>
<a href="https://github.com/Alex-lop/Graphene/actions/workflows/ci.yml"><img src="https://github.com/Alex-lop/Graphene/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="https://github.com/Alex-lop/Graphene/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-5e5d59" alt="License"></a>
</p>

<h3 align="center">As coding becomes more abstract, understanding what your agents are doing is super duper important.</h3>

Graphene is my side project for exactly that. I kept getting misled by coding agents in my own projects, so I built a way to see what they're really doing. It draws every Claude Code and Codex session as a live graph in VS Code or Cursor. Nothing to set up. It can also plan a goal as a graph, run it, and let you see into every agent along the way.

Graphene only watches and draws. It never refuses, delays or holds your agent.

**New run.** Type a goal and Claude Code plans it in your folder in 10 to 40 seconds. The page draws the plan: a few steps, what waits on what, and any open question with its default. Edit it in place, then press **Run**. Each step is its own Claude Code session in the editor's terminal, and steps that can run in parallel each get their own git worktree. **Review** shows each step's diff and receipt, merges it with one click, and runs the goal's check.

![A run at work in VS Code. Across the top: the goal, then Plan, Run with 2 working, and Review, and the run's totals: 1 done, 3 working, 3 waiting, 369k tokens, about $0.12. In the region "This machine · 2 worktrees, one per agent": the plan, then "Subtract, renamed" and "Add multiply and divide" at work side by side, the second with the agent it launched, "Write test_muldiv.py unittest file" on haiku, beside it; "Write README listing functions" says it waits for "Subtract, renamed" and one more; the whole goal's check runs once every step has landed, and "asks you" stands before the push. On the right, the agent's pane open on its Prompt tab](https://raw.githubusercontent.com/Alex-lop/Graphene/main/editors/vscode/media/run.png)

**Any session you start yourself.** Start Claude Code or Codex as you always do. A page opens beside your file and draws that session as a graph. Click a card to jump to its terminal.

![Graphene in VS Code. In the side bar, Home with New run… and the folder's session. In the editor, the session's page, laid top to bottom: the request, done, with the two files it changed and a ticked "unittest passed"; the two subagents it launched side by side, "Review count_words for bugs" and "Review slug for bugs", each on haiku with what it found; and the follow-up request, done, with its own ticked test. Under each card its files, time and cost, and in the header the page's totals: 4 done, 486k tokens, about $0.02](https://raw.githubusercontent.com/Alex-lop/Graphene/main/editors/vscode/media/session.png)

*A real Claude Code session in a scratch repository, as its page drew it.*

**Into every agent.** Every agent a session or step launches gets its own card under the one that launched it. Its pane opens on the exact prompt it was sent. **Open in terminal** follows it while it works, and **Talk to this agent** picks its conversation up in a new `claude` you can talk to.

![An agent a run's step launched, seen into. "Add multiply and divide" launched "Write test_muldiv.py unittest file", a card beside it with its haiku chip and the file it wrote. Its pane is open on Prompt: general-purpose, claude-haiku-5-5, working, and what it was sent, 1,690 characters, then Open in terminal and Talk to this agent. Under the page, the agent's own terminal shows the end of its prompt, its two reads, its write of test_muldiv.py and the test it runs](https://raw.githubusercontent.com/Alex-lop/Graphene/main/editors/vscode/media/agents.png)

Every card answers four questions:

- **What is it doing?** There's a card for each step, each request you made, each task on the agent's own list and each agent it launched (`/clear`, `/model` and the like are not cards). In your own sessions, commits are cards too: each group of commits gets a card, a push closes a group, and a request's older groups fold into one. A commit card says pushed or committed and how many commits, and its pane's Activity lists them. The card at work shows its latest move, and every card and page counts its tokens.
- **Does it need me?** A run's step says **needs you** when it's waiting on your answer; a session of your own, when its file shows it.
- **What did it change?** The files each card wrote. Click one for its diff.
- **Did it work?** The tests it ran and their result: passed, failed, or ran, result not seen. A tick appears only for a pass that was actually seen. Up to three things worth a second look (a write outside the folder, a force flag, a push) are flagged, the rest behind a count. A card that changed code without running a test runner it knows says **ran no tests**; one that changed no code says nothing about tests.

**The legend** (also behind the page's **?**):

- **Tile letter:** who works there. C Claude Code, S a subagent, W a workflow's agents, X Codex.
- **Card:** dashed means drafted. Its corner shows working, needs you, or a tick for a test pass that was seen.
- **Lines:** solid is what waits on what. A moving dashed line leads into a card at work, a dotted one into a card that waits.
- **Chips and badges:** chips are the files a card changed and its check. A badge is something worth a look, or a step waiting for your click.
- **Regions:** a run has two, *this machine* and *leaves your machine*. **Stop after the plan**, in its header, keeps a plan waiting for **Run**.

## Try it

Install the extension (0.12.1) from the [release](https://github.com/Alex-lop/Graphene/releases/latest). It isn't on the Marketplace or Open VSX yet.

```sh
curl -LO https://github.com/Alex-lop/Graphene/releases/download/v0.12.1/graphene-0.12.1.vsix
code --install-extension graphene-0.12.1.vsix
```

In Cursor, use `cursor --install-extension graphene-0.12.1.vsix`. No `code` or `cursor` on your PATH? In the editor, go to Extensions → ⋯ → **Install from VSIX…**. To build from a clone instead, run `npm ci && npm run package` in `editors/vscode` (Node 22+).

If VS Code opens your folder in Restricted Mode, click **Manage**, then **Trust**. Graphene's icon appears after that. Then:

1. **Watch a session of your own.** Start Claude Code or Codex in any folder (git or not), in a terminal or in its own panel. A few seconds after its first line, a page opens beside your file, and your file keeps the keyboard. (`graphene.graph.openOnStart` turns that off.)
2. **Start a run.** Open a folder and click the Graphene icon in the activity bar to open **Home**. (In Cursor, whose agent layout hides the bar, run **View: Show Graphene** from the palette.) Choose **New run…** (or **Graphene: New Run…** in the palette) and type a goal. This needs Claude Code on your PATH; `graphene.runs.claude` names another command. The plan is kept in the extension's own storage, never in your repository. Edit it, press **Run**, and answer each step's prompts in its terminal in your own permission mode. In a folder Claude Code hasn't been told to trust, each step's terminal asks first with No highlighted: arrow down to Yes, then press Enter. A step that pushes, opens a pull request or publishes waits for your click; one that fails or stops offers **Retry** and **Resume**.
3. **Look inside an agent.** Click its card. Its pane opens on **Prompt**: the full text it was sent and what it returned. **Open in terminal** shows it the way Claude Code's own screen would. **Talk to this agent** copies its conversation into a new session (never over a file) and runs `claude --resume` on it (in the palette: **Graphene: Talk to an Agent…**).
4. **Use Home.** In the side bar, it lists the folder's runs and sessions, live ones first. **Add to page…** puts another session on a page as a band, and **Resume in terminal** picks an idle one back up.

No session yet? **Graphene: Open the Graph** opens an empty page with **New run…** and **Replay a recorded session**. In a folder the editor hasn't been told to trust (Restricted Mode), the extension is off.

## Strict mode

Strict mode is Graphene as it was through 0.10, now opt-in one folder at a time. Your agent proposes a plan before it writes, each task owns its files and a Git worktree, and Graphene runs each task's check itself and merges only what passes. It needs the CLI (Python 3.12+, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Git; macOS or Linux):

```sh
uv tool install graphene-map # installed already: uv tool upgrade graphene-map
cd your-repo
graphene init # choose the planner and executor; installs the Claude Code and Codex hooks
graphene watch # the cockpit: the plan the editor shows
```

In the editor, **Home → Strict mode…** sets the folder up. In the cockpit, `A` accepts the plan and `R` runs ready tasks (it asks first when more than one task could start). `graphene plan first off` lets quick changes through, `graphene init --remove` removes the hooks, and `uvx graphene-map demo --auto` is a scripted replay of a run, with no key and nothing written to your project. The [extension guide](https://github.com/Alex-lop/Graphene/blob/main/editors/vscode/README.md#strict-mode) and [How it works](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md) have the rest.

## Know the limits

Graphene is early, and nobody outside has used it yet.

- **What ran on real sessions.** Claude Code 2.1.332 on macOS, in scratch repositories. In VS Code, a whole run from plan to push: two steps at once in the editor's own terminals and worktrees, an agent's Prompt tab and terminal, needs you and its answer, Review, the merges, the goal's check, a reload mid-run, and a push only after its click. In Cursor, a run's first four steps with the page 680 px wide. Also Talk to this agent, Stop and Retry, and sessions started in a terminal (`claude` and `claude -p`), in VS Code and in Cursor.
- **What did not:** a whole run in Cursor (its walk stops after a reload). Retry after a failed check and Resume ran only in unit tests. A run starts only Claude Code. Codex sessions are drawn from their files but weren't walked through in an editor. Cursor's own agent isn't read. Nothing has run on Windows or Linux, and a run's hooks need a POSIX shell.
- **What a run cannot see.** A step is over at its turn's end; if a background agent is still at work, the step stays working until the turn that takes that agent's report. Its worktree starts from the last commit, so changes you haven't committed aren't in it. In a folder that isn't a git repository, steps run one at a time in place: they change its files and commit nothing. A dollar figure is an estimate of what the tokens would cost at API prices; on a subscription you pay none of it per token.
- **What a run doesn't stop.** Only a step the plan or its prompt marks as leaving (a push, a pull request, a publish) waits for your click, and that's a guess from its wording. An agent that decides by itself to push isn't stopped, though its receipt flags the push. A step's prompt and its agents' prompts hold absolute paths, so a screenshot of them shows your folder's path.
- **What a run leaves behind.** The worktrees and `graphene/<run>/<step>` branches of unmerged steps, under `.graphene/steps/`. `git worktree remove .graphene/steps/<run>/<step>` and `git branch -D graphene/<run>/<step>` clear one. Not built yet: a button that discards a run and its worktrees, a plan that says beforehand that a step will launch an agent, and taking a finished run's terminals out of the terminal list.
- **What a receipt cannot see.** It reads only the session's file and git. A file changed by a shell command is listed only as changed with no tool call, and only for a session Graphene saw begin; git doesn't say who changed it. It knows the common test runners (pytest, unittest, Jest, Vitest, `node --test`, npm, pnpm, yarn and bun test scripts, go, cargo, `make test`, and by name mvn, gradle, rspec, dotnet), and recognizes a suite by what it runs, however it's spelled. A test whose result never reached the session (sent to a file, run in the background) shows as **ran, result not seen**. A flag says what was run (`git push`), not what it did. A session you started yourself that's waiting on a permission prompt won't say **needs you**, because the prompt isn't in its file. A commit's card lists the files the session wrote since the group before it, so commits of work written elsewhere show few files; a reset shows only through git's log; and commits of requests folded into **earlier** aren't drawn. A check is only as strong as your tests.
- **Private by construction.** The extension reads the session files Claude Code and Codex write on your machine (`~/.claude/projects`, `~/.codex/sessions`) and Claude Code's records of its running processes, lists running processes to find a session's terminal, and runs `git` for the folder: read-only for a session, taking no lock; for a run, its worktrees and the merges you click. For a run it also runs, as you, the checks in its plan: each step's in its worktree when the step ends, and the goal's in your folder after the merges, with no Claude Code permission prompt. It runs no `graphene` command and sends nothing anywhere: no requests, no telemetry. A run's plan and steps are Claude Code sessions, which talk to Anthropic as Claude Code always does. The hooks a step gets apply to that session alone (`--settings`); none of your settings change.
- **Strict mode** is file coordination, not a security sandbox. Its live auto mode isn't validated yet, and its graph and workflows were checked against a scripted stand-in, not a real run. [Enforcement limits](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md#where-each-mechanism-ends) · [privacy](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md#privacy).

[How it works](https://github.com/Alex-lop/Graphene/blob/main/docs/HOW_IT_WORKS.md)
· [A real run](https://github.com/Alex-lop/Graphene/blob/main/docs/A_RUN.md)
· [Comparisons](https://github.com/Alex-lop/Graphene/blob/main/docs/COMPARE.md)
· [Changelog](https://github.com/Alex-lop/Graphene/blob/main/CHANGELOG.md)
· [Contributing](https://github.com/Alex-lop/Graphene/blob/main/CONTRIBUTING.md)
· [Feedback](https://github.com/Alex-lop/Graphene/issues/new?template=first-hour.yml)
