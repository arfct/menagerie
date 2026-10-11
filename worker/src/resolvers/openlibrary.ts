import { isA } from "@menagerie/spec/catalog";
import { LD_JSON } from "../entities/types";
import { cachedJson } from "./cache";
import type { Candidate, Hint, ResolveContext, Resolver } from "./types";

// Books from Open Library (plans/42, 2): everything with an ISBN, a cover
// per edition, and the work id that makes the paperback and the audiobook
// one book. A name searches; an ISBN, a work or edition id, or an
// openlibrary.org link looks up. Runs before Apple for books, since it
// carries the identifiers that dedupe. Queries are cached a day (./cache).

const BASE = "https://openlibrary.org";
const UA = "Menagerie (https://menagerie.cloud)";
const FIELDS = "title,author_name,first_publish_year,isbn,key,cover_i";

/** A bare ISBN-10 or ISBN-13 in the text, digits only (an X check digit kept), or null. */
export function isbnOf(text: string | undefined): string | null {
  const s = (text ?? "").replace(/^isbn:/i, "").replace(/[\s-]/g, "").toUpperCase();
  return /^(97[89]\d{10}|\d{9}[\dX])$/.test(s) ? s : null;
}

/** What an openlibrary.org link names. */
export function parseOpenLibraryUrl(url: string): { work?: string; edition?: string; isbn?: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/(^|\.)openlibrary\.org$/i.test(u.hostname)) return null;
  const work = /\/works\/(OL\d+W)/i.exec(u.pathname)?.[1];
  if (work) return { work: work.toUpperCase() };
  const edition = /\/books\/(OL\d+M)/i.exec(u.pathname)?.[1];
  if (edition) return { edition: edition.toUpperCase() };
  const isbn = isbnOf(/\/isbn\/([^/.]+)/i.exec(u.pathname)?.[1]);
  return isbn ? { isbn } : null;
}

export const coverUrl = (coverId: number) => `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`;

/** A thirteen-digit ISBN where the edition has one, else the first. */
export function pickIsbn(isbns: string[] | undefined): string | null {
  const clean = (isbns ?? []).map((s) => isbnOf(s)).filter((s): s is string => s !== null);
  return clean.find((s) => s.length === 13) ?? clean[0] ?? null;
}

interface SearchDoc {
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  isbn?: string[];
  key?: string;
  cover_i?: number;
}

interface Edition {
  title?: string;
  authors?: { key: string }[];
  publish_date?: string;
  isbn_13?: string[];
  isbn_10?: string[];
  works?: { key: string }[];
  covers?: number[];
}

interface Work {
  title?: string;
  authors?: { author?: { key: string } }[];
  first_publish_date?: string;
  covers?: number[];
  description?: string | { value?: string };
}

interface BookFields {
  title: string;
  authors: string[];
  date?: string | null;
  isbn?: string | null;
  work?: string | null;
  cover?: number | null;
  description?: string | null;
}

/** The catalog's Book JSON-LD from what Open Library gave, with `isbn:` and `olwork:` aliases and the cover. */
export function bookCandidate(f: BookFields, confidence: number): Candidate {
  const work = f.work ?? undefined;
  const url = work ? `${BASE}/works/${work}` : undefined;
  const image = f.cover ? coverUrl(f.cover) : undefined;
  const body: Record<string, unknown> = { "@context": "https://schema.org", "@type": "Book", name: f.title };
  if (url) body.url = url;
  if (image) body.image = image;
  const authors = f.authors.map((name) => ({ "@type": "Person", name }));
  if (authors.length) body.author = authors.length === 1 ? authors[0] : authors;
  if (f.date) body.datePublished = f.date;
  if (f.isbn) body.isbn = f.isbn;
  if (f.description) body.description = f.description.slice(0, 1000);
  const aliases: string[] = [];
  if (work) aliases.push(`olwork:${work}`);
  if (f.isbn) aliases.push(`isbn:${f.isbn}`);
  if (url) aliases.push(url);
  return {
    media_type: LD_JSON,
    subtype: "Book",
    title: f.title,
    subtitle: f.authors.slice(0, 3).join(", ") || undefined,
    aliases,
    confidence,
    entity_input: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify(body), title: f.title, aliases, ...(image ? { image } : {}) },
  };
}

export function fieldsFromSearchDoc(d: SearchDoc): BookFields | null {
  if (!d.title) return null;
  return { title: d.title, authors: d.author_name ?? [], date: d.first_publish_year ? String(d.first_publish_year) : null, isbn: pickIsbn(d.isbn), work: /^\/works\/(OL\d+W)$/.exec(d.key ?? "")?.[1] ?? null, cover: d.cover_i ?? null };
}

async function get(ctx: ResolveContext, path: string): Promise<unknown> {
  return cachedJson(ctx.env, "openlibrary", `${BASE}${path}`, ctx.fetcher, { "user-agent": UA });
}

/** Author names for author keys, at most three, each fetched once. */
async function authorNames(ctx: ResolveContext, keys: string[]): Promise<string[]> {
  const names: string[] = [];
  for (const key of keys.slice(0, 3)) {
    const a = (await get(ctx, `${key}.json`)) as { name?: string } | null;
    if (a?.name) names.push(a.name);
  }
  return names;
}

async function fromEdition(ctx: ResolveContext, path: string, isbnHint?: string): Promise<Candidate[]> {
  const e = (await get(ctx, path)) as Edition | null;
  if (!e?.title) return [];
  const authors = await authorNames(ctx, (e.authors ?? []).map((a) => a.key));
  const work = /^\/works\/(OL\d+W)$/.exec(e.works?.[0]?.key ?? "")?.[1] ?? null;
  const isbn = pickIsbn([...(e.isbn_13 ?? []), ...(e.isbn_10 ?? [])]) ?? isbnHint ?? null;
  return [bookCandidate({ title: e.title, authors, date: e.publish_date ?? null, isbn, work, cover: e.covers?.[0] ?? null }, 0.95)];
}

async function fromWork(ctx: ResolveContext, work: string): Promise<Candidate[]> {
  const w = (await get(ctx, `/works/${work}.json`)) as Work | null;
  if (!w?.title) return [];
  const authors = await authorNames(ctx, (w.authors ?? []).map((a) => a.author?.key).filter((k): k is string => Boolean(k)));
  const description = typeof w.description === "string" ? w.description : (w.description?.value ?? null);
  return [bookCandidate({ title: w.title, authors, date: w.first_publish_date ?? null, work, cover: w.covers?.[0] ?? null, description }, 0.95)];
}

export const openLibraryResolver: Resolver = {
  key: "openlibrary",
  accepts(type, subtype, hint) {
    if (type !== LD_JSON || !subtype || !isA(subtype, "Book")) return false;
    return Boolean(hint.text || (hint.uri && /^(isbn|olwork):/.test(hint.uri)) || (hint.url && parseOpenLibraryUrl(hint.url)));
  },
  async resolve(ctx, hint: Hint) {
    if (hint.uri?.startsWith("olwork:")) return fromWork(ctx, hint.uri.slice(7).trim().toUpperCase());
    const isbn = isbnOf(hint.uri) ?? isbnOf(hint.text);
    if (isbn) return fromEdition(ctx, `/isbn/${isbn}.json`, isbn);
    const parsed = hint.url ? parseOpenLibraryUrl(hint.url) : null;
    if (parsed?.work) return fromWork(ctx, parsed.work);
    if (parsed?.edition) return fromEdition(ctx, `/books/${parsed.edition}.json`);
    if (parsed?.isbn) return fromEdition(ctx, `/isbn/${parsed.isbn}.json`, parsed.isbn);
    if (!hint.text) return [];
    const data = (await get(ctx, `/search.json?q=${encodeURIComponent(hint.text)}&fields=${FIELDS}&limit=10`)) as { docs?: SearchDoc[] } | null;
    const lower = hint.text.toLowerCase();
    return (data?.docs ?? [])
      .map(fieldsFromSearchDoc)
      .filter((f): f is BookFields => f !== null)
      .map((f) => bookCandidate(f, f.title.toLowerCase() === lower ? 0.9 : 0.6));
  },
};
