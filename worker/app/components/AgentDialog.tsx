import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useRoot } from "../lib/session";
import { AgentsPanel } from "./AgentsPanel";
import { Dialog } from "./Dialog";

// Connecting an agent, from anywhere (plans/14): one dialog for the whole
// app, holding the shared <agent-connection> panel, opened by the agent's
// offers on empty pages and from the account menu.

const Ctx = createContext<() => void>(() => {});

export function useAgentDialog(): () => void {
  return useContext(Ctx);
}

export function AgentDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {open && <AgentDialogBody onClose={close} />}
    </Ctx.Provider>
  );
}

function AgentDialogBody({ onClose }: { onClose: () => void }) {
  const root = useRoot();
  return (
    <Dialog title="Connect an agent" onClose={onClose} wide>
      <p className="body-medium muted">An assistant you connect sees what you can see and acts as you, within the scopes you choose. Every change it makes is labeled with its name.</p>
      <AgentsPanel origin={root.origin} />
    </Dialog>
  );
}
