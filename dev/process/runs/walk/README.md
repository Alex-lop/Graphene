# The run's walk, on real sessions

`editors/vscode/e2e/runs.mjs` walked DONE MEANS in `dev/prompts/runs.md` on 29 November, on the finished look. It used a real editor in a throwaway profile under `/tmp`, with only the extension installed and no `graphene` on its PATH. The folder was a new git repository, `/tmp/gr-walk-<n>`, holding a small Python calculator with unittest tests and a `.gitignore`. Its `origin` was a bare repository, `/tmp/gr-walk-<n>-origin.git`. Each step was a real Claude Code 2.1.332 session on haiku: `graphene.runs.claude` was `command claude --model haiku --permission-mode default`, so every write asked first. The walk answered each prompt in the step's terminal, as a person would.

The goal, as it was typed (`GOAL` in the script):

> Grow this calculator, with tests that run with python3 -m unittest. Two steps can run at the same time: one adds subtract(a, b) in a new file subtract.py with its tests in test_subtract.py; the other adds multiply(a, b) and divide(a, b) in a new file muldiv.py, and that step must launch a subagent (the Agent tool) to write its tests in test_muldiv.py. Ask me whether divide by zero raises ValueError or returns None, with raising ValueError as the default. Then a step that waits for both writes README.md listing every function. Last, as its own step, push the branch main to the remote origin.

The command lines, from `editors/vscode`:

```sh
npm run package
cd e2e
node runs.mjs --scale device --out <scratch folder>                                  # VS Code, all eight steps, 1440x900
node runs.mjs --short --app cursor --width 1360 --height 860 --out <scratch folder>  # Cursor, steps 1 to 4, the page 680 px wide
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

## Cursor, 680 px (`/tmp/gr-walk-31`, steps 1 to 4, 63 s)

| Picture | What it shows | The check that passed there |
|---|---|---|
| cursor-01-plan.png | The plan laid downward in a 680 px page beside `notes.md`, which was typed in the whole time. The question is its card's own line and the header's chip. | All 37 keys typed while the plan was made and drawn landed in the file, which kept the keyboard. 4 steps, two of them free. |
| cursor-02-edited.png | "Subtract, renamed" in its pane under the canvas. The question was answered "return None" from the header chip. | Title on the card; the chip went once answered. |
| cursor-03-two-at-once.png | Two steps at work, both at Claude Code's trust question; Add multiply and divide's terminal in front. | Two worktrees, the terminals named after the steps, the clicked step's in front, the join waiting. Run's trust notice was read in Cursor's notification centre. |
| cursor-04-agent-prompt.png | The agent "Write test_muldiv.py" under its step, its Prompt tab under the canvas. | 1,288-character prompt in its Prompt tab. |
| cursor-04b-agent-terminal.png | Its terminal once it ended: "Ran 3 tests … OK", then "— its turn ended —". | The agent's terminal moved while it worked. |

`code-walk.json` and `cursor-walk.json` hold each walk's own lines.

## Not walked

- All eight steps in Cursor at 680 px (`--beside`, `/tmp/gr-walk-30`): steps 1 to 5 and the mid-run reload passed. After the reload Cursor shows its side bar again, the page is narrower and comes back as the list (lanes), whose rows carry no mark the walk reads; it stopped answering prompts and step 6 waited out its 900 s.
- runs.mjs clicks none of Retry, Resume, Merge anyway, Stop, Edit as text, Add step and Talk to this agent. The whole goal's check ran by itself.

## Walked by hand

Eight more goals went through New run on 29 November, after this walk, each in a new scratch repository in a throwaway VS Code driven through `e2e/lib.mjs` by hand, steps on haiku (the report of ui/runs-next's piece 11). Among them: Retry on a step whose check failed, the new session told that check (two goals); Resume on a step whose check could never pass, then Merge all; Merge anyway on a join whose check no work could pass, then Review and the goal's check, which failed and said why; Stop, then Retry on steps that never began; Edit as text with a step added by hand. No picture of these is committed.
