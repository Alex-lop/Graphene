# Edges, badges, regions and the pane in a short tab

Four look glitches left in the pictures of 28 November, each reproduced in the preview page, fixed, and shot
before (b585c185) and after. Hand-made fixtures in Cursor Dark (`shoot.sh`), except the real session: a scratch
session of haiku with two agents, through [../real.mjs](../real.mjs). Nothing here is from a real person's session.

| Ruling | Before | After |
|---|---|---|
| 1. Edges leave and enter a card level. Across, a fan in a gap of 24 px met its ports at a slant; now each runs level 10 px out of its port and into the next (`layout.ts curve`) | ![](before-1-run-1440.png) | ![](after-1-run-1440.png) |
| 1. A session's agents, across | ![](before-1-agents-1440.png) | ![](after-1-agents-1440.png) |
| 1. Downward: out of a foot and into a top, level the same way | ![](before-1-plan-680.png) | ![](after-1-plan-680.png) |
| 2. 680x560, Review: the question's badge lay over the "asks you" pill. The step stands its badge's room lower, the pill on the line above it | ![](before-2-review-680x560.png) | ![](after-2-review-680x560.png) |
| 4. 680x310, a pane under the canvas: its sticky acts covered its ×. Under 320 px tall the head stays at the pane's top and the acts come after the body | ![](before-4-run-pane-680x310.png) | ![](after-4-run-pane-680x310.png) |
| 4. 680x260: the pane was 22 px, its × cut. It keeps 44 px; the canvas gives way to 84 px | ![](before-4-agents-pane-680x260.png) | ![](after-4-agents-pane-680x260.png) |
| 5. 680x420, Review with the goal in hand: MACHINE half under the zoom's buttons. A label the page placed under them is not shown; after a pan it shows | ![](before-5-review-pane-680x420.png) | ![](after-5-review-pane-680x420.png) |

## The five scenes, at 1440 and 680

| Scene | Before 1440 | After 1440 | Before 680 | After 680 |
|---|---|---|---|---|
| A plan | ![](before-look-plan-1440.png) | ![](after-look-plan-1440.png) | ![](before-look-plan-680.png) | ![](after-look-plan-680.png) |
| A run | ![](before-look-run-1440.png) | ![](after-look-run-1440.png) | ![](before-look-run-680.png) | ![](after-look-run-680.png) |
| Review | ![](before-look-review-1440.png) | ![](after-look-review-1440.png) | ![](before-look-review-680.png) | ![](after-look-review-680.png) |
| A session with agents | ![](before-look-agents-1440.png) | ![](after-look-agents-1440.png) | ![](before-look-agents-680.png) | ![](after-look-agents-680.png) |
| A real session (scratch, two agents) | ![](before-look-real-full.png) | ![](after-look-real-full.png) | ![](before-look-real-680.png) | ![](after-look-real-680.png) |

Wide tabs draw as before but for the edges' level ends. Strict mode's pages keep their edges as they were: its
picture, shot again after the change, is the same file byte for byte, so it is not shown.

Ruling 3 was not landed. At 1280 px with a pane open the region "Leaves your machine" is still cut at the page's
right. The fix that was built fitted a run beside a pane as compact, title-only cards, at 1440 px too, where whole
cards fit: that gave up the canvas's card to show a frame, so it was left out.

## What still differs from the canvas

- The columns stand 24 px apart where the canvas has about 48: the curves are level at their ports but upright
  between them, where the canvas's lean.
- Across, the "asks you" pill fills the gap between the regions and touches both ports; the canvas's has room.
- Downward, a line into a card with a question's badge runs behind the badge to the card's top.
- Beside a pane at 1280 px a run's last region is cut at the right; the canvas shows it whole.
- At 680 the cards stand in rows down the page and the regions are side by side only across, as before.
- A label hidden by the page is gone, not moved: the canvas never meets a canvas this short.
