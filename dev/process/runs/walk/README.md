# The run's walk, on real sessions

`editors/vscode/e2e/runs.mjs` walked DONE MEANS in `dev/prompts/runs.md` on 29 November, on the finished look. It used a real editor in a throwaway profile under `/tmp`, with only the extension installed and no `graphene` on its PATH. The folder was a new git repository, `/tmp/gr-walk-<n>`, holding a small Python calculator with unittest tests and a `.gitignore`. Its `origin` was a bare repository, `/tmp/gr-walk-<n>-origin.git`. Each step was a real Claude Code 2.1.332 session on haiku: `graphene.runs.claude` was `command claude --model haiku --permission-mode default`, so every write asked first. The walk answered each prompt in the step's terminal, as a person would.

The goal, as it was typed (`GOAL` in the script):

> Grow this calculator, with tests that run with python3 -m unittest. Two steps can run at the same time: one adds subtract(a, b) in a new file subtract.py with its tests in test_subtract.py; the other adds multiply(a, b) and divide(a, b) in a new file muldiv.py, and that step must launch a subagent (the Agent tool) to write its tests in test_muldiv.py. Ask me whether divide by zero raises ValueError or returns None, with raising ValueError as the default. Then a step that waits for both writes README.md listing every function. Last, as its own step, push the branch main to the remote origin.

The command lines, from `editors/vscode`:

```sh
npm run package
cd e2e
node runs.mjs --scale device --out <scratch folder>                                  # VS Code, all eight steps, 1440x900
node runs.mjs --beside --app cursor --width 1360 --height 860 --out <scratch folder> # Cursor, all eight steps, the page 680 px wide
```

The VS Code pictures were taken at the display's pixels, then brought to 1440 px wide (`sips -Z 1440`) and to 256 colours, so each stays well under 400 KB. The README's `run.png` and `agents.png` are cropped from the full-size `code-04` and `code-04b`.

## VS Code, 1440 px (`/tmp/gr-walk-28`, 88 s)

The pictures are in walk order. A reload (step 7) comes before the merges (step 6).

| Picture | What it shows | The check that passed there |
|---|---|---|
| code-01-plan.png | Home, then New run: the plan drafted in Plan, read from afar as compact cards. Add subtract with tests and Add multiply and divide side by side, then Write README listing functions, The whole goal, and Push main to origin past "asks you" in "Leaves your machine". The question is its card's own line, `? Should divide(a, 0) raise…`; the header chip reads "1 question · Run picks “raise ValueError”". | The plan drew 10 s after the goal was typed: 4 steps, every one drafted, two that wait for nothing and one that waits. The question shows. |
| code-02-edited.png | The first step renamed "Subtract, renamed" in its pane. The question was answered "return None" from the header's chip; its badge now reads `? Should divide(a… · return None`. | The card carries the new title; the chip went once the question had its answer. |
| code-03-two-at-once.png | Run is pressed. Both steps first need you for Claude Code's question about trusting the folder, said over each card and in the pane's red line. A click on Add multiply and divide put its terminal in front, at that question. Write README waits; Run's notice says the folder is not trusted yet. | Two steps at work, each in its own terminal named after it and its own worktree (`git worktree list`: `.graphene/steps/<run>/s1` and `s2`). The join reads "waits for “Subtract, renamed” and 1 more". |
| code-04-agent-prompt.png | The agent "Write test_muldiv.py unittest file" is a card beside the step that launched it, on haiku. Its pane is open on Prompt: general-purpose, claude-haiku-5-5, working. | The agent's card appeared; its Prompt tab holds the 1,690 characters it was sent. |
| code-04b-agent-terminal.png | Open in terminal: the agent's own terminal shows its prompt, two reads, `✎ write test_muldiv.py` and `python3 -m unittest test_muldiv`. | The terminal named for the agent is in front and its rows moved while the agent worked. |
| code-05-needs-you.png | Add multiply and divide needs you: its check of the subagent's file waits for approval in its terminal. | The card said needs you 1.2 s after the session's PermissionRequest hook (the hook's clock counts whole seconds). |
| code-05b-answered.png | Answered in the terminal: the card works again, and the terminal shows the agent finished. | After Enter, the card left needs you. |
| code-07-reloaded-mid-run.png | The window reloaded mid-run: the page and the step terminals came back. Add multiply and divide needs you again, for its commit. | The same 4 steps came back, and both step terminals. |
| code-06-all-done.png | Every step on this machine done, the run at Review with the push waiting for its click and Merge all in the header. Write README's Changed tab: `README.md created`, its test passed. | Each done step's Changed tab read: `subtract.py, test_subtract.py`; `muldiv.py, test_muldiv.py`; `README.md`. Totals: 961k tokens · ≈$0.13. |
| code-06b-merged-goal-passed.png | Merge all done; the header reads "Review 3 merged · check passed". The whole goal's pane: the goal's check · passed, `python3 -m unittest && test -f README.md`. | The goal's card's verdict is passed; `git log --merges main` has the merges; `python3 -m unittest` passes and `git status --porcelain` is empty. |
| code-08-push-asks.png | Push main to origin asks: its pane offers Let it go. | The bare origin had no refs before the click. |
| code-08b-pushed.png | After Let it go, the step ran `git push origin main` and is done, flagged `! pushed`. The pane's transcript path is blurred. | The bare origin has `refs/heads/main` after the click. |
| code-07b-reloaded-after.png | Reloaded once the run was over: every card done, "Review 3 merged · check passed", 1.2M tokens · ≈$0.14. | The run's page came back whole after the second reload. |

## Cursor, 680 px (`/tmp/gr-a25-walk-8`, all eight steps, 125 s)

Cursor 3.31 at 1360x860. The page sat beside `notes.md`, 680 px wide, with the side bar shut. Walk order is the same as in VS Code.

| Picture | What it shows | The check that passed there |
|---|---|---|
| cursor-01-plan.png | The plan, laid downward beside `notes.md`. `notes.md` was typed in the whole time. | All 35 keys typed while the plan was made and drawn landed in the file. The plan drew in 10 s with 4 steps, two of them free, and the question as the header's chip. |
| cursor-02-edited.png | "Subtract, renamed" in its pane under the canvas. The question was answered "return None" from the chip. | The title is on the card, and the chip went once the question was answered. |
| cursor-03-two-at-once.png | Two steps at work, both at Claude Code's trust question. | Two worktrees. The terminals are named after the steps, the clicked step's terminal is in front, and the join waits. |
| cursor-04-agent-prompt.png | The agent "Write test_muldiv.py unit tests" under its step, its Prompt tab under the canvas. | Its Prompt tab holds the 1,281-character prompt. |
| cursor-04b-agent-terminal.png | Its terminal once it ended: "— its turn ended —". | The agent's terminal read otherwise than at its first look (12 rows, then 9). runs.mjs then checked only that its text changed, not that it grew, so this alone does not show the agent's own lines arriving; the picture does, with its test run and its last words. Since, runs.mjs also asks that the agent's own transcript grew since the first look that named it (one named only later counts from then, not from nothing) (a VS Code walk, `/tmp/gr-a31-walk-1`: 348,754 → 352,484 bytes); it was not run again in Cursor. |
| cursor-05-needs-you.png | Add multiply and divide needs you for a command in its terminal. | The card said needs you 0.9 s after the session's PermissionRequest hook. |
| cursor-05b-answered.png | Answered in the terminal. | The card works again. |
| cursor-07-reloaded-mid-run.png | The window reloaded mid-run. The page came back as a graph at 680 px, with all three step terminals. | The same 4 steps came back. |
| cursor-06-all-done.png | Every step on this machine is done. The run is at Review, with the push waiting for its click and Merge all in the header. | Each done step's Changed tab read its files. The header's totals: 1M tokens · ≈$0.14. |
| cursor-06b-merged-goal-passed.png | Merge all is done, and the whole goal's pane reads passed. | 4 merges on main, the goal's verdict passed, and `git status` clean. |
| cursor-08-push-asks.png | Push main to origin asks. Its pane offers Let it go. | The bare origin had no refs before the click. |
| cursor-08b-pushed.png | After Let it go, the step pushed and is done. | The bare origin has `refs/heads/main` after the click. |
| cursor-07b-reloaded-after.png | Reloaded once the run was over: every card done, "Review 3 merged · check passed". | The run's page came back whole after the second reload. |

What stopped the walk here before (`/tmp/gr-walk-30`): after "Developer: Reload Window", Cursor brings its window back at its own 1000x800 a moment later. That is not the size the walk set. The page beside the file was then 500 px wide (340 px before the harness shuts Cursor's agent pane), and under 560 px a run's page is drawn as the list. At that width the list is the page's right drawing. The bug was that its rows carried no state the walk could read. Two fixes: a lane row now carries its card's mark and verdict, and the walk sets the window to its size again after each reload, as a person's window keeps its size. A walk run with only the first fix, on the list after the reload, also passed all eight steps (`/tmp/gr-a25-walk-5`).

A whole run at 1360 px with the side bar open (`node runs.mjs --app cursor --width 1360 --height 860`) passed all eight steps too (`/tmp/gr-a25-walk-1`).

`code-walk.json` and `cursor-walk.json` hold each walk's own lines.

## Not walked

- runs.mjs clicks none of Retry, Resume, Merge anyway, Stop, Edit as text, Add step and Talk to this agent. The whole goal's check ran by itself.
- A session Codex itself wrote. A Codex session was drawn in a real VS Code and a real Cursor window only from a hand-made file in the shape Codex writes, under a scratch `CODEX_HOME` (`e2e/codex.mjs`, [../codex/](../codex/)); Resume typed `codex resume <id>` into a stand-in, and Codex was not run.

## Walked by hand

Eight more goals went through New run on 29 November, after this walk, each in a new scratch repository in a throwaway VS Code driven through `e2e/lib.mjs` by hand, steps on haiku (the report of ui/runs-next's piece 11). Among them: Retry on a step whose check failed, the new session told that check (two goals); Resume on a step whose check could never pass, then Merge all; Merge anyway on a join whose check no work could pass, then Review and the goal's check, which failed and said why; Stop, then Retry on steps that never began; Edit as text with a step added by hand. No picture of these is committed.
