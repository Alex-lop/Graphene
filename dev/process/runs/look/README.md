# Runs, against the canvas

Piece 6 of the runs prompt: five scenes, each as the canvas (the 16 November design), as 0.11.0 drew it, and as the product draws it now. Full width first, then 680 px. Open [index.html](index.html) from a checkout for the same page.

## A plan

Full width, 1440 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-full.png) | ![](before-plan-full.png) | ![](after-plan-full.png) |
| the canvas, `dev/ui/canvas.png` | the same planner session as 0.11.0 drew it: one card for the message typed (0.11.0 had no runs) | a real run in VS Code (scratch repo, haiku): the plan just drawn, 4 steps, one question |

680 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-680.png) | ![](before-plan-680.png) | ![](after-plan-680.png) |
| `canvas.html?still` at 680 px | the same planner session as 0.11.0 drew it: one card for the message typed (0.11.0 had no runs) | a real run in Cursor (scratch repo, page beside a typed file, cropped to the page) |

## A run with two steps working

Full width, 1440 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-full.png) | ![](before-step1-full.png) | ![](after-working-full.png) |
| the canvas, `dev/ui/canvas.png` | step 1's own session as 0.11.0 drew it (a different session from the run: 0.11.0 drew sessions one at a time) | a real run in VS Code: two steps at once in two worktrees, one agent's prompt open |

680 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-680.png) | ![](before-step1-680.png) | ![](after-working-680.png) |
| `canvas.html?still` at 680 px | step 1's own session as 0.11.0 drew it (a different session from the run: 0.11.0 drew sessions one at a time) | the product's sample data (fixture run-working, Cursor Dark): no real Cursor picture of this moment exists |

## A run waiting on a person

Full width, 1440 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-full.png) | ![](before-step2-full.png) | ![](after-needs-full.png) |
| the canvas, `dev/ui/canvas.png` | step 2's session as 0.11.0 drew it | a real run in VS Code: the card is at needs you (the trust prompt of the step's terminal) |

680 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-680.png) | ![](before-step2-680.png) | ![](after-needs-680.png) |
| `canvas.html?still` at 680 px | step 2's session as 0.11.0 drew it | a real run in Cursor (scratch repo, cropped to the page): two steps need you; the stage shrinks to a strip |

## A finished run

Full width, 1440 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-full.png) | ![](before-step4-full.png) | ![](after-done-full.png) |
| the canvas, `dev/ui/canvas.png` | the last step's session (Push main) as 0.11.0 drew it | a real run in VS Code: all four steps done, three merged, goal check passed, branch pushed |

680 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-680.png) | ![](before-step4-680.png) | ![](after-done-680.png) |
| `canvas.html?still` at 680 px | the last step's session (Push main) as 0.11.0 drew it | the product's sample data (fixture run-review): not finished, its last step asks the person; no real Cursor picture of a finished run exists |

## A session with its agents and one agent's Prompt tab

Full width, 1440 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-full.png) | ![](before-step2-full.png) | ![](after-agent-full.png) |
| the canvas, `dev/ui/canvas.png` | the same step's session (the one that launched that agent) as 0.11.0 drew it | a real run in VS Code: the subagent "Write test_muldiv.py" selected, Prompt tab open, 1,690 characters |

680 px

| Canvas | Before | After |
|---|---|---|
| ![](canvas-680.png) | ![](before-step2-680.png) | ![](after-agent-680.png) |
| `canvas.html?still` at 680 px | the same step's session (the one that launched that agent) as 0.11.0 drew it | a real run in Cursor (scratch repo, cropped to the page): the subagent's Prompt tab open |

## What still differs from the canvas

- At 680 px the product shows a card's detail under the graph, and with a card open (needs-you and agent scenes) the stage shrinks to a strip a few cards tall, so the graph is mostly gone. The canvas keeps its detail in a side pane and never meets this width, so it has no answer to compare with.
- The canvas's detail pane has a Scope tab (what a step may change, what it may run, what held, tokens). The product's pane has Prompt, Changed, Checks, Activity, Cost: no Scope view of a step's limits is drawn.
- The canvas is one wide flow with 'this machine' and 'leaves your machine' regions side by side. In the product the machine region is cut off by the open detail pane at 1440 px (the Leaves-your-machine region is half hidden), and in the sample data at 680 px the plan stands in one column.
- At 680 px the cards are compact (title only, no tile, no scope chip or check line), where the canvas's card always carries its tile, scope chip and check chip. This is on purpose for width, but it is the biggest visible gap.
- Header: the canvas's single row (title, issue chips, steps, toggle, totals) wraps badly itself at 680 px; the product's two-row header holds, but its totals and the step that needs you sit on different lines from the canvas's. Totals can disagree with the stage (a run page said '3 working' while the stage said 'Run 2 working').
- The foot line under cards (files, time, cost) shows in the full-width pictures; the canvas's badges above cards (question, refused write) are there too, but the walk's cards have few: no 'refused' badge was drawn because no write was refused.
- Before pictures show only a lone card because 0.11.0 drew one card per typed message and the request text is replaced by 'a request of Alex's'; the comparison is by structure, not by text.
- The agent scene, as real pictures, has the editor's terminal under it with Claude Code's vim '-- INSERT --' line; not part of the page, but it is in the frame.
