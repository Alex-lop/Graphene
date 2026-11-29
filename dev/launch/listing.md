# The Marketplace and Open VSX listing

For extension 0.12.0 (`alex-lop.graphene-vscode`). Nothing is published: the extension README still says it is not on
the Marketplace or Open VSX, and this text is for the day it is. Both stores show the extension's README as the
page, `description` as the line under its name, and `categories` and `keywords` as they are in package.json; Open VSX
reads the same package.json and takes the same .vsix. Publishing needs a Marketplace publisher token (`vsce publish`)
and an Open VSX token (`ovsx publish`); neither is in this repository.

## Short description

package.json's `description` today (two sentences, 268 characters; the stores cut a long one in a search list):

> Start Claude Code or Codex as you always do, and Graphene draws the session as a graph: what it is doing, what it changed and whether its tests passed. Or type a goal: New run… has Claude Code plan it, draws the plan and runs each step as a session. Nothing to set up.

A better one, 146 characters, leading with the new thing and cutting nothing the README does not say:

> Type a goal, and Claude Code plans it as a graph you can change, then runs each step in its own terminal. See into every agent. Nothing to set up.

I did not change package.json: its words are pinned by tests. If it is changed, move `tests/test_vscode_packaging.py`
and the README's lead in the same commit. One more thing for the same commit: the keyword `nemotron` is the CLI's,
not the editor's, and a stranger searching for it will not find what the page does.

## Long description

The extension's README leads with this; the first screen of the page is all most people read.

> **Plan a goal as a graph, run it, and see into every agent. Nothing to set up.**
>
> **New run.** Type a goal. Claude Code plans it in your folder, in 10 to 40 seconds, and the page draws the plan: a few steps, what waits on what, a question with its default. Change it where it is drawn, then press **Run**. Each step is one Claude Code session in the editor's own terminal, and steps that can run at once each get a git worktree. **Review** shows each step's diff and receipt, merges it on a click, and runs the goal's check.
>
> **Any session you start yourself.** Start Claude Code, Codex or Cursor's own agent as you always do: a page opens beside your file and draws that session as a graph. Click a card for its terminal. When it finishes, each card carries a receipt: the files it changed and whether its tests passed.
>
> **Into every agent.** Each agent a session or a step launched is a card under the one that launched it. Its pane opens on the exact prompt it was sent. **Open in terminal** follows it while it works.
>
> Nothing refuses, delays or holds your agent. Early: it runs Claude Code only, on macOS so far, and nobody outside has used it yet.

That is the README's own lead (its first six paragraphs, the pictures left out) with the last line added from "Know the
limits" in the root README. Drop the last line if the README should stay as it is.

## Categories and keywords

Categories as they are: `AI`, `Visualization`, `Other`. Keywords, in this order, 10 (the stores show the first few):
`claude code`, `coding agents`, `ai agents`, `multi-agent`, `parallel agents`, `agent graph`, `codex`, `cursor`,
`plan`, `worktree`. Dropped from today's list: `graphene` (the name is searched anyway), `nemotron`, `agents` and `ai`
(too broad to find anything). Marketplace allows up to 30.

## The three screenshots

1. **A run at work**: `editors/vscode/media/run.png` (2088x980). The goal, Plan, Run with 2 working, two steps at once
   in their worktrees, an agent beside its step and its Prompt tab open. It is the whole idea in one picture.
2. **Review and the goal's check**: `dev/process/runs/walk/code-06b-merged-goal-passed.png` (1440x900): every step
   done, "Review 3 merged · check passed", the whole goal's pane with its check passed. It is not in `media/`, so it
   would be copied there (about 400 KB) for the README to carry it; there is no picture of Review in `media/` yet.
3. **Into an agent**: `editors/vscode/media/agents.png` (2174x1596): the agent a step launched, its Prompt tab, its terminal.

Left out: `editors/vscode/media/session.png` (a session you started yourself, shown by the README already) and
`graph.png`; `walk-*.png` are Strict mode's, the CLI side. Alt text for each is the README's, which says what is in them.
The 30-second clip (`runs-clip.mp4`) cannot go on either store's page: both show images only, so the `.gif`
(`runs-clip.gif`, 2 MB) is the one that can, in the README, over the poster for a link to the mp4.
