import { createFileRoute, Link } from "@tanstack/react-router";
import { CoverMosaic } from "../components/Cover";
import { LinkPreviewCard } from "../components/ShareSheet";
import { BRIDGE_SCRIPT, sendToHost, useHostPayload, useHostSession } from "../lib/hostBridge";
import { titleHead } from "../lib/meta";
import { useNonce } from "../lib/nonce";
import { sharePageQuery } from "../lib/queries";
import { collectionPath } from "../lib/urls";

// The browser extension's side panel (plans/41): the website in the panel,
// so it looks and works as the site does. The extension frames this page and
// keeps it told which tab is in front; Save asks the extension, which shows
// the share sheet for that tab in the same frame. A collection opens the
// site's own page, at its narrow layout, in the panel. Bare of the shell;
// the extension draws a bar with the name above the frame.

export const Route = createFileRoute("/panel")({
  loader: ({ context }) => context.queryClient.fetchQuery(sharePageQuery),
  head: () => titleHead("Menagerie", true),
  component: Panel,
});

function Panel() {
  const { signedIn, collections } = Route.useLoaderData();
  const nonce = useNonce();
  // The tab in front of the panel, as the extension last said.
  const tab = useHostPayload("panel");
  const exchangeFailed = useHostSession(signedIn, tab?.token);
  const lists = [...collections].sort((a, b) => Number(b.kind === "saved") - Number(a.kind === "saved") || b.updated_at.localeCompare(a.updated_at));

  if (!signedIn) {
    return (
      <main className="panel-page">
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: BRIDGE_SCRIPT }} />
        {tab?.token && !exchangeFailed ? (
          <p className="body-medium muted">Signing in…</p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="body-large">Sign in to Menagerie first.</p>
            <button type="button" className="btn btn-filled self-start" onClick={() => sendToHost({ type: "signin" })}>Sign in</button>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="panel-page">
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: BRIDGE_SCRIPT }} />
      <section className="flex flex-col gap-3" aria-label="This tab">
        <h2 className="type-label">This tab</h2>
        {tab?.url ? (
          <>
            <LinkPreviewCard link={tab} />
            <button type="button" className="btn btn-filled self-start" onClick={() => sendToHost({ type: "save" })}>Save</button>
          </>
        ) : (
          <p className="body-medium muted">Open a web page to save it.</p>
        )}
      </section>
      <section className="flex flex-col gap-1" aria-label="Collections">
        <h2 className="type-label mb-1">Collections</h2>
        <ul className="flex flex-col">
          {lists.map((c) => (
            <li key={c.id}>
              <Link to={collectionPath(c)} className="row-item panel-row">
                <span className="panel-cover" aria-hidden><CoverMosaic previews={c.previews ?? []} /></span>
                <span className="min-w-0 grow">
                  <span className="title-small block truncate">{c.kind === "saved" ? "Saved" : c.title}</span>
                  <span className="body-small muted block">{c.item_count === 1 ? "1 thing" : `${c.item_count} things`}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
