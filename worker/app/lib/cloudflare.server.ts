import { AsyncLocalStorage } from "node:async_hooks";
import type { Env } from "../../workers/env";

// The Worker's env, execution context, and the request being served, kept
// in an async-local store for the length of a request (plans/23). The
// Worker entry opens it; server functions read it through worker(), on a
// page render and on a call from the browser alike.

export interface WorkerContext {
  env: Env;
  ctx: ExecutionContext;
  request: Request;
  /** The nonce this page's inline scripts carry, named in its CSP (#226). */
  nonce: string;
}

const store = new AsyncLocalStorage<WorkerContext>();

export function runWithWorker<T>(context: WorkerContext, fn: () => T | Promise<T>): Promise<T> {
  return store.run(context, async () => fn());
}

export function worker(): WorkerContext {
  const w = store.getStore();
  if (!w) throw new Error("No Worker context: called outside a request");
  return w;
}
