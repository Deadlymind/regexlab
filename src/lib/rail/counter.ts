import type { Count, CountJob } from "./count.worker";

/**
 * Asks a worker to count steps. A new question ends the old one, however long that would still take.
 * Without workers nothing is counted: the page never does this work itself.
 */
export class Counter {
  private worker: Worker | null = null;
  private busy = false;
  private id = 0;

  count(job: Omit<CountJob, "id">, told: (count: Count) => void): void {
    this.stop();
    this.id += 1;
    const id = this.id;
    try {
      this.worker ??= new Worker(new URL("./count.worker.ts", import.meta.url), { type: "module" });
    } catch {
      return;
    }
    this.busy = true;
    this.worker.onmessage = ({ data }: MessageEvent<Count>) => {
      if (data.id !== id) return;
      if (data.nth === job.texts.length - 1) this.busy = false;
      told(data);
    };
    this.worker.postMessage({ ...job, id } satisfies CountJob);
  }

  /** Ends what is running. A worker with nothing to do is kept for the next question. */
  stop(): void {
    if (this.busy) {
      this.worker?.terminate();
      this.worker = null;
    }
    this.busy = false;
    this.id += 1;
  }

  close(): void {
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
  }
}
