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

/** The markdown as elements. Headings start at the given level, so a section's `#` reads as an h2 under the page's h1. */
export function Markdown({ text, level = 2, className }: { text: string; level?: 1 | 2 | 3; className?: string }) {
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const nodes = blocks.map((block, i) => {
    const h = /^(#{1,6})\s+(.*)$/.exec(block);
    if (h && !block.includes("\n")) {
      const n = Math.min(6, level + h[1]!.length - 1);
      const Tag = `h${n}` as "h2";
      return <Tag key={i}>{inline(h[2]!)}</Tag>;
    }
    const lines = block.split("\n");
    if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*+]\s+/, ""))}</li>)}</ul>;
    if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) return <ol key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>)}</ol>;
    if (lines.every((l) => /^>\s?/.test(l))) return <blockquote key={i}>{inline(lines.map((l) => l.replace(/^>\s?/, "")).join(" "))}</blockquote>;
    return (
      <p key={i}>
        {lines.map((l, j) => (
          <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>
        ))}
      </p>
    );
  });
  return <div className={`prose ${className ?? ""}`}>{nodes}</div>;
}
