import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HERE } from "../helper";
import { Counter } from "../rail/counter";
import { runRegex } from "../regex/engine";
import type { WorkerJob } from "../regex/regex.worker";
import { RegexRunner, type RunOutcome } from "../regex/runner";

/** A worker that comes, answers and breaks down when the test says so. */
class Fake {
  static all: Fake[] = [];
  static forbidden = false;
  jobs: { id: number; ask?: string; request?: WorkerJob["request"] }[] = [];
  ended = false;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    if (Fake.forbidden) throw new Error("no workers here");
    Fake.all.push(this);
  }
  postMessage(job: Fake["jobs"][number]) {
    this.jobs.push(job);
  }
  terminate() {
    this.ended = true;
  }
  say(data: unknown) {
    if (!this.ended) this.onmessage?.({ data });
  }
  /** Does the work that was asked for last. */
  work() {
    const { id, request } = this.jobs[this.jobs.length - 1];
    if (request) this.say({ id, result: runRegex(request) });
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const request = (pattern: string) => ({ pattern, flags: "g", text: "a1b22", mode: "match" as const, replacement: "", template: "", tests: [] });
/** Keeps what a promise brings, so that a test can also see that it has brought nothing yet. */
function watch(promise: Promise<RunOutcome | null>): (RunOutcome | null)[] {
  const came: (RunOutcome | null)[] = [];
  void promise.then((outcome) => came.push(outcome));
  return came;
}
const total = (outcome: RunOutcome | null) => (outcome?.ok ? outcome.total : outcome);

const real = globalThis.Worker;
beforeEach(() => {
  Fake.all = [];
  Fake.forbidden = false;
  globalThis.Worker = Fake as unknown as typeof Worker;
});
afterEach(() => {
  globalThis.Worker = real;
});

describe("RegexRunner", () => {
  it("does not count the time that the worker needs to load", async () => {
    const runner = new RegexRunner(40);
    const came = watch(runner.run(request("\\d")));
    await pause(120);
    // Three times the limit has passed, and nobody says that the pattern is slow.
    expect([came, Fake.all[0].jobs, Fake.all.length]).toEqual([[], [], 1]);
    Fake.all[0].say(HERE);
    expect(Fake.all[0].jobs).toHaveLength(1);
    Fake.all[0].work();
    await pause(0);
    expect(came.map(total)).toEqual([3]);
    runner.dispose();
  });

  it("stops a search that takes too long, and starts the next one with a new worker", async () => {
    const runner = new RegexRunner(30);
    const slow = watch(runner.run(request("slow")));
    Fake.all[0].say(HERE);
    await pause(60);
    expect(slow).toEqual([{ ok: false, timeout: true, limit: 30 }]);
    expect(Fake.all[0].ended).toBe(true);
    const next = watch(runner.run(request("\\d+")));
    expect(Fake.all).toHaveLength(2);
    Fake.all[1].say(HERE);
    Fake.all[1].work();
    await pause(0);
    expect(next.map(total)).toEqual([2]);
    runner.dispose();
  });

  it("lets a worker go on loading while somebody types", async () => {
    const runner = new RegexRunner();
    const typed = ["a", "a1", "a1b"].map((pattern) => watch(runner.run(request(pattern))));
    await pause(170);
    typed.push(watch(runner.run(request("a1b2"))));
    await pause(0);
    // The earlier ones are superseded, and only the last one is worked on.
    expect(typed).toEqual([[null], [null], [null], []]);
    expect([Fake.all.length, Fake.all[0].ended]).toEqual([1, false]);
    Fake.all[0].say(HERE);
    expect(Fake.all[0].jobs.map((job) => job.request?.pattern)).toEqual(["a1b2"]);
    Fake.all[0].work();
    await pause(0);
    expect(typed[3].map(total)).toEqual([1]);
    runner.dispose();
  });

  it("gives up a search that is under way when newer work comes", async () => {
    const runner = new RegexRunner();
    const first = watch(runner.run(request("first")));
    Fake.all[0].say(HERE);
    await pause(170);
    const second = watch(runner.run(request("2")));
    await pause(0);
    expect([first, Fake.all[0].ended, Fake.all.length]).toEqual([[null], true, 2]);
    Fake.all[1].say(HERE);
    Fake.all[1].work();
    await pause(0);
    expect(second.map(total)).toEqual([2]);
    runner.dispose();
  });

  it("says that nobody could search when no worker comes, and tries again the next time", async () => {
    const alone = { ok: false, alone: true };
    const runner = new RegexRunner(1000, 30);
    Fake.forbidden = true;
    const forbidden = watch(runner.run(request("1")));
    await pause(0);
    expect(forbidden).toEqual([alone]);
    Fake.forbidden = false;
    const broken = watch(runner.run(request("2")));
    Fake.all[0].onerror?.();
    await pause(0);
    expect(broken).toEqual([alone]);
    // Neither an error nor a word: the line is dead.
    const silent = watch(runner.run(request("3")));
    await pause(60);
    expect(silent).toEqual([alone]);
    const good = watch(runner.run(request("4")));
    expect(Fake.all).toHaveLength(3);
    Fake.all[2].say(HERE);
    Fake.all[2].work();
    await pause(0);
    expect(good.map(total)).toEqual([0]);
    runner.dispose();
  });

  it("answers everybody when it is closed", async () => {
    const runner = new RegexRunner();
    const running = watch(runner.run(request("1")));
    Fake.all[0].say(HERE);
    const waiting = watch(runner.run(request("2")));
    runner.dispose();
    await pause(0);
    expect([running, waiting, Fake.all[0].ended]).toEqual([[null], [null], true]);
  });
});

describe("Counter", () => {
  const strain = { ask: "strain", pattern: "a+", flags: "" } as const;

  it("is patient while the worker loads, and counts from when it is there", async () => {
    const counter = new Counter();
    const told: unknown[] = [];
    counter.ask(strain, (answer) => told.push(answer), 40);
    await pause(100);
    expect(told).toEqual([]);
    Fake.all[0].say(HERE);
    Fake.all[0].say({ id: Fake.all[0].jobs[0].id, answer: "none" });
    expect(told).toEqual(["none"]);
    // The worker has nothing to do now and is kept for the next question.
    counter.ask(strain, (answer) => told.push(answer), 40);
    expect([Fake.all.length, Fake.all[0].jobs.length]).toEqual([1, 2]);
    await pause(80);
    expect(told).toEqual(["none", "late"]);
    expect(Fake.all[0].ended).toBe(true);
    counter.close();
  });

  it("tells apart what takes too long and what could not be asked at all", async () => {
    const counter = new Counter(30);
    const told: unknown[] = [];
    Fake.forbidden = true;
    counter.ask(strain, (answer) => told.push(answer));
    Fake.forbidden = false;
    counter.ask(strain, (answer) => told.push(answer));
    await pause(60);
    expect(told).toEqual(["alone", "alone"]);
    // One that breaks down at its work has no answer either.
    counter.ask(strain, (answer) => told.push(answer));
    Fake.all[1].say(HERE);
    Fake.all[1].onerror?.();
    expect(told).toEqual(["alone", "alone", "alone"]);
    counter.close();
  });

  it("forgets a question when another one comes, and keeps the worker that is still loading", () => {
    const counter = new Counter();
    const told: string[] = [];
    counter.ask(strain, () => told.push("first"));
    counter.stop();
    counter.ask(strain, () => told.push("second"));
    expect([Fake.all.length, Fake.all[0].ended]).toEqual([1, false]);
    Fake.all[0].say(HERE);
    expect(Fake.all[0].jobs).toHaveLength(1);
    Fake.all[0].say({ id: Fake.all[0].jobs[0].id, answer: null });
    expect(told).toEqual(["second"]);
    counter.ask(strain, () => told.push("third"));
    // Under way already: the only way to end it is to end the worker.
    counter.stop();
    expect(Fake.all[0].ended).toBe(true);
    counter.close();
    expect(told).toEqual(["second"]);
  });

  it("brings the count of each text, and nothing after it was stopped", () => {
    const counter = new Counter();
    const told: number[] = [];
    counter.count({ pattern: "a", flags: "", texts: ["a", "aa"], limit: 100 }, ({ steps }) => told.push(steps));
    const [worker] = Fake.all;
    worker.say(HERE);
    const { id } = worker.jobs[0];
    worker.say({ id, nth: 0, steps: 5 });
    worker.say({ id, nth: 1, steps: 7 });
    expect([told, worker.ended]).toEqual([[5, 7], false]);
    counter.stop();
    worker.say({ id, nth: 1, steps: 9 });
    expect([told, worker.ended]).toEqual([[5, 7], false]);
    counter.close();
    expect(worker.ended).toBe(true);
  });
});
