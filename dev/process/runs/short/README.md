# The page in a short, narrow tab

Cursor with its chat open and a terminal under the editor leaves a page about 680 px wide and 350 to 450 px tall
under its header. With a card's pane open there, the graph had about 140 px of height: the card in hand was cut
at its top, and the zoom's buttons and the legend lay over the cards.

What changed, for a session's or a run's page in a narrow tab (wide tabs and strict mode's pages draw as before):

- The page never fits itself under `READ_MIN` (zoom.ts), where a compact card's title is 9 px on screen. Fit all,
  the buttons and a pinch still go lower.
- Laid downward, it opens on the card that matters: the card in hand, else one that needs you, else one at work,
  else the first not done (zoom.ts `downAt`). The card in hand is whole and clear of the foot. A canvas too short
  for it draws it smaller, down to 80%, and under that as its compact card.
- A pane opening under the canvas fits the page again on the card in hand, also after fit all.
- The pane takes half the page at most. The canvas keeps 128 px: a compact card, 12 px round it, and the buttons.
- Under 260 px of canvas the legend goes. The help's Marks show every dot it can show, with its word.

Preview page, Cursor Dark, 680x420, before and after. Shot with `node shoot.mjs editors/vscode OUT TAG`, which also
shoots 680x560, 500x400 and 680x900. These are hand-made fixtures, not a real session.

| Scene | Before | After |
|---|---|---|
| A plan, nothing chosen (unchanged) | ![](before-plan.png) | ![](after-plan.png) |
| A run, a working card in hand | ![](before-run.png) | ![](after-run.png) |
| Review, the goal in hand | ![](before-review.png) | ![](after-review.png) |
| A session of eight agents, one in hand | ![](before-agents.png) | ![](after-agents.png) |

Real Cursor windows: the run's walk (`e2e/runs.mjs --app cursor --beside --width 1360 --height 700`), the page
680 px wide beside a file with the terminal panel open, on a scratch repository and haiku. Before, from earlier
walks: [../walk/cursor-06b-merged-goal-passed.png](../walk/cursor-06b-merged-goal-passed.png) (graph at about a
quarter, after the walk's fit all) and [../cursor/cursor-680-prompt.png](../cursor/cursor-680-prompt.png). After:

| Step 4, an agent in hand | Step 6b, Review, the whole goal in hand |
|---|---|
| ![](after-cursor-04-agent.png) | ![](after-cursor-06b-goal.png) |

The canvas there is about 120 px tall: the cards are drawn whole and clear of the buttons, with no legend. Two
walks on this branch stopped, at step 4 and at step 6b: a card clicked after the pane closed and fit all was not on
screen. Fit all had not fitted. Whole cards did not fit even at 20%, and the compact ones were not tried under 79%,
so it opened the page at its own size on the card that needs you. And on a live page the next redraw undid it. Both
are fixed (zoom.ts `downFit`, main.ts `refit`), and the walk then passed all eight steps (`/tmp/gr-a28-walk-4`).
