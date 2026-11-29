# A session of Cursor's own agent, in a real Cursor window

`editors/vscode/e2e/cursor.mjs` drew it on 29 November, in Cursor 3.31 with a throwaway profile (only the extension installed, signed in to nothing). Cursor's agent was not run. The session is hand-written by the script in the shape Cursor writes one, under `~/.cursor/projects/tmp-gr-a25-c3/agent-transcripts/<id>/`: two requests, a fix with its test, then one subagent launched in the foreground and one in the background, each in its own file under `<id>/subagents/`. Every word in it is the script's own. `close()` removed that folder afterwards, and the script checks that it did.

```sh
cd editors/vscode && npm run package && cd e2e
node cursor.mjs --prefix /tmp/gr-a25-c --out <scratch folder>   # 1360x860, 37 s
```

| Picture | What it shows |
|---|---|
| cursor-680-prompt.png | The page, 680 px beside `notes.md`, opened by itself. Review the counter is done; its Prompt tab holds the six lines it was sent, word for word. Its terminal shows its own file to its turn's end. |
| cursor-full-terminal.png | Full width. Write edge-case tests, launched in the background, is still working. Its Prompt tab is word for word, there is no Talk, and Open in terminal follows its own file. The last line of the terminal was appended while the page was open. |

What else the script checked: Home lists the session as Cursor's. When `turn_ended` was appended to the background subagent's file, its card went from working to done, and its terminal printed "— its turn ended —".

Two things the window showed that the unit tests had missed, fixed with their tests: Home listed a session whose page had just opened as "a session with no request yet", and a folder opened as `/tmp/…` read its own writes as "wrote outside the folder".

Not seen: Home still says idle while a background subagent works (Home does not read subagent files), and a real session written by Cursor's own agent was not drawn in this window.
