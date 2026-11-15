import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

interface Snack { message: string; action?: { label: string; onClick: () => void }; id: number; ms: number }
interface Api { show(message: string, action?: Snack["action"], opts?: { ms?: number }): void }

const Ctx = createContext<Api>({ show: () => {} });

export function useSnackbar() {
  return useContext(Ctx);
}

/** One snackbar at a time, four seconds unless the caller asks for longer, with one optional action (plans/09, Add). */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string, action?: Snack["action"], opts?: { ms?: number }) => {
    setSnack({ message, action, id: Date.now(), ms: opts?.ms ?? 4000 });
  }, []);
  useEffect(() => {
    if (!snack) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSnack(null), snack.ms);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [snack]);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {snack && (
        <div className="snackbar" role="status" aria-live="polite">
          <span className="grow">{snack.message}</span>
          {snack.action && (
            <button type="button" className="btn btn-text" onClick={() => { snack.action?.onClick(); setSnack(null); }}>{snack.action.label}</button>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}
