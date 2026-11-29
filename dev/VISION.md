# What Graphene is becoming

Alex, 28 November 2026. This is the direction. The prompt that carries it out is
[prompts/runs.md](prompts/runs.md). It keeps the direction of 24 November (a page that draws a session,
with nothing to set up; [prompts/sessions.md](prompts/sessions.md), PR #70) and puts the run back at the
centre of it, as the canvas of 16 November drew one ([ui/canvas.html](ui/canvas.html)), without the gates.

## In one paragraph

Type a goal. Claude plans it into a few steps, and the page draws them: what runs at once, what waits
for what, a question with its default. Edit the plan if you like, then press Run. Graphene starts one
Claude Code session per step in the editor's own terminals and draws them live, each with a receipt, and
each agent a step launches with the prompt it was sent. Or start Claude Code or Codex the way you always
do, and a page draws that session. Nothing refuses, delays or holds an agent, and nothing needs setting up.

## Why it changed

0.11.0 drew a chat: one card per message the person typed. Of 66 real sessions in thirty days, none
used a task list, 18 launched subagents and 48 had neither, so three pages in four were a straight line of
cut-off prompts. The canvas of 16 November drew a run: a goal cut into steps, several agents at once, a
step that waits for two others, a check for the whole goal. That is the picture worth opening. What kept
people away was never the plan. It was the gates in front of it, and those stay gone.

## The words

- **session**: one agent conversation, as Claude Code or Codex records it on disk
- **agent**: a subagent or workflow agent a session launched; it has its own transcript
- **page**, **card**: one Graphene graph tab in the editor, and one piece of work on it
- **receipt**: what a card says about the work after it happened
- **run**: a goal, its plan of steps, and the sessions Graphene started for them
- **step**: one card of a run's plan; once it runs, it is one session
- **Plan, Run, Review**: a run's three stages, as the page's header shows them
- **strict mode**: Graphene as it was (plan first, scopes, checks, hooks), opt-in

## A run

- **Plan.** One box for the goal. The plan comes from Claude Code in the open folder, with nothing
  installed: two to seven steps, each with a short title, the prompt for its agent, the steps it waits
  for, and a check. It draws drafted. Rename a step, edit its prompt, drop it, add one, link two, answer a
  question. Nothing starts until Run.
- **Run.** Each ready step is a Claude Code session in one of the editor's terminals, so the terminal on
  a click is that terminal. Steps that run at once each get a worktree. A step that needs a person says so.
- **Review.** Every card with its receipt, the run's totals, each step's work merged on one button, and
  the whole goal's check run once after the merges.

The plan is structure, never a fence. Nothing refuses a write or holds a session's end. Only one thing
waits for a click: a step that pushes or opens a pull request, because that leaves the machine.

## A session you started yourself, and agents you can see into

The way in that needs nothing, kept and made better. Its cards come from what the agent already wrote: its
task list or plan, the agents it launched, its commits, and last the requests the person typed. Slash
commands that only keep house are never cards, and tool calls never are: they are the activity inside one.

Every agent a session or a step launched is a card under the card that launched it, working or done from
its own file. Its pane opens on the prompt it was sent, word for word, with its type, model and effort,
then what it returned. One button opens that agent's session in a terminal in the editor.

## Four questions, and receipts

Other tools draw every tool call, or columns of tasks. Graphene draws the steps of one goal, and every mark
answers one of four questions: what is it doing, does it need me, what did it change, did it work. A mark
that answers none of them comes off.

- Files a card changed, each opening its diff; the checks it ran, the last run of each suite deciding.
- Three honest states for tests: passed, failed, ran none. A tick only for a pass that was seen.
- A flag is a fact with the line that shows it, ranked, at most three in sight. A guess says it is one.
- Tokens come from the transcript. A dollar figure is an estimate at API prices and says so.

## The look

The canvas of 16 November is the bar: its header with Plan, Run and Review and the run's totals, its card
(tile, title, chips, a foot line of files, time and cost), its curves, the badges above cards, the regions
"this machine" and "leaves your machine", a side pane for the card in hand. Calm, with motion only where
work is happening, and every colour through the theme.

## Strict mode

The engine under `src/` and its tests stay as they are. A folder with a Graphene plan works as it did, and
its "refused" marks show only there. It is one short section of the README, and nobody passes through it
to see a graph or start a run.

## What it is not, and how it is judged

Not a guardrail anyone must set up, not a general automation tool, not a web app. The extension reads
local session files and sends nothing anywhere. It is judged by real runs, by honest labels, and by how it
feels in the hand: a claim proven only on a scripted stand-in says so.
