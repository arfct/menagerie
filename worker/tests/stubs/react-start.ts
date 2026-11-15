// A stand-in for @tanstack/react-start under vitest. The real package needs
// the Start Vite plugin's virtual entries, which the Workers test pool does
// not have; tests that render app components never call a server function,
// so each one here throws if it is called.

type Builder = { [k: string]: (...args: unknown[]) => Builder | ServerFn };
type ServerFn = (...args: unknown[]) => Promise<never>;

const serverFn: ServerFn = async () => {
  throw new Error("server functions are not available in tests");
};

export function createServerFn(): Builder {
  const builder: Builder = new Proxy({} as Builder, {
    get: (_target, key) => (key === "handler" ? () => serverFn : () => builder),
  });
  return builder;
}

export function useServerFn<T>(fn: T): T {
  return fn;
}

export function setResponseHeader(): void {}
