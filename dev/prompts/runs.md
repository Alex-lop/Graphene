# The runs run

The prompt of 28 November 2026, as it was sent. The direction it carries out is [../VISION.md](../VISION.md).
The one before it is [sessions.md](sessions.md).

```text
You are running the runs run on Graphene, unattended, overnight, for Alex Lopez.

You are Fable 5.2, the most capable agent in the world, and the orchestrator of this run: Alex is
handing you his whole week. Act like it. Make the calls a great designer-engineer would make, hold every page to the 16
November canvas, prove things on real sessions, and do not stop at good enough. When he wakes up
on Sunday he wants to open one pull request on GitHub, see a beautiful product, green CI and a
current README, and press Merge.

WHY THIS RUN

PR #70 (merged into main, extension 0.11.0, not tagged) made Graphene's default "sessions":
install the extension, start Claude Code or Codex as always, and a page draws that session as a
graph, with its terminal on a click and a receipt on each card. The plumbing is good. The
picture is not, and Alex says so: beside the canvas of 16 November (dev/ui/canvas.html and
dev/ui/canvas.png; a 4-second recording of it is on his Desktop, "Screen Recording 2026-11-16
at 1.20.39 PM.mov", with a narrow no-break space before "PM") the new pages look flat and say
little. He thinks the direction is right and needs a last few pushes. This run is those pushes.

The reason is what the page draws, not its CSS. The 16 November canvas drew a run: a goal cut
into steps, several agents at once, a step that waits for two others, a question with its
default, a check for the whole goal, a draft PR in a region called "leaves your machine", a
header with Plan, Run and Review and the run's totals, and a side pane for the card in hand.
0.11.0 draws a chat: one card per message the person typed. Of the 66 real sessions on Alex's
Mac in the last 30 days (scratch ones under /private left out), 0 used the built-in task list,
18 launched subagents and 48 had neither. Three pages in four are a straight line of cut-off
prompts, and no stylesheet fixes that.

What was seen on 25 November, 0.11.0 in a throwaway VS Code on ~/Desktop/sessions-run:
- The session that planned this run: three cards, `/clear` then `/model` then its first
  message, each saying "ran no tests".
- The sessions run itself (49 commits, six pieces, sixteen agent transcripts): two cards for
  Alex's two messages and eight agent cards, all eight "waiting" hours after they finished. The
  six pieces, which were the work, are not on the page. Nothing shows what each agent was told.
  The header says "pytest failed · 39 to look at" for a run whose CI finished green.
- Good, and kept: the page opens by itself beside the file and leaves it the keyboard; a click
  opens a side pane and the agent's terminal; Home lists sessions; Resume in terminal.

The decision: the run comes back as Graphene's main object, without the gates. A person types a
goal. Claude plans it into a few steps. The person sees the 16 November graph, edits it if they
like, and presses Run. Graphene starts one Claude Code session per step in the editor's own
terminals and draws them live, each with its receipt. The plan is structure, never a fence:
nothing refuses a write, holds a session's end, or makes a person file anything first. Watching
a session you started yourself stays, as the way in that needs nothing, and gets better cards.

What Alex wants most, in his words: to see the actual subagents and the prompt actually sent to
each, and a button that opens that agent's session in a terminal in Cursor or VS Code. He knows
it is hard. Try it properly.

Agent Flow (github.com/patoles/agent-flow) draws every tool call. Vibe Kanban and Cline Kanban
draw columns of tasks. None draws the steps of one goal with what waits on what, what each agent
was told, and a receipt on each. That is the gap. Every mark on a page still answers one of four
questions: what is it doing, does it need me, what did it change, did it work. A mark that
answers none of them comes off.

WORDS

- session: one agent conversation, as Claude Code or Codex records it on disk
- agent: a subagent or workflow agent a session launched; it has its own transcript
- page: one Graphene graph tab in the editor
- card: one piece of work on a page
- receipt: what a card says about the work after it happened
- run: a goal, its plan of steps, and the sessions Graphene started for them
- step: one card of a run's plan; once it runs, it is one session
- Plan, Run, Review: a run's three stages, as the canvas's header shows them
- strict mode: plan first, scopes, checks, hooks; opt-in, unchanged by this run

WHAT TO BUILD, IN THIS ORDER

A piece lands whole, with its checks green, or it does not land. All of it is in editors/vscode
unless a piece says otherwise. Pieces 1 to 7 are the pull request Alex merges on Sunday morning;
pieces 8 to 11 come after it (see THE MORNING).

1. What is wrong on real sessions.
   - Finished agents show "waiting". In src/sessions/snapshot.ts a card still under way in an
     idle session gets state "waiting", says "idle". Each agent's transcript has a
     agent-<id>.meta.json beside it with `finished`, and its end is a `SubagentHandback`. A
     finished agent is done, and its status line is its last words.
   - The sessions run has sixteen agent transcripts and its page draws eight. Find out why, and
     draw every agent the session launched (folding is fine, losing one is not).
   - Slash commands are cards. /clear, /model, /config, /compact, /resume and the like are
     housekeeping and never a card. A command that asks for work (a skill, /review) may stay,
     titled from what it asked.
   - The sessions run's header says "pytest failed". Find the command and line that decided it.
     If a later run of the same suite passed under another spelling (-n auto, -q, -k, a cd in
     front), the verdict is wrong: match a suite by what it runs, not by its exact text. If it
     is right, say which command failed and when.
   - "39 to look at" says nothing. Rank the flags (a write outside the folder, a force flag, a
     hard reset, a test edited after it failed first; a push to the session's own branch last),
     show at most three, fold the rest behind a count.
   - "ran no tests" on a card that changed no code is noise. Say nothing there.
   Done when: a unit test on a hand-made fixture for each, and the two real sessions above shot
   before and after.

2. Agents you can see into. Alex's first ask: give it the care of a whole piece.
   - Every agent a session launched is a card under the card that launched it: its description
     as the title, a tile for its type, a chip for its model, working or done from its own file.
     Agents launched by a workflow fan out from the workflow's card.
   - Its side pane opens on a Prompt tab: the exact text the agent was sent, verbatim, in full,
     scrollable, with a Copy button. Beside it: its type, model and effort, background or not,
     which card launched it and when. Then Returned: its final message, in full. Sources: the
     parent's Agent tool call (input.prompt, description, subagent_type, model), the agent's
     .meta.json (agentType, description, model, pickedEffortModel, requestShape, toolUseId,
     finished), and the agent transcript's first user line. Find where workflow agents'
     transcripts and prompts live and cover them too. A step of a run shows its prompt the same
     way, and so does a request card (the person's own words, in full).
   - "Open in terminal" on an agent's card and in its pane: a terminal in the editor's own panel
     (VS Code or Cursor), named after the agent, that shows the agent's session the way Claude
     Code's own screen would: its prompt at the top, then its words, each tool call and the end
     of its output, following live while it works, readable after it ends.
   - Then the real thing: make an agent's conversation open as a live `claude` that Alex can talk
     to. Try, on scratch sessions only: `claude --resume` with the agent's id, `--fork-session`,
     and forking the agent's lines into a new session file (a fresh id, its lines made a main
     conversation) then `claude --resume <new id>`. A fork writes a new file, only on a click,
     and never edits an existing session file. If Claude Code will not take any of them, say in
     the debrief what each attempt did, and keep the terminal view.
   Done when: on the sessions run's page every agent shows its prompt verbatim and its model,
   and opens in a terminal; in a scratch session with an agent at work, its terminal moves while
   it works; a finished scratch agent continues in a real `claude` if Claude Code allows it;
   tests on fixtures (meta finished, a handback, a missing meta file, an agent still writing, a
   workflow agent).

3. The canvas's frame, for sessions and runs alike.
   - The header from canvas.html: the title; for a run, the stepper Plan · Run · Review with
     each stage's time and count; on the right the totals: done, working, waiting, needs you,
     tokens, cost.
   - Tokens are in the transcript: each assistant line's message.usage has input_tokens,
     cache_creation_input_tokens, cache_read_input_tokens and output_tokens. Sum them per card
     (an agent's from its own file) and per page. Alex is on a subscription, so a dollar figure
     is what the same tokens would cost on the API: one price table in one file, dated, and the
     figure labelled as an estimate wherever it shows.
   - Each card's foot line as in canvas.html: files · time · cost.
   - The side pane's tabs as in the canvas, filled from what happened: Prompt (piece 2); Changed
     (the canvas's file tree, "written" against each file the card wrote, a click opens its
     diff); Checks (each command, its last result, the line that shows it); Activity (the
     transcript's tail); Cost (the canvas's bar: reading, writing, its checks). Keep the
     terminal button.
   Done when: pictures of a real session and of a run fixture beside canvas.png, at 680 px and
   full width.

4. A run: Plan.
   - "New run…" on Home, on the empty page and in the palette: one box for the goal.
   - The plan comes from Claude Code in the open folder, with nothing installed:
     `claude -p --permission-mode plan --output-format json --json-schema <schema> <goal>`
     (check every flag on the installed version first). The schema: 2 to 7 steps, each with a
     title of at most five words, the prompt for its agent, the files it will likely touch, the
     steps it waits for, an optional check command, and questions with a default each ("CSV or
     Excel · default CSV"). The planning session is a card at the run's start, as the canvas's
     "Plan 0:42 · 5 steps · 1 question".
   - The plan draws as the canvas does, its steps drafted. The person can rename a step, edit
     its prompt, drop it, add one, link two and answer a question; "Edit as text" opens the plan
     as a file. "Stop after the plan" is on by default: nothing starts until Run.
   - A run lives in the extension's own storage (context.storageUri), never in the person's
     repository, and comes back after a reload.
   - Reuse what the drawing already has for drafted steps (src/graph/draft.ts and the add, link
     and edit commands) where it fits. Do not call the Python CLI and do not change src/.
   Done when: three different goals on a scratch repository each give a plan that draws in
   under a minute, with a fan-out and a join in at least one; unit tests for the schema, for a
   plan that does not parse (one line says so), and for a run's storage across a reload.

5. A run: Run and Review.
   - Run starts each ready step as a Claude Code session in one of the editor's own terminals,
     so the terminal on click is that terminal: `claude --session-id <uuid> -n "<title>"
     "<prompt>"`. Graphene picks the id, so it knows the session's file before its first line.
     A step starts when every step it waits for is done. A step's own agents show as piece 2
     draws them.
   - Steps that run at once in a git repository each get their own worktree (`claude --worktree
     <name>` or `git worktree add`; find where -w puts it, and keep worktrees out of the
     person's changes). Review brings each step's work back: its diff, and one button that
     merges it into the branch the run started from, a conflict said in one line. A folder that
     is not a git repository runs its steps one at a time.
   - Needs you, for real: a session Graphene starts gets hooks of its own through
     `--settings <json>` (the Notification hook, and whatever event marks a permission prompt on
     this version), writing to a file the extension watches. Nothing in the person's own
     settings changes. A session Graphene did not start keeps today's rule.
   - Each step runs in the person's own permission mode: they answer prompts in its terminal. A
     step that fails or stops says so on its card, with Retry (a new session, the old one's last
     words in its prompt) and Resume.
   - The canvas's marks: "waits for <step>" under a waiting card; a question's badge above its
     step; "asks you" on a step that needs a person before it runs (anything that pushes or
     opens a PR: nothing leaves the machine without a click); the region "leaves your machine"
     around such steps.
   - Review: every card with its receipt, the run's totals, and the whole goal's check run once
     in the folder after the merges.
   Done when: DONE MEANS below, walked on real sessions.

6. Beautiful, against the canvas.
   - Alex's words: make the UI beautiful. canvas.html is the bar: its card (agent tile, title,
     scope chip, check chip), its foot line, its curves, the badges above cards, the regions,
     the legend, the zoom, the colours of working, landed, needs you and drafted, its spacing
     and its calm. Motion only where work is happening. Every colour through media/tokens.css,
     in Cursor Dark, Default Dark+, a light theme and high contrast. Look at real pages at 680 px
     (his Cursor with its chat open) and at full width, and fix what you would not ship.
   - One page Alex opens in a browser (dev/process/runs/look/index.html): five scenes (a plan, a
     run with two steps working, a run waiting on a person, a finished run, a session with its
     agents and one agent's Prompt tab open), each as canvas, before and after, side by side, at
     680 px and full width. Real runs and sessions wherever one exists.
   - A Fable agent who has seen only canvas.png and your pictures says what still differs and
     what is not beautiful yet. Fix, and ask a fresh one. Two or three rounds.
   Done when: that page is in the PR and the last critic finds nothing that matters.

7. The README, the pictures, the version: ready to merge.
   - Both READMEs lead with New run, with watching any session, and with seeing into its agents,
     each with a picture from a real run; strict mode stays one short section. "Know the limits"
     says what ran on real sessions and what did not, what a receipt cannot see, and that the
     extension reads local session files and sends nothing anywhere.
   - editors/vscode/media/graph.png and the walkthrough's pictures show the new look.
   - Version 0.12.0 for the extension; CHANGELOG entries; docs/RELEASING.md current.
   - Keep the README true as each piece lands, not only here: its tests pin its words.

8. Better cards for a session you started yourself.
   - With no task list and no subagents, a session's commits are its cards: the `git commit`
     tool calls in its transcript (their messages are short human titles) and git's log for the
     session's folder. The request that led to them is their parent.
   - A long session still reads in one screen. The sessions run has 49 commits: group them (by
     push, by the request above them, by a quiet gap; your call, with that session as the test),
     fold older groups, open one on a click.
   Done when: the sessions run's page shows its six pieces of work in one screen at 680 px and at
   full width; fixtures cover it.

9. Launch kit. A 30-second clip of a real run, goal to receipts, from a throwaway editor window,
   with the goal written down so Alex can run it again; the Marketplace and Open VSX listing
   text; a draft Reddit post. All in dev/launch/. Nothing posted.

10. Cursor's own agent. ~/.cursor/projects/<folder>/agent-transcripts/<id>/<id>.jsonl holds
   requests, tool calls with their inputs and `turn_ended`, with no timestamps and no tool
   results (24 November; check again). A third reader behind the same interface.

11. More real goals through New run in scratch repositories, each thing that gets in the way
   fixed with its test, until the limit.

DONE MEANS

This walk, on real sessions, with a picture at each step in the PR. VS Code in a throwaway
profile (a short --user-data-dir under /tmp), only the extension installed, no `graphene` on its
PATH, on a new git repository holding a small Python project with tests:
  1. Home, New run, a goal that needs three or more steps, two of which can run at once. The
     plan draws in Plan, with a question and its default.
  2. Rename a step, answer the question, press Run.
  3. Two steps work at once, each in its own terminal and worktree. Click one: its terminal. The
     step that waits on them says so.
  4. One step launches an agent: its card appears under the step, its Prompt tab shows what it
     was sent, and Open in terminal shows it working.
  5. One step meets a permission prompt: its card says needs you within a few seconds. Answer it
     in its terminal; the card goes back to working.
  6. Every step done: Review shows each receipt and the run's totals. Merge the steps; the whole
     goal's check passes.
  7. Reload the window mid-run and again after: the run comes back both times.
  8. A push step waits for its click and pushes only after it, to a bare repository under /tmp,
     never to GitHub.
Then steps 1 to 4 in Cursor at 680 px, and the sessions run's page with its agents shot again.

THE MORNING

Alex wakes on Sunday 29 November and wants to merge. Use `date`; times are his (EST).
- By 08:00, PR ui/runs is ready: out of draft, the three `test (ubuntu-latest, …)` legs and
  vscode-e2e green on its last commit, no conflict with main, the README current with its pinned
  tests passing, the .vsix in ~/Downloads, and the debrief written. That is the deliverable;
  everything else serves it.
- Plan backwards from it. CI takes a while and can fail for reasons of its own. Start no new
  piece on ui/runs after about 05:00; from then: finish or take out the piece in hand, the full
  checks, the walk, the pictures, the debrief, CI, `gh pr ready`.
- ui/runs only ever takes whole pieces. A piece that is not whole by 05:00 lives on its own
  branch and goes to ui/runs-next. Pieces 8 and 10 touch only the readers: agents may build them
  in parallel, and either joins ui/runs if it is whole and reviewed before 05:00.
- After ui/runs is ready, do not push to it again, so what Alex reads is what he merges. Keep
  spending the week on ui/runs-next, branched from ui/runs, with its own draft PR based on
  ui/runs, from piece 8 on, until the limit. Its debrief is that PR's description.
- If CI on ui/runs is red at 08:00, its first line says why and what fixes it.

WHERE

- Your clone: ~/Desktop/runs-run/Graphene, fresh from origin/main at 5e2237a9 (PR #70's merge).
  This prompt is in it, uncommitted, at dev/prompts/runs.md. Never work in
  ~/Desktop/AllThingsAgenticHackathon (Alex's checkout) or ~/Desktop/sessions-run (the last
  run's).
- ~/Desktop/runs-run sits inside the git repository at Alex's home directory. Run git only as
  git -C <a clone>. Agents' clones go beside yours, as ~/Desktop/runs-run/agent-<n>, with no
  origin: only you push or touch a PR.
- First commit: this prompt; dev/VISION.md rewritten to this direction in under 80 lines
  (sessions stay as the way in; the run comes back as the main object, with no gates; agents
  are seen into); AGENTS.md pointing at both.
- Branch ui/runs from origin/main. Push after each piece, and more often. One draft PR into main
  after piece 1, kept current. Never merge it, never push main, no tags, no releases, never
  --admin. Publishing is Alex's (docs/RELEASING.md).
- After piece 5 and again before 08:00: build the .vsix (npm run package in editors/vscode),
  copy it to ~/Downloads, and put the one command that installs it in the PR's first lines. Do
  not install it into Alex's own Cursor or VS Code, and do not touch the `graphene` on his PATH.

COMMITS

- As the git identity the clone has (Alex), with no attribution trailers. This is the
  repository's rule, and it overrides your default.
- Alex reads the PR one commit at a time to digest it: about 115 commits on ui/runs, between 105
  and 125. One function, one layer (reader, model, layout, drawing, styles, words, tests) or one
  review finding per commit, each saying what it changes and which check shows it. Cut them as
  the work lands, and keep count as you go so the number comes out right; never rewrite pushed
  history or force-push. No "wip" or "fix typo" commits: fold those into the step they fix
  before pushing. An agent's work lands through you, as small commits by Alex with no trailers.
- ui/runs-next has no count; the same size of commit.

CHECKS

- In editors/vscode: npm run check; node --experimental-strip-types --test "test/*.test.ts";
  npm run build. Do not run npm test: it ends in test/smoke.cjs, which opens a real VS Code
  window on Alex's screen.
- uv run ruff check and uv run pytest -q -n auto before the PR opens and before the last push.
- After any README edit: uv run pytest tests -k readme -q -n auto. The README is pinned by
  tests; move a pinned test in the same commit as the words it pins.
- Before pushing, in editors/vscode/e2e: PYTHON=<venv python> node --test unit.test.mjs. It pins
  a per-version table (e2e/measure/moves.py) that moves with the version.
- CI runs on pull requests. Watch every run (gh pr checks) and fix a red leg at once; do not
  pile commits on a red branch.

WHAT I CHECKED ON ALEX'S MAC, 25 AND 28 NOVEMBER (check again; these change between versions)

- Claude Code 2.1.332. `claude --help` lists --session-id <uuid>, -n/--name, --settings
  <file-or-json>, --json-schema (structured output with -p), --output-format, --permission-mode,
  -w/--worktree [name], --append-system-prompt and -r/--resume.
- Assistant lines carry message.usage with the four token counts above.
- An agent's transcript is <session id>/subagents/agent-<id>.jsonl beside the session file,
  every line with `agentId` and `isSidechain`; its first line is a `user` line whose content is
  the prompt it was sent. Beside it, agent-<id>.meta.json: agentType, isBuiltIn, description,
  toolUseId (the parent's Agent tool call), spawnDepth, requestShape ("background"),
  requestNonInteractive, model, pickedEffortModel, finished. The parent's Agent tool call has
  input.description, input.model, input.prompt and input.subagent_type.
- The other session formats in dev/prompts/sessions.md ("WHAT I CHECKED") still hold.
- The two real sessions named above, for testing and pictures, never for the repository:
  ~/.claude/projects/-Users-alexlopez-Desktop-sessions-run/4a26adbb-6712-4d1f-9289-17fc4becbb73.jsonl
  (the sessions run, 81 MB, with its 16 agents under 4a26adbb-…/subagents/) and
  285e2c37-3780-404b-85b2-4ee926d04b89.jsonl beside it.
- Walks and pictures: editors/vscode/e2e/sessions.mjs (VS Code, six steps; `--short --app cursor
  --width 1360 --height 860` for Cursor at 680 px) and e2e/lib.mjs (findApp, makeProfile,
  installVsix); dev/process/sessions/shoot.sh for pictures without an editor (headless Chrome
  will not go under 500 px wide); media/preview.html?fixture=<name>&theme=<name> in a browser.

REAL SESSIONS, AND ALEX'S PRIVACY

- Alex's Mac has hundreds of real sessions under ~/.claude/projects and ~/.codex/sessions. Read
  them to learn the formats and to test against, your own session included. They hold his
  prompts and his code. Never copy one into the repository, the PR, a picture or an agent's
  prompt. Committed fixtures are written by hand or recorded from your own scratch sessions, with
  paths and names made generic. Pictures of real pages show titles, file names and prompts you
  or your own agents wrote; crop or blur anything else of his.
- Start real sessions freely in scratch repositories (`claude -p`, small asks, Haiku or Sonnet).
  They run on Alex's subscription. No API-key spend and no Nebius.

TRAPS THAT HAVE COST EARLIER RUNS HOURS

- VS Code's --user-data-dir must be short: macOS caps its socket path at 103 characters, and a
  folder under a session's scratchpad is too long. Use /tmp/gr-<name>.
- Opening "Visual Studio Code" without --user-data-dir opens Alex's own editor and restores his
  windows. Neither `code` nor `cursor` is on PATH: use the binaries in the app bundles.
- `claude` in Alex's zsh is a function that edits ~/.claude.json. In scripts, `command claude`.
  Claude Code prints a sign-in notice on stderr; keep it out of pictures.
- In Cursor, a tab that opens over a file being typed in takes the keyboard. Test that yours
  does not.
- lib.mjs's close() deletes ~/.cursor/projects/<folder>. Point the harness only at scratch
  folders. Its windows open on Alex's screen: never click on his desktop.
- Never kill a process you did not start, and never by pattern: a broad `pkill -f` once killed
  Alex's own server. pgrep first, then kill by PID.
- Cursor Dark's focus border is almost invisible and its widget shadow is a white haze, so every
  colour goes through media/tokens.css.
- A new element that reuses a CSS class has broken e2e selectors. Search e2e/ before renaming.
- A note that says a file is dead can be wrong. Run the packaging tests before deleting.
- Anything that follows the README as a stranger runs `uv tool install`. Set UV_TOOL_DIR,
  UV_TOOL_BIN_DIR and UV_CACHE_DIR to a scratch directory first, or it lands on Alex's PATH.
- macOS has no `timeout`, and zsh hides a failed command behind a pipe: set -o pipefail.

HELP, AND SPENDING ALEX'S WEEK

- Ultracode is on: use the Workflow tool for fan-outs. Alex has about 23% of his weekly Fable
  allowance and 18% of the other models' left, and he wants this run to spend it. Spend it on
  work that lands and on proof, never on make-work.
- You run on Fable 5.2 and you are the orchestrator. Your turns and Alex's Fable allowance go to
  what only you can do: the design calls, the plan's schema and prompt, reading every diff that
  lands, cutting it into commits, and the look. The building goes to agents on the other models,
  where Alex's other 18% is: Opus 5.5 builds pieces and parts of pieces in its own clones and
  reads each piece's diff; Sonnet 5.5 does stand-ins, walks, pictures and mechanical edits;
  Haiku runs the scratch sessions inside walks. Fable agents only for the look critic's rounds,
  at most three.
- Every Agent call and every agent() in a workflow names its model: opus, sonnet or haiku, and
  fable only for the critic. Never leave it out: an agent with no model can run on yours.
- Build in parallel where pieces do not touch the same files. The critical path (pieces 1 to 7
  by 05:00) stays in your hands: agents build parts of it; you decide, integrate and commit.
- One reader on each piece's diff before its push. Before 05:00: two stand-ins who get only the
  README and a scratch repository and try New run and an agent's Prompt tab; one "user" who
  runs three real goals through New run and reports what got in the way; one skeptic per group
  of findings, told to disprove the README's promises by running them. Fix what they find, each
  with its test.
- No cap on agents. A guide from earlier weeks: about a million tokens on the Workflow meter,
  mostly Opus, plus a long Fable session, moved Alex's meters about 17 points for Fable and 10
  for the rest. The meter reads two to four times what an Opus agent counts for
  itself.
- An agent returns its report as its last message; agents here are refused when they write
  report files. If one goes quiet for twenty minutes, read its transcript and take its work over.

NOT IN THIS RUN

Publishing anything: tag, release, Marketplace, Open VSX, a post. Merging any PR. Changing or
deleting the engine under src/ or its tests. Scopes, refusals or holds in a run: strict mode
keeps them, and its "refused" marks show only there. Any setting or hook a person must touch
before a graph appears (hooks Graphene passes to a session it starts itself are fine: nothing of
the person's changes). Editing any existing session file. Looking for other work in the
repository.

IF THE LIMIT STOPS YOU, OR THE MODEL CHANGES

The usage limit can stop you at any moment. Push after every piece and more often, and rewrite
the PR description after every piece so that, read on its own, it is the debrief of what has
landed so far. If you are reading this after a model switch (Alex moved you to another model),
read the PR descriptions and `git log` on ui/runs and ui/runs-next first, check the clock against
THE MORNING, and carry on from the first piece that has not landed.

DEBRIEF: THE PR DESCRIPTION, FOR ALEX TO READ IN FIVE MINUTES BEFORE HE MERGES

0. First line: ready to merge or not, and CI's state on the last commit.
1. Try it in a minute: the install command, then what to do.
2. Per piece: landed or not, with a picture from a real run or session.
3. Agents: a picture of an agent's Prompt tab and its terminal, and what opening a real
   `claude` on an agent did.
4. The look: a link to the side-by-side page, and a plan and a finished run at 680 px beside
   canvas.png.
5. What a run and a receipt cannot see, and what was not verified.
6. At most seven decisions you made that Alex may want to flip, each with your default.
7. Before the Marketplace: what Alex does, in order, one line each with its command.
8. Agents that worked on this run: how many, on which models, the meter's total, what the
   reviews found and fixed. And what went to ui/runs-next.
```
