// Which emoji a reaction may be (plans/61, decision 15): the heart by
// default, or any one emoji grapheme of at most 16 bytes. The six in the
// picker are a shortcut, not a limit.

/** The heart, as the API names it. Stored as no emoji at all. */
export const HEART = "♥";

/** Ways of writing the heart that mean the heart: the old fixed reaction too. */
const HEARTS = new Set(["♥", "♥️", "❤", "❤️", "like"]);

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const PICTOGRAPH = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

export type EmojiRead = { ok: true; emoji: string | null } | { ok: false; message: string };

/** The emoji to store: null for the heart, the emoji otherwise, or why it is refused. */
export function readEmoji(input: unknown): EmojiRead {
  if (input === undefined || input === null || input === "") return { ok: true, emoji: null };
  if (typeof input !== "string") return { ok: false, message: "emoji is a string" };
  const s = input.trim();
  if (HEARTS.has(s)) return { ok: true, emoji: null };
  if (new TextEncoder().encode(s).length > 16) return { ok: false, message: "emoji is at most 16 bytes" };
  if ([...segmenter.segment(s)].length !== 1) return { ok: false, message: "emoji is one emoji" };
  if (!PICTOGRAPH.test(s)) return { ok: false, message: "emoji is an emoji" };
  return { ok: true, emoji: s };
}
