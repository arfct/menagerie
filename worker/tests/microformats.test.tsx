import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mf2 } from "microformats-parser";
import type { ReactNode } from "react";
import { ItemCard, ItemListRow } from "../app/components/Cards";
import type { Item } from "../app/lib/types";
import { call, makePerson } from "./helpers";

// Plan 05, decided 2026-09-21: h-feed and h-entry on every public and
// link-shared collection page, "with a parser test in the build". The list
// row and the grid card are what a collection page draws for each item;
// each is rendered on the server as the page is, and a microformats2 parser
// reads it back.

const LD = "application/ld+json";
const ORIGIN = "https://menagerie.fyi/";

/** Server-renders a component inside a router and a query client, as the page is. */
async function render(node: () => ReactNode): Promise<string> {
  const root = createRootRoute({ loader: () => ({ me: null, origin: ORIGIN }), component: node });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  await router.load();
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

async function books(): Promise<Item[]> {
  const a = await makePerson("mf");
  const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Books", visibility: "public" } })).json as { id: string };
  const book = (name: string, author: string) => ({ "@context": "https://schema.org", "@type": "Book", name, author: { "@type": "Person", name: author } });
  const added = await call("POST", `/collections/${c.id}/items`, {
    headers: a.headers,
    body: { items: [{ entity: { media_type: LD, subtype: "Book", body: JSON.stringify(book("Tigana", "Guy Gavriel Kay")) }, note: "Read it twice." }, { entity: { media_type: LD, subtype: "Book", body: JSON.stringify(book("Piranesi", "Susanna Clarke")) } }] },
  });
  expect(added.status).toBe(200);
  return added.json.added as Item[];
}

type Mf = { type: string[]; properties: Record<string, unknown[]>; children?: Mf[] };

function entries(html: string): Mf[] {
  const items = mf2(html, { baseUrl: ORIGIN }).items as Mf[];
  return items.flatMap((i) => (i.type.includes("h-feed") ? (i.children ?? []) : [i]));
}

describe("h-entry markup (plans/05)", () => {
  it("reads each list row as an h-entry with its name, its address, and the adder's note", async () => {
    const [tigana, piranesi] = await books();
    const html = await render(() => (
      <main className="h-feed">
        <ul>
          <ItemListRow item={tigana!} to={`/@ada/books/${tigana!.id}`} />
          <ItemListRow item={piranesi!} to={`/@ada/books/${piranesi!.id}`} />
        </ul>
      </main>
    ));
    const found = entries(html);
    expect(found).toHaveLength(2);
    expect(found.map((e) => e.type)).toEqual([["h-entry"], ["h-entry"]]);
    expect(found[0]!.properties.name).toEqual(["Tigana"]);
    expect(found[0]!.properties.url).toEqual([`${ORIGIN}@ada/books/${tigana!.id}`]);
    expect(found[0]!.properties.summary).toEqual(["Guy Gavriel Kay"]);
    expect(found[0]!.properties.content).toEqual([{ html: "Read it twice.", value: "Read it twice." }]);
    expect(found[1]!.properties.name).toEqual(["Piranesi"]);
    expect(found[1]!.properties.content).toBeUndefined();
  });

  it("reads each grid card as an h-entry the same way", async () => {
    const [tigana] = await books();
    const html = await render(() => <ItemCard item={tigana!} to={`/@ada/books/${tigana!.id}`} />);
    const [entry, ...rest] = entries(html);
    expect(rest).toEqual([]);
    expect(entry!.type).toEqual(["h-entry"]);
    expect(entry!.properties.name).toEqual(["Tigana"]);
    expect(entry!.properties.url).toEqual([`${ORIGIN}@ada/books/${tigana!.id}`]);
  });

  it("leaves a row being selected out of the feed, since it is a control and not an entry", async () => {
    const [tigana] = await books();
    const html = await render(() => <ul><ItemListRow item={tigana!} to="/x" selecting onSelect={() => undefined} /></ul>);
    expect(entries(html).filter((e) => e.type.includes("h-entry"))).toEqual([]);
  });

  it("draws no other microformat roots, so a utility class such as h-full is not read as one", async () => {
    const a = await makePerson("mf");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Notes" } })).json as { id: string };
    const added = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: "text/markdown", body: "# Tigana\n\nA novel." } }] } });
    const note = (added.json.added as Item[])[0]!;
    const [tigana] = await books();
    const html = await render(() => (
      <main className="h-feed">
        <ul>
          <ItemListRow item={note} to="/x/1" />
          <ItemListRow item={tigana!} to="/x/2" />
        </ul>
        <ItemCard item={note} to="/x/1" />
      </main>
    ));
    const types = (list: Mf[]): string[] => list.flatMap((i) => [...i.type, ...types(i.children ?? [])]);
    expect(types(mf2(html, { baseUrl: ORIGIN }).items as Mf[])).toEqual(["h-feed", "h-entry", "h-entry", "h-entry"]);
  });
});
