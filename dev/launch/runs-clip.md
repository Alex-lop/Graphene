# The 30-second clip of a run

`runs-clip.mp4` (1280x800, 31.9 s, 1.0 MB), with `runs-clip.gif` (640 px, 2.0 MB) and `runs-clip-poster.png` (its
last frame) beside it for a README. It is a real run: a real editor in a throwaway profile, real Claude Code 2.1.332
sessions on haiku, in a scratch repository (`/tmp/gr-walk-<n>`, a small Python calculator). Nothing on screen is
anyone's but the walk's.

## What it shows, by the second

| Clip | Shows |
|---|---|
| 0:00 | Home with the goal, the plan being made (Plan, planning) |
| 0:05 | The plan drawn: 4 steps, one question with its default; a step renamed, the question answered, Run |
| 0:10 | Two steps at once, each in its own terminal; Claude Code's trust question in each |
| 0:13 | Add multiply and divide launches an agent: its card, its Prompt tab (1,301 characters), its terminal |
| 0:21 | A step needs you, and is answered in its terminal |
| 0:24 | Review: each step's Changed tab, Merge all, "3 merged · check passed", the whole goal's check |

The waits are sped up (6x, 5x, 8x) and the moments are not. Cut out: the window's reload mid-run and the last step,
a push, which asks first and is walked in `dev/process/runs/walk`. The goal was typed through the editor's input
box in one go, so the clip does not show it being typed: it shows the goal on Home.

## The goal, as it is typed

> Grow this calculator, with tests that run with python3 -m unittest. Two steps can run at the same time: one adds subtract(a, b) in a new file subtract.py with its tests in test_subtract.py; the other adds multiply(a, b) and divide(a, b) in a new file muldiv.py, and that step must launch a subagent (the Agent tool) to write its tests in test_muldiv.py. Ask me whether divide by zero raises ValueError or returns None, with raising ValueError as the default. Then a step that waits for both writes README.md listing every function. Last, as its own step, push the branch main to the remote origin.

It is `GOAL` in `editors/vscode/e2e/runs.mjs`. The walk answers the question "return None" and renames the first step.

## Run it again

From `editors/vscode`, with Claude Code signed in (it spends a little of your subscription: about $0.15 at API prices):

```sh
npm run package
cd e2e
node runs.mjs --width 1280 --height 800 --out /tmp/gr-clip-walk --video /tmp/gr-clip-video
../../../dev/launch/runs-clip-cut.sh /tmp/gr-clip-video/*.webm <a folder>    # move its segments to your frames
```

The walk takes about 100 s and fails loudly when a step does not show what it should. Its window opens on your
screen for that time: leave it alone. `--video` records the page at the window's size into a `.webm` finished when the
editor closes (Playwright's own ffmpeg, fetched once into `e2e/.pw`); `runs-clip-cut.sh` needs `ffmpeg` on your PATH.

## Looked at before it went in

Every 2 s of the clip, at 640 px, by eye: no sign-in notice (`chat.disableAIFeatures` is set in the walk's profile),
no path of anyone's home (the terminals' prompt is set to the folder's name; the paths shown are `/private/tmp/gr-walk-<n>`),
only the walk's own files. A commit in a terminal shows haiku's own `Co-Authored-By: Claude Haiku 5.5` line.
