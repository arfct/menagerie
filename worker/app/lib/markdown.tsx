import { Fragment, type ReactNode } from "react";

// A small markdown, enough for a section header (plans/30): headings,
// paragraphs, bullet and numbered lists, bold, italics, code, and links.
// Built as elements, never as HTML, so nothing in a header can run.

/** The first paragraph as plain text, as the API derives a description. */
export function firstLine(md: string | null | undefined): string {
  const para = (md ?? "").split(/\n\s*\n/).map((p) => p.trim()).find(Boolean) ?? "";
  return para.replace(/^#{1,6}\s+/gm, "").replace(/[*_`~]+/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
}

/** Inline marks: `code`, **bold**, *italic*, [text](url). */
function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*|_[^_]+_)|(\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = key;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${i++}`;
    if (m[1]) out.push(<code key={k}>{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k}>{inline(m[2].slice(2, -2), i * 100)}</strong>);
    else if (m[3]) out.push(<em key={k}>{inline(m[3].slice(1, -1), i * 100)}</em>);
    else if (m[4]) out.push(<a key={k} href={m[6]} rel={m[6]!.startsWith("http") ? "noopener noreferrer" : undefined} target={m[6]!.startsWith("http") ? "_blank" : undefined}>{m[5]}</a>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Kind = "ul" | "ol" | "quote" | "heading" | "p";
const BULLET = /^\s*[-*+]\s+/;
const NUMBER = /^\s*(\d+)[.)]\s+/;
const kindOf = (line: string): Kind => (BULLET.test(line) ? "ul" : NUMBER.test(line) ? "ol" : /^>\s?/.test(line) ? "quote" : /^#{1,6}\s+/.test(line) ? "heading" : "p");

/** A block's lines in runs of one kind, so a list may follow its lead-in line without a blank line between. Each heading is its own run. */
function runsOf(block: string): { kind: Kind; lines: string[] }[] {
  const runs: { kind: Kind; lines: string[] }[] = [];
  for (const line of block.split("\n")) {
    const kind = kindOf(line);
    const last = runs[runs.length - 1];
    if (last && last.kind === kind && kind !== "heading") last.lines.push(line);
    else runs.push({ kind, lines: [line] });
  }
  return runs;
}

/** The markdown as elements. Headings start at the given level, so a section's `#` reads as an h2 under the page's h1. */
export function Markdown({ text, level = 2, className }: { text: string; level?: 1 | 2 | 3; className?: string }) {
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const nodes = blocks.flatMap((block, i) =>
    runsOf(block).map(({ kind, lines }, r) => {
      const key = `${i}.${r}`;
      if (kind === "heading") {
        const h = /^(#{1,6})\s+(.*)$/.exec(lines[0]!)!;
        const Tag = `h${Math.min(6, level + h[1]!.length - 1)}` as "h2";
        return <Tag key={key}>{inline(h[2]!)}</Tag>;
      }
      if (kind === "ul") return <ul key={key}>{lines.map((l, j) => <li key={j}>{inline(l.replace(BULLET, ""))}</li>)}</ul>;
      if (kind === "ol") {
        // A list may start past 1, as one continued after a paragraph does.
        const start = Number(NUMBER.exec(lines[0]!)![1]);
        return <ol key={key} start={start === 1 ? undefined : start}>{lines.map((l, j) => <li key={j}>{inline(l.replace(NUMBER, ""))}</li>)}</ol>;
      }
      if (kind === "quote") return <blockquote key={key}>{inline(lines.map((l) => l.replace(/^>\s?/, "")).join(" "))}</blockquote>;
      return (
        <p key={key}>
          {lines.map((l, j) => (
            <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>
          ))}
        </p>
      );
    }),
  );
  return <div className={`prose ${className ?? ""}`}>{nodes}</div>;
}
