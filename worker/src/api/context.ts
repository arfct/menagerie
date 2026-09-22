import { AsyncLocalStorage } from "node:async_hooks";
import type { MiddlewareHandler } from "hono";
import type { ApiEnv } from ".";

// The request's ExecutionContext, reachable from anywhere in a request
// without threading it through every call: record() uses it to hand
// background work (webhook deliveries, cache writes) to waitUntil.

export const requestContext = new AsyncLocalStorage<ExecutionContext>();

export const withRequestContext: MiddlewareHandler<ApiEnv> = async (c, next) => {
  let ctx: ExecutionContext | undefined;
  try {
    ctx = c.executionCtx as unknown as ExecutionContext;
  } catch {
    ctx = undefined; // a call without a context, as in some tests
  }
  if (!ctx) return next();
  await requestContext.run(ctx, next);
};

export function currentContext(): ExecutionContext | undefined {
  return requestContext.getStore();
}
