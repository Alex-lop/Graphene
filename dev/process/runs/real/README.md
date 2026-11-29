# Two real sessions, before and after

Pictures of two real Claude Code sessions on Alex's Mac, as 0.11.0 drew them (`before-`) and as this branch
draws them on its finished look (`after-`, taken again on 29 November), at full width and at 680 px. What Alex typed is taken out before anything is drawn
(`../real.mjs`: every request's card reads "a request of Alex's"); the agents' cards keep the titles the
session's own agents gave them. The sessions themselves are not in the repository.

| | before (0.11.0) | after |
| --- | --- | --- |
| The sessions run, full width | ![](before-sessions-run-full.png) | ![](after-sessions-run-full.png) |
| The sessions run, 680 px | ![](before-sessions-run-680.png) | ![](after-sessions-run-680.png) |
| The session that planned this run, full width | ![](before-planning-full.png) | ![](after-planning-full.png) |
| The session that planned this run, 680 px | ![](before-planning-680.png) | ![](after-planning-680.png) |

What changed on them:

- **The sessions run.** Its eight agents said "waiting" hours after they had finished; each now says done, from
  its own file, with its last words under it. The header said "pytest failed · 39 to look at": the failed run was
  followed twenty seconds later by a pass of the same suite that a subagent's `cd` had filed under another
  folder. It now says "ran, result not seen" (the session's last runs went to the background), then the three
  kinds most worth a look, counted, and how many more. The brief's "sixteen agent transcripts" were sixteen
  files: eight transcripts and eight `.meta.json` notes. The session launched eight agents, and eight are drawn,
  each under the request that launched it with its model as a chip, its tests' tick, and its time and cost under
  it. Its 49 commits are cards too, a push closing a group: seven cards between its two requests and its
  agents, each titled by its first commit and saying pushed or committed and how many. The header's right end
  has the page's totals: 17 done · 297.3M tokens · ≈$137.32 (API prices, an estimate). At 680 px the cards are
  compact, each a mark and its title with its flag over it.
- **The session that planned this run.** `/clear` and `/model` were cards; they are not any more (9 cards, now
  7). Every card said "ran no tests" though none changed code; none says it now. Its header: "wrote outside
  the folder ×5", and 7 done · 11M tokens · ≈$7.04.

To take them again: `node --experimental-strip-types dev/process/runs/real.mjs <checkout>/editors/vscode
<session>.jsonl <out folder> <name>`.
