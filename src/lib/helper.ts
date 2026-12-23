/** The first word of every worker here: its program is loaded, and it can be asked. */
export const HERE = "here";

/** How long a worker may take to come. Its program is fetched first, over a line that may be slow. */
const ARRIVAL_MS = 30_000;

/**
 * A worker that is only given work once it is there. How long its program takes to load says nothing about
 * the work, so whoever watches a clock starts it in the call back.
 */
export class Helper {
  private worker: Worker | null = null;
  private here = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waiting: { start: (worker: Worker) => void; lost: () => void } | null = null;

  constructor(
    private readonly make: () => Worker,
    private readonly patience: number = ARRIVAL_MS,
  ) {}

  /**
   * Calls `start` with the worker, now or when it is there. One caller waits at a time: a newer one takes
   * the place of the one before. `lost` is called when no worker comes, and when it breaks down at its work.
   * The next call tries it with a new one.
   */
  call(start: (worker: Worker) => void, lost: () => void): void {
    this.waiting = { start, lost };
    if (this.here) this.hand();
    else if (!this.worker) this.send();
  }

  /** The caller that still waits has changed its mind. The worker goes on loading for the next one. */
  forget(): void {
    if (!this.here) this.waiting = null;
  }

  end(): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    this.here = false;
    this.waiting = null;
  }

  private hand(): void {
    if (this.worker) this.waiting?.start(this.worker);
  }

  private send(): void {
    try {
      const worker = this.make();
      this.worker = worker;
      this.timer = setTimeout(() => this.lose(worker), this.patience);
      worker.onerror = () => this.lose(worker);
      worker.onmessage = ({ data }) => {
        if (data !== HERE || this.worker !== worker) return;
        clearTimeout(this.timer);
        this.here = true;
        this.hand();
      };
    } catch {
      this.lose(null);
    }
  }

  private lose(worker: Worker | null): void {
    if (this.worker !== worker) return;
    const caller = this.waiting;
    this.end();
    caller?.lost();
  }
}
