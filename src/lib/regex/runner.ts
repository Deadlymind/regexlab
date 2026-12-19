import { runRegex, type RunRequest, type RunResult } from "./engine";
import type { WorkerJob, WorkerReply } from "./regex.worker";

/** What came back from a run: a result, or word that the time limit was hit. */
export type RunOutcome = RunResult | { ok: false; timeout: true; limit: number };

export const DEFAULT_TIMEOUT_MS = 2000;
/** A run that has been going this long is abandoned when newer work arrives, instead of making it wait. */
const IMPATIENCE_MS = 150;

interface Pending {
  request: RunRequest;
  resolve: (outcome: RunOutcome | null) => void;
}

/**
 * Runs matching jobs in a Web Worker, one at a time, newest wins.
 * - A job that runs past the time limit has its worker terminated and resolves with `timeout`.
 * - A job that is superseded before it finishes resolves with null.
 * Falls back to the main thread (without a time limit) where workers are unavailable.
 */
export class RegexRunner {
  private worker: Worker | null = null;
  private workerFailed = false;
  private nextId = 1;
  private current: (Pending & { id: number; timer: ReturnType<typeof setTimeout>; started: number }) | null = null;
  private queued: Pending | null = null;

  constructor(private readonly timeoutMs: number = DEFAULT_TIMEOUT_MS) {}

  /** True when jobs run on the main thread because a worker could not be started. */
  get unprotected(): boolean {
    return this.workerFailed;
  }

  run(request: RunRequest): Promise<RunOutcome | null> {
    return new Promise((resolve) => {
      if (this.queued) this.queued.resolve(null);
      this.queued = { request, resolve };
      if (!this.current) this.startNext();
      else if (Date.now() - this.current.started > IMPATIENCE_MS) this.abandonCurrent(null);
    });
  }

  dispose(): void {
    if (this.current) {
      clearTimeout(this.current.timer);
      this.current.resolve(null);
      this.current = null;
    }
    if (this.queued) {
      this.queued.resolve(null);
      this.queued = null;
    }
    this.worker?.terminate();
    this.worker = null;
  }

  private ensureWorker(): Worker | null {
    if (this.worker) return this.worker;
    if (this.workerFailed || typeof Worker === "undefined") {
      this.workerFailed = true;
      return null;
    }
    try {
      const worker = new Worker(new URL("./regex.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<WorkerReply>) => this.onReply(event.data);
      worker.onerror = () => {
        // The worker script itself failed to load or crashed: stop using workers.
        this.workerFailed = true;
        this.worker?.terminate();
        this.worker = null;
        const job = this.current;
        if (job) {
          clearTimeout(job.timer);
          this.current = null;
          job.resolve(runRegex(job.request));
          this.startNext();
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  private startNext(): void {
    const next = this.queued;
    if (!next) return;
    this.queued = null;
    const worker = this.ensureWorker();
    if (!worker) {
      next.resolve(runRegex(next.request));
      return;
    }
    const id = this.nextId++;
    const timer = setTimeout(() => this.abandonCurrent({ ok: false, timeout: true, limit: this.timeoutMs }), this.timeoutMs);
    this.current = { ...next, id, timer, started: Date.now() };
    const job: WorkerJob = { id, request: next.request };
    worker.postMessage(job);
  }

  private onReply(reply: WorkerReply): void {
    const job = this.current;
    if (!job || job.id !== reply.id) return;
    clearTimeout(job.timer);
    this.current = null;
    job.resolve(reply.result);
    this.startNext();
  }

  /** Kills the worker that is busy with the current job and moves on. */
  private abandonCurrent(outcome: RunOutcome | null): void {
    const job = this.current;
    if (!job) return;
    clearTimeout(job.timer);
    this.current = null;
    this.worker?.terminate();
    this.worker = null;
    job.resolve(outcome);
    this.startNext();
  }
}
