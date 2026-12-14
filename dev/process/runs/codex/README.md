# A Codex session, in a real VS Code and a real Cursor window

`editors/vscode/e2e/codex.mjs` drew it on 29 November, in VS Code and in Cursor 3.31, each with a throwaway profile (only the extension installed). Codex was not run. The session is hand-written by the script in the shape Codex 0.170 writes one, learned from the reader, its fixtures and the field names of real rollouts (names and counts only), under a `CODEX_HOME` of the script's own in `/tmp/gr-a31-…`: nothing was written under `~/.codex`. Every word in it is the script's own.

The session: a request whose patch changes two files and whose `python3 -m unittest` fails, then passes; a second request that spawns a subagent (`spawn_agent`, its own rollout naming its parent) and then asks the person which spelling to keep (`request_user_input`); a third request, the answer, whose test run fails.

```sh
cd editors/vscode && npm run package && cd e2e
node codex.mjs --prefix /tmp/gr-a31-x --out <scratch folder>                # VS Code, 1360x860, 37 s
node codex.mjs --app cursor --prefix /tmp/gr-a31-c --out <scratch folder>   # Cursor, 39 s
```

| Picture | What it shows |
|---|---|
| codex-cursor-680-prompt.png | Cursor, the page 680 px beside `notes.md`. The subagent `check_readme` is working; its Prompt tab holds the message it was sent, word for word, and Open in terminal shows its own rollout. |
| codex-code-full-terminal.png | VS Code, full width. `check_readme` is done once lines saying its end were appended to both rollouts; its model and effort are in its pane, there is no Talk, and its terminal followed its file to its turn's end. |

What else both windows showed: Home lists the session once, as Codex's; the patch's two files open their diffs; the first request's Checks say unittest passed with the line that shows it, and the third's say failed; the request's model is in its Prompt tab; the question's request said needs you until the answer was appended, then done; Resume in terminal typed `codex resume <id>` into a stand-in `codex` that runs nothing.

What the windows showed wrong, each fixed with a unit test: Home listed the subagent's rollout as a session of its own; no model was shown; a subagent was done when its request ended, not when Codex said it ended, and its terminal showed the whole session; a request that asked the person said done.

Not seen: a session Codex itself wrote, drawn in an editor. What `codex resume` does with the id was not run.
