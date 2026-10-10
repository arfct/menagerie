import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { afterWrite, type Scope } from "./queries";

// A write from a page (plans/23): a form or a call that goes to a server
// function with its fields, then invalidates what it changed and reloads.
// The server function answers with an error line, a redirect, or data.

export interface Outcome {
  error?: string | null;
  redirect?: string;
  [k: string]: unknown;
}

type Fields = FormData | Record<string, string | string[] | number | boolean | null | undefined>;

export function toFormData(fields: Fields, extra: Record<string, string> = {}): FormData {
  const fd = fields instanceof FormData ? fields : new FormData();
  if (!(fields instanceof FormData)) {
    for (const [k, v] of Object.entries(fields)) {
      if (v === undefined || v === null) continue;
      for (const x of Array.isArray(v) ? v : [v]) fd.append(k, String(x));
    }
  }
  for (const [k, v] of Object.entries(extra)) if (!fd.has(k)) fd.set(k, v);
  return fd;
}

type ServerAction<T> = (opts: { data: FormData }) => Promise<T>;

/**
 * A server function as something a page submits to. `extra` fields ride on
 * every submission, such as the collection's id. `scope` names what the
 * write changes, so only that is refetched.
 */
export function useAction<T extends Outcome | null | void>(fn: ServerAction<T>, opts: { extra?: Record<string, string>; scope?: Scope | Scope[]; onDone?: (result: T) => void } = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const call = useServerFn(fn as ServerAction<T>);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<T | null>(null);
  const [pending, setPending] = useState<FormData | null>(null);
  // The latest call and options, read when a submission runs, which is always after a render.
  const latest = useRef({ call, opts, router, queryClient });
  useEffect(() => {
    latest.current = { call, opts, router, queryClient };
  });

  const submit = useCallback(async (fields: Fields): Promise<T> => {
    const { call, opts, router, queryClient } = latest.current;
    const fd = toFormData(fields, opts.extra);
    setBusy(true);
    setPending(fd);
    try {
      const result = await call({ data: fd });
      setData(result);
      await afterWrite(queryClient, router, opts.scope ?? "all");
      const redirect = (result as Outcome | null)?.redirect;
      if (redirect) await router.navigate({ href: redirect });
      opts.onDone?.(result);
      return result;
    } finally {
      setBusy(false);
      setPending(null);
    }
  }, []);

  const [Form] = useState(() => {
    return function ActionForm({ onSubmit, children, ...props }: Omit<ComponentProps<"form">, "action" | "method">) {
      return (
        <form
          method="post"
          {...props}
          onSubmit={(e) => {
            e.preventDefault();
            // With the button that submitted it, as a native submit sends its name and value.
            void submit(new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter));
            onSubmit?.(e);
          }}
        >
          {children}
        </form>
      );
    };
  });

  return { submit, Form, busy, data, formData: pending, error: (data as Outcome | null)?.error ?? null };
}
