import { Helper } from "../helper";
import type { Answer, Count, CountJob, Question } from "./count.worker";

/** Why there is no answer: it takes too long on this device, or no worker could work it out. */
export type Unanswered = "late" | "alone";

/**
 * Asks a worker to count steps, or for examples and load tests. A new question ends the old one, however
 * long that would still take. Without workers there are no answers: the page never does this work itself.
 */
export class Counter {
  private readonly helper: Helper;
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private id = 0;

  constructor(arrival?: number) {
    this.helper = new Helper(() => new Worker(new URL("./count.worker.ts", import.meta.url), { type: "module" }), arrival);
  }

  count(job: Omit<CountJob, "id">, told: (count: Count) => void): void {
    this.stop();
    const { id } = this;
    this.helper.call(
      (worker) => {
        this.busy = true;
        worker.onmessage = ({ data }: MessageEvent<Count>) => {
          if (data.id !== id || this.id !== id) return;
          if (data.nth === job.texts.length - 1) this.busy = false;
          told(data);
        };
        worker.postMessage({ ...job, id } satisfies CountJob);
      },
      () => this.stop(),
    );
  }

  /** One answer to one question. "late" when it takes longer than `patience`; no answer at all when another question came. */
  ask<Q extends Question>(question: Q, told: (answer: Answer<Q> | Unanswered) => void, patience = 6000): void {
    this.stop();
    const { id } = this;
    const give = (answer: Answer<Q> | Unanswered) => {
      if (this.id !== id) return;
      this.stop();
      told(answer);
    };
    this.helper.call(
      (worker) => {
        this.busy = true;
        this.timer = setTimeout(() => give("late"), patience);
        worker.onmessage = ({ data }: MessageEvent<{ id: number; answer: Answer<Q> }>) => {
          if (data.id !== id) return;
          this.busy = false;
          give(data.answer);
        };
        worker.postMessage({ ...question, id });
      },
      () => give("alone"),
    );
  }

  /** Ends what is running. A worker with nothing to do is kept for the next question, and one that still loads as well. */
  stop(): void {
    clearTimeout(this.timer);
    if (this.busy) this.helper.end();
    else this.helper.forget();
    this.busy = false;
    this.id += 1;
  }

  close(): void {
    this.stop();
    this.helper.end();
  }
}
