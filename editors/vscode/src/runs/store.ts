// Where runs are kept: a folder of the extension's own storage (context.storageUri/runs), a file a run, written
// whole through a temporary file and a rename, so a write cut off half way leaves the run as it was. Never the
// person's repository. No VS Code here: the host hands it the folder, so `node --test` reads it.
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import * as path from "node:path";
import { drafted, type Run, type Step, type Store } from "./types.ts";

type Raw = Record<string, unknown>;
const ID = /^[\w-]{1,64}$/;

/** A run as it was kept, its missing fields filled with their defaults; null for a file that is not one. */
export function runOf(v: unknown): Run | null {
  const r = v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null;
  if (!r || r.schema !== 1 || typeof r.id !== "string" || !ID.test(r.id) || typeof r.goal !== "string" || !Array.isArray(r.steps)) return null;
  const steps = r.steps.filter((s): s is Raw => Boolean(s) && typeof s === "object" && typeof (s as Raw).id === "string")
    .map((s) => ({ ...drafted({ id: "", title: "", prompt: "", files: [], waits_for: [], check: null, questions: [], leaves: false }), ...s }) as Step);
  const planner = { session: "", started: "", ended: "", error: "", ...(r.planner && typeof r.planner === "object" ? r.planner as Raw : {}) } as Run["planner"];
  return { folder: "", created: "", stage: "plan", stopAfterPlan: true, check: null, checked: "", checkLine: "", base: "", started: "", ended: "", ...r, planner, steps } as Run;
}

export class FileStore implements Store {
  readonly dir: string;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(dir: string) { this.dir = dir; }

  private file(id: string): string {
    if (!ID.test(id)) throw new Error(`not a run's id: ${id}`);
    return path.join(this.dir, `${id}.json`);
  }

  async list(): Promise<Run[]> {
    const names = await readdir(this.dir).catch(() => [] as string[]);
    const runs = await Promise.all(names.filter((n) => /^[\w-]+\.json$/.test(n)).map((n) => this.load(n.slice(0, -5))));
    return runs.filter((r): r is Run => r !== null).sort((a, b) => b.created.localeCompare(a.created));
  }

  async load(id: string): Promise<Run | null> {
    try { return runOf(JSON.parse(await readFile(this.file(id), "utf8"))); } catch { return null; }
  }

  /** Saves one after another, in the order they were asked for, so the last save is the one kept. */
  save(run: Run): Promise<void> {
    const write = async () => {
      await mkdir(this.dir, { recursive: true });
      const to = this.file(run.id), tmp = `${to}.${randomUUID()}.tmp`;
      await writeFile(tmp, JSON.stringify(run, null, 1));
      await rename(tmp, to);
    };
    const done = this.queue.then(write, write);
    this.queue = done.catch(() => undefined);
    return done;
  }

  async remove(id: string): Promise<void> {
    await rm(this.file(id), { force: true });
  }
}
