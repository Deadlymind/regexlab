import { HERE } from "../helper";
import { runRegex, type RunRequest, type RunResult } from "./engine";

/**
 * Matching runs here, off the main thread. A pattern that backtracks catastrophically can keep this thread busy
 * for a very long time; the page stays responsive and simply terminates the worker when its time is up.
 */

export interface WorkerJob {
  id: number;
  request: RunRequest;
}

export interface WorkerReply {
  id: number;
  result: RunResult;
}

/** The few members of the worker global scope that are used here (the project is compiled with the DOM library). */
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerJob>) => void) | null;
  postMessage(message: typeof HERE | WorkerReply): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<WorkerJob>) => {
  const { id, request } = event.data;
  let result: RunResult;
  try {
    result = runRegex(request);
  } catch (error) {
    result = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  const reply: WorkerReply = { id, result };
  scope.postMessage(reply);
};
scope.postMessage(HERE);
