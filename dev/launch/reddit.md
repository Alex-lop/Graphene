# Reddit post (draft, not posted)

For r/ClaudeAI first (its rules on self-promotion: check them and the flair before posting; some want the post in a
weekly thread). The clip goes in as a video upload or the `.gif`: `runs-clip.mp4`, `runs-clip.gif`
([runs-clip.md](runs-clip.md) has the goal and how it was made). The extension is not on the Marketplace or Open VSX
yet, so the link is the release's `.vsix` and its install lines. Fill in the link and the release before posting.

**Title:** I made a VS Code extension that draws what Claude Code is doing as a graph, and lets you plan a goal as steps before it runs

**Body** (about 230 words, Alex's voice):

I kept finding out what Claude Code had done only at the end, in the diff. So I made Graphene, a VS Code (and Cursor)
extension with no account and nothing to set up. Type a goal and Claude Code plans it as a few steps you can change on
the page; each step then runs as its own Claude Code session in the editor's terminal, in a git worktree when steps can
run at once, and you merge each one from its diff and receipt. Start a session yourself and it draws that too, one card
per request, with the agents it launched and what each was sent.

The clip is a real run: 30 seconds, sped up in the waits, on haiku in a scratch repo (the goal and the command to repeat
it are in the repo).

Three limits that matter most:

1. Nobody outside has used it. I have walked it on scratch repositories with Claude Code 2.1.332 on macOS, and that is
   all that ran. It starts Claude Code only (Codex sessions are drawn from their files), and not on Windows or Linux.
2. A step's worktree starts from your last commit, so changes you have not committed are not in it, and in a folder
   that is not a git repository the steps run one at a time, in place.
3. It does not stop your agent. A step that pushes waits for your click only because the plan's words say it pushes;
   an agent that decides to push on its own is flagged on its receipt, not stopped. The dollar figures are an estimate.

What I want from you: where the plan misread your goal, and what you would not trust its receipt for. Bug reports and
"this was useless" are both welcome.

Repo: <link>
