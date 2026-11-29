// A session's commits, out of its own `git commit` calls: what each commit says (its subject), when, and whether
// it replaced the one before it (`--amend`, `--fixup`). A commit made in another folder (a scratch repository the
// agent `cd`s into, `git -C elsewhere`) is not the session's. A command line in, commits out; the disk is read only
// for what a folder's real path is.
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import * as path from "node:path";
import { commands } from "./receipt.ts";

/** One commit a command made. `amend`: it replaces the commit before it (an amend, a fixup squashed later), and is
 *  not a commit of its own. `subject`: "" where neither the command nor its output says it. */
export interface Made { subject: string; amend: boolean }

/** A shell word without its quotes: `"a b"`, `'a b'`, `a\ b`. */
const unquote = (w: string): string =>
  w.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'|\\(.)/gs, (_, d: string | undefined, s: string | undefined, e: string | undefined) => d !== undefined ? d.replace(/\\(["\\$`])/g, "$1") : s ?? e ?? "");

/** A command's words, quotes kept together. */
const words = (text: string): string[] => text.match(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|\\.|[^\s"'\\])+/gs) ?? [];

/** A here-document's body in a whole line, by its delimiter: what `-F -` and `$(cat <<'EOF' …)` hand git. */
function heredoc(whole: string, from = 0): string {
  const m = /<<-?\s*(['"]?)([A-Za-z_][\w.-]*)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*(?:\n|\)|$)/.exec(whole.slice(from));
  return m?.[3] ?? "";
}

/** A message's subject: its first line that says something. */
const subjectOf = (msg: string): string => msg.split("\n").map((l) => l.trim()).find(Boolean) ?? "";

const GIT = /^git\s+((?:(?:-C|-c)\s+(?:"[^"]*"|'[^']*'|[^\s"'])+\s+|--\S+\s+)*)commit(?:\s|$)/;

/** What a `git commit`'s arguments say its message is: the first `-m` (several are paragraphs), a here-document's,
 *  `-F -`'s here-document. `$1` and the like: a function's argument, said by `arg`. */
function message(args: string[], whole: string, arg: (n: number) => string): { msg: string; amend: boolean } {
  let msg = "", amend = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--amend" || a.startsWith("--fixup") || a.startsWith("--squash")) amend = true;
    let v: string | undefined;
    if (/^-[a-zA-Z]*m$/.test(a) && !a.startsWith("--")) v = args[++i];
    else if (/^-[a-zA-Z]*m./.test(a) && !a.startsWith("--")) v = a.slice(a.indexOf("m") + 1);
    else if (a === "--message") v = args[++i];
    else if (a.startsWith("--message=")) v = a.slice(10);
    else if (a === "-F" || a === "--file") { if (args[i + 1] === "-") msg ||= heredoc(whole, whole.indexOf("commit")); i++; continue; }
    if (v === undefined || msg) continue;
    const text = unquote(v), n = /^\$\{?(\d)\}?$/.exec(text)?.[1];
    msg = n ? arg(Number(n)) : /^\$\(cat\s+<</.test(text) ? heredoc(text) : text;
  }
  return { msg, amend };
}

/** The commits a command line makes in the session's folder `cwd`: each `git commit` in it, and each call of a shell
 *  function it defines that commits (`c() { git add …; git commit -m "$1"; }; c "subject" files`). */
export function commitsOf(whole: string, cwd: string): Made[] {
  const out: Made[] = [];
  let dir = cwd;
  // a folder as the disk has it, where it is there: /tmp is /private/tmp, and a session names its folder either way
  const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };
  const under = (d: string, top: string) => { const r = path.relative(real(top), real(d)); return !r.startsWith("..") && !path.isAbsolute(r); };
  // a repository the line makes (`git init`) in a folder below the session's is a scratch one, not the session's
  const made: string[] = [];
  const mine = (d: string) => Boolean(d) && under(d, cwd) && !made.some((x) => under(d, x));
  const vars = new Map<string, string>();
  const expand = (d: string) => d.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (w, k: string) => vars.get(k) ?? w);
  // a folder the line does not say (a variable it did not set, a command's output) is not known, and a commit made
  // there is not counted as the session's: a scratch repository is the likelier place
  const at = (d: string) => { const e = expand(d).replace(/^~(?=\/|$)/, homedir()); return e.includes("$") || e.includes("`") ? "" : path.resolve(dir, e); };
  const fns = new Map<string, { args: string[] }>();
  let inFn = "";
  for (const p of commands(whole)) {
    let t = p.text.trim().replace(/^[({]\s*/, "");
    const def = /^([A-Za-z_][\w-]*)\s*\(\)\s*\{\s*/.exec(t);
    if (def) { inFn = def[1]!; t = t.slice(def[0].length); }
    const closes = /\}\s*$/.test(t) || t === "}";
    const set = /^([A-Za-z_]\w*)=("[^"]*"|'[^']*'|\S+)$/.exec(t);
    if (set && !inFn) vars.set(set[1]!, expand(unquote(set[2]!)));
    const cd = /^cd\s+(\S+)/.exec(t);
    if (cd && !inFn) dir = at(unquote(cd[1]!));
    if (/^git\s+init\b/.test(t) && !inFn && dir && dir !== cwd) made.push(dir);
    const g = GIT.exec(t);
    if (g) {
      const c = /-C\s+("[^"]*"|'[^']*'|\S+)/.exec(g[1]!)?.[1];
      if (mine(c ? at(unquote(c)) : dir)) {
        const args = words(t.slice(g[0].length));
        if (inFn) fns.set(inFn, { args });
        else { const { msg, amend } = message(args, whole, () => ""); out.push({ subject: subjectOf(msg), amend }); }
      }
    } else if (!inFn) {
      const w = words(t), fn = w[0] && fns.get(w[0]);
      if (fn) { const { msg, amend } = message(fn.args, whole, (n) => unquote(w[n] ?? "")); out.push({ subject: subjectOf(msg), amend }); }
    }
    if (inFn && closes) inFn = "";
  }
  return out;
}

/** Whether a command line pushes: a `git … push` among its commands, what is quoted not read as one. */
export const pushes = (whole: string): boolean =>
  commands(whole).some((p) => /^git\b[^|;&]*?\spush\b/.test(p.text.trim().replace(/^[({]\s*/, "").replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "q")));

/** The commits git said it made, in a command's output: `[branch 1a2b3c4] subject` (not under `-q`). */
export const saidMade = (out: string): { sha: string; subject: string }[] =>
  [...out.matchAll(/^\[[^\]\n]*?\s([0-9a-f]{7,40})\]\s+(.+)$/gm)].map((m) => ({ sha: m[1]!, subject: m[2]!.trim() }));
