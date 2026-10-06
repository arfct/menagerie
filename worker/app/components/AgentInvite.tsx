import { useAgentDialog } from "./AgentDialog";
import { Icon } from "./Icon";

// A line that offers the agent's help where a person is about to do the
// work by hand (plans/06): an empty collection, the add box, a new
// collection. Warm, short, and with the way to connect one.

const LINES = {
  collection: "Ask your agent to build this with you. Tell it what belongs here, and it finds the things and fills in their details while you watch.",
  add: "Your agent can do this part. Hand it a list, a page, or a wish, and it adds each thing with its details.",
  create: "Or ask your agent to start one. Say what you're collecting, and it makes the collection and fills it in.",
} as const;

export function AgentInvite({ what, className = "" }: { what: keyof typeof LINES; className?: string }) {
  const connect = useAgentDialog();
  return (
    <p className={`agent-invite margin-note medium muted ${className}`}>
      <Icon name="agent" />
      <span>
        {LINES[what]} <button type="button" className="link-button" onClick={connect}>Connect an agent</button>
      </span>
    </p>
  );
}
