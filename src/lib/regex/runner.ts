import { Helper } from "../helper";
import type { RunRequest, RunResult } from "./engine";
import type { WorkerJob, WorkerReply } from "./regex.worker";

/** What came back from a run: a result, or word that the time limit was hit, or that no worker could do it. */
export type RunOutcome = RunResult | { ok: false; timeout: true; limit: number } | { ok: false; alone: true };

export const DEFAULT_TIMEOUT_MS = 2000;
/** A run that has been going this long is abandoned when newer work arrives, instead of making it wait. */
const IMPATIENCE_MS = 150;

interface Pending {
  request: RunRequest;
  resolve: (outcome: RunOutcome | null) => void;
}

/**
 * Runs matching jobs in a Web Worker, one at a time, newest wins.
 * - A job that runs past the time limit has its worker terminated and resolves with `timeout`. The clock starts
 *   with the search, not while the worker is still being loaded.
 * - A job that is superseded before it finishes resolves with null.
 * Where no worker comes nothing runs: on the page itself, a pattern that backtracks without
 * end could not be stopped, and the page would freeze.
 */
export class RegexRunner {
  private readonly helper: Helper;
  private nextId = 1;
  private current: (Pending & { timer: ReturnType<typeof setTimeout>; started: number }) | null = null;
  private queued: Pending | null = null;

  constructor(
    private readonly timeoutMs: number = DEFAULT_TIMEOUT_MS,
    patience?: number,
  ) {
    this.helper = new Helper(() => new Worker(new URL("./regex.worker.ts", import.meta.url), { type: "module" }), patience);
  }

  run(request: RunRequest): Promise<RunOutcome | null> {
    return new Promise((resolve) => {
      this.queued?.resolve(null);
      this.queued = { request, resolve };
      if (!this.current) this.startNext();
      else if (Date.now() - this.current.started > IMPATIENCE_MS) this.abandonCurrent(null);
    });
  }

  dispose(): void {
    this.helper.end();
    this.settle(null);
    this.queued?.resolve(null);
    this.queued = null;
  }

  private startNext(): void {
    if (!this.queued) return;
    this.helper.call(
      (worker) => {
        const next = this.queued;
        if (!next) return;
        this.queued = null;
        const id = this.nextId++;
        const timer = setTimeout(() => this.abandonCurrent({ ok: false, timeout: true, limit: this.timeoutMs }), this.timeoutMs);
        this.current = { ...next, timer, started: Date.now() };
        worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
          if (data.id !== id) return;
          this.settle(data.result);
          this.startNext();
        };
        worker.postMessage({ id, request: next.request } satisfies WorkerJob);
      },
      () => {
        // Nobody is there for the work that runs or waits.
        this.settle({ ok: false, alone: true });
        this.queued?.resolve({ ok: false, alone: true });
        this.queued = null;
      },
    );
  }

  private settle(outcome: RunOutcome | null): void {
    const job = this.current;
    if (!job) return;
    clearTimeout(job.timer);
    this.current = null;
    job.resolve(outcome);
  }

  /** Kills the worker that is busy with the current job and moves on. */
  private abandonCurrent(outcome: RunOutcome | null): void {
    this.helper.end();
    this.settle(outcome);
    this.startNext();
  }
}
