// A prompt's two bodies (plans/43): the JSON-LD Prompt the product writes,
// `{"@type": "Prompt", "name", "text", "promptKind", "intendedModel",
// "keywords", "description"}`, and the former text/vnd.menagerie.prompt,
// markdown with a front matter block (name, kind, model, tags, description)
// between --- lines. Both read into one Prompt; the editor keeps the front
// matter as its way of writing, so `markdownOfPrompt` and
// `promptFromMarkdown` turn one into the other. Framework-free, so the
// Worker converts a former body with the same reading the renderer draws.

export const PROMPT_MEDIA_TYPE = "text/vnd.menagerie.prompt";
const ARTIFACT_CONTEXT = "https://types.artifact.com/context.jsonld";

/** The PromptKind members, by the short word front matter uses. */
const KINDS: Record<string, string> = { system: "SystemPrompt", user: "UserPrompt", skill: "SkillPrompt", agent: "AgentPrompt" };

export interface Prompt {
  name: string | null;
  /** A PromptKind member: SystemPrompt, UserPrompt, SkillPrompt, or AgentPrompt. */
  promptKind: string | null;
  intendedModel: string | null;
  keywords: string[];
  description: string | null;
  /** The markdown, without front matter. */
  text: string;
}

/** The text split into lines, with Windows and old Mac line ends made plain. */
const linesOf = (text: unknown) => String(text ?? "").replace(/\r\n?/g, "\n").split("\n");

/** The front matter between --- lines as simple key: value pairs (tags split on commas), and the body after it. */
export function frontMatter(text: string | null | undefined): { meta: Record<string, string | string[]> | null; body: string } {
  const lines = linesOf(text);
  if (lines[0]?.trim() !== "---") return { meta: null, body: String(text ?? "") };
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l));
  if (end < 0) return { meta: null, body: String(text ?? "") };
  const meta: Record<string, string | string[]> = {};
  for (const l of lines.slice(1, end)) {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(l);
    if (!m) continue;
    const v = m[2]!.trim().replace(/^(["'])(.*)\1$/, "$2");
    meta[m[1]!] = m[1] === "tags" ? v.replace(/^\[|\]$/g, "").split(",").map((t) => t.trim().replace(/^(["'])(.*)\1$/, "$2")).filter(Boolean) : v;
  }
  return { meta, body: lines.slice(end + 1).join("\n").replace(/^\n+/, "") };
}

/** A PromptKind member from front matter's word (`system`) or the member itself, bare, prefixed, or by IRI; null for anything else. */
export function promptKindOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/^(artifact:|https:\/\/types\.artifact\.com\/)/, "");
  if (Object.values(KINDS).includes(v)) return v;
  return KINDS[v.toLowerCase()] ?? null;
}

/** The word a kind is shown and written as in front matter: `system` for SystemPrompt. */
export function kindWord(member: string | null): string | null {
  return Object.entries(KINDS).find(([, m]) => m === member)?.[0] ?? null;
}

/** The first line with something on it, without its heading marks or emphasis, as a name. */
export function firstLine(text: string): string {
  const line = linesOf(text).map((l) => l.trim()).find(Boolean) ?? "";
  const t = line.replace(/^#{1,6}\s+/, "").replace(/\s+#+$/, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
  return t.length > 80 ? `${t.slice(0, 79).trimEnd()}…` : t;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : Array.isArray(v) ? str(v[0]) : null);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(list) : typeof v === "string" ? v.split(",").map((t) => t.trim()).filter(Boolean) : []);

/** A prompt from front-matter markdown: `kind` to promptKind, `model` to intendedModel, `tags` to keywords; the name is the front matter's or the first line's. */
export function promptOfMarkdown(markdown: string | null | undefined): Prompt {
  const { meta, body } = frontMatter(markdown);
  const text = body.replace(/\s+$/, "");
  return {
    name: str(meta?.name) ?? (firstLine(text) || null),
    promptKind: promptKindOf(meta?.kind),
    intendedModel: str(meta?.model),
    keywords: list(meta?.tags),
    description: str(meta?.description),
    text,
  };
}

/** A prompt from a parsed JSON-LD Prompt. */
export function promptOf(value: unknown): Prompt {
  const o = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const text = typeof o.text === "string" ? o.text : Array.isArray(o.text) ? o.text.filter((t) => typeof t === "string").join("\n\n") : "";
  return {
    name: str(o.name),
    promptKind: promptKindOf(Array.isArray(o.promptKind) ? o.promptKind[0] : o.promptKind),
    intendedModel: str(o.intendedModel),
    keywords: list(o.keywords),
    description: str(o.description),
    text,
  };
}

/** A prompt from either body: JSON-LD when it parses as an object, else front-matter markdown. */
export function parsePrompt(body: string | null | undefined): Prompt {
  const s = String(body ?? "");
  if (s.trimStart().startsWith("{")) {
    try {
      return promptOf(JSON.parse(s));
    } catch {
      // Not JSON after all: a prompt that starts with a brace.
    }
  }
  return promptOfMarkdown(s);
}

/** The JSON-LD body for a prompt; a prompt with no name is named by its first line. */
export function promptBody(p: Prompt) {
  return {
    "@context": ARTIFACT_CONTEXT,
    "@type": "Prompt",
    name: p.name || firstLine(p.text) || "Prompt",
    text: p.text,
    ...(p.promptKind ? { promptKind: p.promptKind } : {}),
    ...(p.intendedModel ? { intendedModel: p.intendedModel } : {}),
    ...(p.keywords.length ? { keywords: p.keywords } : {}),
    ...(p.description ? { description: p.description } : {}),
  };
}

/** The JSON-LD body for front-matter markdown, as the editor saves it and the Worker converts a former prompt. */
export function promptFromMarkdown(markdown: string | null | undefined) {
  return promptBody(promptOfMarkdown(markdown));
}

/** A prompt as the editor writes it: front matter, then the markdown. */
export function markdownOfPrompt(p: Prompt): string {
  const lines = [
    `name: ${p.name ?? ""}`,
    `kind: ${kindWord(p.promptKind) ?? ""}`,
    `model: ${p.intendedModel ?? ""}`,
    `tags: ${p.keywords.join(", ")}`,
    ...(p.description ? [`description: ${p.description}`] : []),
  ];
  return `---\n${lines.join("\n")}\n---\n\n${p.text}`;
}
