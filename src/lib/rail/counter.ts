import type { Answer, Count, CountJob, Question } from "./count.worker";

/**
 * Asks a worker to count steps, or for examples and load tests. A new question ends the old one, however
 * long that would still take. Without workers there are no answers: the page never does this work itself.
 */
export class Counter {
  private worker: Worker | null = null;
  private busy = false;
  private id = 0;

  /** Makes room for a new question. Null without workers. */
  private begin(): Worker | null {
    this.stop();
    try {
      this.worker ??= new Worker(new URL("./count.worker.ts", import.meta.url), { type: "module" });
    } catch {
      return null;
    }
    this.busy = true;
    return this.worker;
  }

  count(job: Omit<CountJob, "id">, told: (count: Count) => void): void {
    const worker = this.begin();
    if (!worker) return;
    const { id } = this;
    worker.onmessage = ({ data }: MessageEvent<Count>) => {
      if (data.id !== id) return;
      if (data.nth === job.texts.length - 1) this.busy = false;
      told(data);
    };
    worker.postMessage({ ...job, id } satisfies CountJob);
  }

  /** One answer to one question. "late" when it takes longer than `patience`; no answer at all when another question came. */
  ask<Q extends Question>(question: Q, told: (answer: Answer<Q> | "late") => void, patience = 6000): void {
    const worker = this.begin();
    if (!worker) return told("late");
    const { id } = this;
    const timer = setTimeout(() => {
      if (this.id !== id) return;
      this.stop();
      told("late");
    }, patience);
    worker.onmessage = ({ data }: MessageEvent<{ id: number; answer: Answer<Q> }>) => {
      if (data.id !== id) return;
      clearTimeout(timer);
      this.busy = false;
      told(data.answer);
    };
    worker.postMessage({ ...question, id });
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
    this.id += 1;
  }
}
