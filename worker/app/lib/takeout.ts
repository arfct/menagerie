// Google Takeout "Saved" lists come as CSV with Title, Note, URL, Comment
// (plans/04, place import). Parsed in the browser into add_items inputs
// that resolve by name and Maps URL; dedup is the registry's.

export interface TakeoutRow {
  title: string;
  note: string;
  url: string;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

export function parseTakeout(text: string): TakeoutRow[] {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (rows.length === 0) return [];
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const ti = header.indexOf("title");
  const ni = header.indexOf("note");
  const ui = header.indexOf("url");
  const ci = header.indexOf("comment");
  if (ti < 0 || ui < 0) return [];
  return rows.slice(1).map((r) => ({
    title: (r[ti] ?? "").trim(),
    note: [r[ni] ?? "", ci >= 0 ? r[ci] ?? "" : ""].map((s) => s.trim()).filter(Boolean).join(" · "),
    url: (r[ui] ?? "").trim(),
  })).filter((r) => r.title || r.url);
}

export function takeoutItems(rows: TakeoutRow[]) {
  return rows.map((r) => ({
    resolve: { type: "application/ld+json", subtype: "Place", hint: { ...(r.title ? { text: r.title } : {}), ...(r.url ? { url: r.url } : {}) } },
    ...(r.note ? { note: r.note.slice(0, 5000) } : {}),
  }));
}
