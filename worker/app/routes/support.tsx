import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "../components/LegalPage";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";

export const Route = createFileRoute("/support")({
  head: () => titleHead("Support · Menagerie"),
  component: Support,
});

function Support() {
  return (
    <LegalPage title="Support" updated="3 October 2026">
      <p>Menagerie is small and open source, and support is too.</p>
      <h2 className="title-medium mt-4">Something is broken</h2>
      <p>Open an issue at <a className="link" href="https://github.com/arfct/menagerie/issues">github.com/arfct/menagerie/issues</a> with what you did, what you expected, and what happened. A link to the collection, if it is one you can share, helps most.</p>
      <h2 className="title-medium mt-4">Your account or your data</h2>
      <p>Write to <a className="link" href="mailto:support@menagerie.fyi">support@menagerie.fyi</a> from the address you sign in with. Export is always available from any collection's menu; account deletion arrives with the social step and is available on request until then.</p>
      <h2 className="title-medium mt-4">Content that should not be here</h2>
      <p>Every item and collection has a Report action in its menu. Reports reach a person.</p>
      <h2 className="title-medium mt-4">Terms and privacy</h2>
      <p>The <Link className="link" to="/terms">terms of service</Link> say what using Menagerie means, and the <Link className="link" to="/privacy">privacy policy</Link> says what is stored, why, and who can see it.</p>
      <h2 className="title-medium mt-4">Connecting an assistant</h2>
      <p>Create a personal token under Settings, or connect over OAuth from a client that supports the Model Context Protocol; the server is at <code>menagerie.fyi/mcp</code>. The scopes you grant are listed on the token, and every change an assistant makes is labeled.</p>
    </LegalPage>
  );
}
