// Where the agents keep their sessions, and which of them are a folder's. Claude Code:
// ~/.claude/projects/<the folder's path, each character that is no letter or digit a dash>/<session id>.jsonl.
// Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl. A session is a folder's by the `cwd` its own
// lines say, never by a directory's name: the name loses what the dashes stood for, and Codex's has no folder
// in it at all. Node's file system only: no VS Code here, so `node --test` reads it.
import { open, readdir, readFile, realpath, stat } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { claudeLine } from "./claude.ts";
import { codexLine } from "./codex.ts";
import { cursorLine, cursorReader } from "./cursor.ts";
import type { Agent, Ev } from "./events.ts";

/** A session's file, and whose it is. */
export interface Found { agent: Agent; file: string; id: string; cwd: string; mtime: number; size: number }

/** One agent's sessions, behind the one interface the rest is written to: how its lines read, where its files are. */
export interface Reader {
  agent: Agent;
  name: string;
  line(line: string): Ev[];
  find(folder: string, home?: string): Promise<Found[]>;
}

export const claudeHome = (env: NodeJS.ProcessEnv = process.env): string => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
export const codexHome = (env: NodeJS.ProcessEnv = process.env): string => env.CODEX_HOME || path.join(os.homedir(), ".codex");
export const cursorHome = (): string => path.join(os.homedir(), ".cursor");

/** Claude Code's name for a folder's sessions: its path with every character that is no letter or digit a dash. */
export const encoded = (folder: string): string => folder.replace(/[^A-Za-z0-9]/g, "-");

/** Whether a session that started in `cwd` is this folder's: started in it, or in a folder inside it. */
export function inside(cwd: string, folder: string): boolean {
  if (!cwd || !folder) return false;
  const r = path.relative(folder, cwd);
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
}

/** The first bytes of a file, as text; "" for a file that cannot be read. */
export async function head(file: string, bytes = 1 << 16): Promise<string> {
  try {
    const fh = await open(file, "r");
    try {
      const buf = Buffer.alloc(bytes), { bytesRead } = await fh.read(buf, 0, bytes, 0);
      return buf.subarray(0, bytesRead).toString("utf8");
    } finally { await fh.close(); }
  } catch { return ""; }
}

/** The first `cwd` a file's lines say: where its session started. */
export function cwdOf(text: string): string {
  const m = /"cwd":\s*("(?:[^"\\]|\\.)*")/.exec(text);
  try { return m ? String(JSON.parse(m[1]!)) : ""; } catch { return ""; }
}

/** A folder as the agents name it: its real path, which is what a process's working directory is. */
async function real(folder: string): Promise<string> {
  try { return await realpath(folder); } catch { return folder; }
}

/** A session file -> where it started: read once, it never changes. A file that does not say yet (no line of
 *  the session's own so far) is asked again only once it has grown. */
const started = new Map<string, { cwd: string; size: number }>();

async function cwdIn(file: string, size: number): Promise<string> {
  const was = started.get(file);
  if (was && (was.cwd || was.size === size)) return was.cwd;
  const cwd = cwdOf(await head(file)) || cwdOf(await head(file, 1 << 20)); // past a long first line
  started.set(file, { cwd, size });
  return cwd;
}

async function found(agent: Agent, file: string, id: string, folders: readonly string[]): Promise<Found | null> {
  try {
    const s = await stat(file);
    if (!s.isFile() || !s.size) return null;
    const cwd = await cwdIn(file, s.size);
    return folders.some((f) => inside(cwd, f)) ? { agent, file, id, cwd, mtime: s.mtimeMs, size: s.size } : null;
  } catch { return null; }
}

/** Claude Code's sessions that started in the folder or inside it. Only the directories whose name begins as the
 *  folder's does are opened (hundreds of projects are not read for one), then each file's own `cwd` decides.
 *  ponytail: Claude Code shortens a very long path's name with a hash, so a folder whose path is past some 200
 *  characters is not found by its name; read every directory's first file then. */
export async function findClaude(folder: string, home = claudeHome()): Promise<Found[]> {
  const root = path.join(home, "projects"), here = [...new Set([await real(folder), folder])]; // as the agent's process names it, and as the editor does
  const names = here.map(encoded);
  let dirs: string[];
  try { dirs = (await readdir(root)).filter((d) => names.some((n) => d === n || d.startsWith(`${n}-`))); } catch { return []; }
  const out: (Found | null)[] = [];
  for (const d of dirs) {
    let files: string[];
    // a session's own file: an older Claude Code kept its subagents' transcripts beside it, as agent-<id>.jsonl
    try { files = (await readdir(path.join(root, d))).filter((f) => f.endsWith(".jsonl") && !f.startsWith("agent-")); } catch { continue; }
    out.push(...await Promise.all(files.map((f) => found("claude", path.join(root, d, f), f.slice(0, -6), here))));
  }
  return out.filter((f): f is Found => f !== null);
}

/** A Codex subagent's rollout: the thread that spawned it and its path (/root/<task>), from its session_meta, its
 *  first line (in its `source`, near the line's start); null for a session's own. Its parent's page draws it (follow.ts);
 *  it is no session to list. Read once a file: its first line never changes. */
export interface Spawned { parent: string; path: string }
const spawned = new Map<string, Spawned | null>();
export async function spawnedBy(file: string): Promise<Spawned | null> {
  if (spawned.has(file)) return spawned.get(file)!;
  const first = (await head(file)).split("\n")[0] ?? "";
  const parent = /"parent_thread_id":\s*"([^"]+)"/.exec(first)?.[1] ?? "", at = /"agent_path":\s*"([^"]+)"/.exec(first)?.[1] ?? "";
  const is = parent ? { parent, path: at } : null;
  if (first) spawned.set(file, is);
  return is;
}

/** Codex's sessions that started in the folder or inside it, among the rollouts of the last `days` days (a
 *  session lives in the day it began). A subagent's rollout is not one (`spawnedBy`). */
export async function findCodex(folder: string, home = codexHome(), days = 30, now = Date.now()): Promise<Found[]> {
  const root = path.join(home, "sessions"), here = [...new Set([await real(folder), folder])], out: (Found | null)[] = [];
  for (let d = 0; d < days; d++) {
    const day = new Date(now - d * 86_400_000);
    const dir = path.join(root, String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0"));
    let files: string[];
    try { files = (await readdir(dir)).filter((f) => f.startsWith("rollout-") && f.endsWith(".jsonl")); } catch { continue; }
    // rollout-2026-11-24T17-00-21-<id>.jsonl: the id is what `codex resume` takes
    out.push(...await Promise.all(files.map(async (f) => await spawnedBy(path.join(dir, f)) ? null
      : found("codex", path.join(dir, f), /^rollout-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-(.+)\.jsonl$/.exec(f)?.[1] ?? f.slice(8, -6), here))));
  }
  return out.filter((f): f is Found => f !== null);
}

/** Cursor's name for a folder's directory under ~/.cursor/projects: its path with each run of characters that are no
 *  letter or digit one dash, and no dash first or last (/Users/a/my - app -> Users-a-my-app). Cursor folds runs: on
 *  this Mac a folder whose two spellings differ is there only folded. */
export const cursorNames = (folder: string): string[] => [folder.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "")];

/** Cursor's own agent's sessions of the folder: <home>/projects/<the folder's name>/agent-transcripts/<id>/<id>.jsonl.
 *  Its lines say no folder, so the directory's name is all there is: the folder opened, not one inside it (a
 *  subfolder opened in Cursor is a directory of its own). A subagent's file, under <id>/subagents/, is not one. */
export async function findCursor(folder: string, home = cursorHome()): Promise<Found[]> {
  const here = [...new Set([await real(folder), folder])], out: Found[] = [];
  // its folder is the spelling the directory is named by: Cursor names it, and writes its paths, as the folder was
  // opened (/tmp/app, not /private/tmp/app), and a path in the other spelling would read as outside the folder
  for (const [name, cwd] of new Map(here.flatMap((h) => cursorNames(h).map((n) => [n, h] as const)).reverse())) {
    const root = path.join(home, "projects", name, "agent-transcripts");
    let ids: string[];
    try { ids = await readdir(root); } catch { continue; }
    for (const id of ids) {
      const file = path.join(root, id, `${id}.jsonl`);
      try {
        const s = await stat(file);
        if (s.isFile() && s.size) out.push({ agent: "cursor", file, id, cwd, mtime: s.mtimeMs, size: s.size });
      } catch { /* a directory with no transcript of its own yet */ }
    }
  }
  return out;
}

export const CLAUDE: Reader = { agent: "claude", name: "Claude Code", line: claudeLine, find: findClaude };
export const CODEX: Reader = { agent: "codex", name: "Codex", line: codexLine, find: findCodex };
export const CURSOR: Reader = { agent: "cursor", name: "Cursor", line: cursorLine, find: findCursor };
export const READERS: readonly Reader[] = [CLAUDE, CODEX, CURSOR];
/** A file's reader: Cursor's keeps what a line leaves open for the next one, so each file is read by its own. */
export const readerOf = (agent: Agent): Reader => agent === "cursor" ? { ...CURSOR, line: cursorReader() } : READERS.find((r) => r.agent === agent) ?? CLAUDE;

/** Every session of the folder, every agent's, the last written first. */
export async function findAll(folder: string, homes: { claude?: string; codex?: string; cursor?: string } = {}): Promise<Found[]> {
  const all = await Promise.all([findClaude(folder, homes.claude), findCodex(folder, homes.codex), findCursor(folder, homes.cursor)]);
  return all.flat().sort((a, b) => b.mtime - a.mtime);
}

/** A folder's sessions looked for again and again, cheaply. Everything is listed once every `FULL_MS`; between,
 *  only the newest few files are asked their size, and the directories sessions appear in are asked whether
 *  anything was added, which is the one thing that brings the whole listing forward. A folder with thousands of
 *  sessions under it (a home directory) costs a few dozen stats a look, not thousands. */
export const FULL_MS = 30_000, NEWEST = 30;
export class Scan {
  found: Found[] = [];
  private fullAt = 0;
  private dirs = new Map<string, number>(); // where a new session shows: each directory's mtime at the last full listing
  private readonly folder: string;
  private readonly homes: { claude: string; codex: string; cursor: string };

  constructor(folder: string, homes: { claude?: string; codex?: string; cursor?: string } = {}) {
    this.folder = folder;
    this.homes = { claude: homes.claude ?? claudeHome(), codex: homes.codex ?? codexHome(), cursor: homes.cursor ?? cursorHome() };
  }

  /** The folder's sessions now, the last written first. */
  async look(now = Date.now()): Promise<Found[]> {
    if (!this.names.length) {
      const here = [...new Set([await real(this.folder), this.folder])];
      this.names = [...new Set(here.map(encoded))];
      this.cursor = [...new Set(here.flatMap(cursorNames))].map((n) => path.join(this.homes.cursor, "projects", n, "agent-transcripts"));
    }
    if (now - this.fullAt >= FULL_MS || await this.added(now)) {
      this.fullAt = now;
      this.found = await findAll(this.folder, this.homes);
      this.dirs = new Map();
      for (const d of this.watched(now)) this.dirs.set(d, await mtime(d));
      return this.found;
    }
    const newest = await Promise.all(this.found.slice(0, NEWEST).map(async (f) => {
      try { const s = await stat(f.file); return { ...f, mtime: s.mtimeMs, size: s.size }; } catch { return null; }
    }));
    this.found = [...newest.filter((f): f is Found => f !== null), ...this.found.slice(NEWEST)].sort((a, b) => b.mtime - a.mtime);
    return this.found;
  }

  /** The directories a new session of this folder is written into: Claude Code's projects and the ones of them
   *  that hold a session of the folder's; Codex's sessions and today's. */
  private watched(now: number): string[] {
    const day = new Date(now), codex = path.join(this.homes.codex, "sessions"), projects = path.join(this.homes.claude, "projects");
    const today = path.join(codex, String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0"));
    // the folder's own directory too, though it may hold no session of the folder's yet (its old ones cleaned away)
    // Cursor's: the folder's agent-transcripts, where a new session is a new directory
    return [...new Set([projects, ...this.names.map((n) => path.join(projects, n)), codex, today, ...this.cursor, ...this.found.map((f) => path.dirname(f.file))])];
  }
  private cursor: string[] = []; // the folder's agent-transcripts directories, by Cursor's names for it
  private names: string[] = []; // the folder as Claude Code names its directory: by its real path, and as the editor has it

  private async added(now: number): Promise<boolean> {
    for (const d of this.watched(now)) if ((await mtime(d)) !== (this.dirs.get(d) ?? 0)) return true;
    return false;
  }
}

/** When a directory last had an entry added or removed; 0 for one that is not there. */
async function mtime(dir: string): Promise<number> {
  try { return (await stat(dir)).mtimeMs; } catch { return 0; }
}

/** A session at a glance, for a list: its first request from the file's start and what it is doing from its end,
 *  a few hundred kilobytes of however many, and nothing kept of the rest. Where the middle was left out, an
 *  line no file holds stands for it (`GAP`): what the start left open may have been answered there, and proves
 *  nothing. */
export const GAP = "\u0000 left out";
export const GLANCE = { head: 1 << 16, tail: 1 << 18 };
export async function glance(f: Found): Promise<string[]> {
  try {
    if (f.size <= GLANCE.head + GLANCE.tail) return (await readFile(f.file, "utf8")).split("\n");
    const fh = await open(f.file, "r");
    try {
      const a = Buffer.alloc(GLANCE.head), b = Buffer.alloc(GLANCE.tail);
      await fh.read(a, 0, a.length, 0);
      await fh.read(b, 0, b.length, f.size - b.length);
      // the line a part ends in, and the one the other begins in, are cut: neither is read
      return [...a.toString("utf8").split("\n").slice(0, -1).filter(Boolean), GAP, ...b.toString("utf8").split("\n").slice(1)];
    } finally { await fh.close(); }
  } catch { return []; }
}

/** A running Claude Code's own record of itself, ~/.claude/sessions/<pid>.json: the session it has open and
 *  what it is doing: busy, idle, or waiting (on a prompt), and since when, in ms. Undocumented, and there only while the
 *  process runs (2.1.331 writes it; `statusUpdatedAt` seen in 2.1.358, 0 without it). */
export interface Proc { pid: number; session: string; cwd: string; status: string; updated: number }

/** The records of the Claude Code processes that are running now, by the session each has open. A record whose
 *  process is gone is not one. */
export async function procs(home = claudeHome(), alive: (pid: number) => boolean = isAlive): Promise<Map<string, Proc>> {
  const out = new Map<string, Proc>(), dir = path.join(home, "sessions");
  let files: string[];
  try { files = (await readdir(dir)).filter((f) => /^\d+\.json$/.test(f)); } catch { return out; }
  for (const f of files) {
    try {
      const r = JSON.parse(await readFile(path.join(dir, f), "utf8")) as Record<string, unknown>;
      const pid = typeof r.pid === "number" ? r.pid : Number(f.slice(0, -5));
      if (typeof r.sessionId === "string" && alive(pid)) out.set(r.sessionId, { pid, session: r.sessionId, cwd: String(r.cwd ?? ""), status: String(r.status ?? ""), updated: Number(r.statusUpdatedAt) || 0 });
    } catch { /* half written, or not a record: the next read has it */ }
  }
  return out;
}

export function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
}
