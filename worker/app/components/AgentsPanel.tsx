import { useEffect } from "react";
import type {} from "@arfct/agent-connection/react";

// The shared "connect an agent" panel (plans/14): the <agent-connection>
// element from arfct/agent-connection, which also writes /llms.txt and
// the page at /mcp, so Settings and the guide never disagree. The element
// is defined on the client only; the server renders the tag empty.

export function AgentsPanel({ origin }: { origin: string }) {
  useEffect(() => {
    void import("@arfct/agent-connection/react");
  }, []);
  return (
    <agent-connection
      className="agent-connection"
      name="Menagerie"
      slug="menagerie"
      origin={origin}
      api={`${origin}/api`}
      openapi={`${origin}/openapi.yaml`}
      skill={`${origin}/skill.md`}
      settings={`${origin}/settings`}
      source="https://github.com/arfct/menagerie"
      marketplace="arfct/menagerie"
    />
  );
}
