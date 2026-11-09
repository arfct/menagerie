// Canned flows (plans/06): import_from, rank_my, plan_trip. A prompt is text
// the host puts in front of the model; the tools do the work.

export const prompts = [
  {
    name: "import_from",
    description: "Import a list from another source: a Google Takeout export, an Apple Maps guide link, an ephemeral link, a recipe page, a palette file, or a product URL.",
    arguments: [
      { name: "source", description: "A URL, a pasted file, or a description of where the list is.", required: true },
      { name: "collection", description: "Title or id of the collection to add to; omit to create one.", required: false },
    ],
  },
  {
    name: "rank_my",
    description: "Rank the places or things you have done (been to, read, watched, played) in one category by answering better-or-worse questions.",
    arguments: [{ name: "category", description: "Such as coffee, dinner, keyboards.", required: true }],
  },
  {
    name: "plan_trip",
    description: "Build a list for a city from what your friends have saved and recommended there.",
    arguments: [
      { name: "city", description: "The city or region.", required: true },
      { name: "friends", description: "Handles to draw from; omit for all friends.", required: false },
    ],
  },
];

export function promptMessages(name: string, args: Record<string, string>): { role: "user"; content: { type: "text"; text: string } }[] | null {
  switch (name) {
    case "import_from":
      return [{ role: "user", content: { type: "text", text:
        `Import the list at or in: ${args.source ?? "(missing source)"}.\n\n` +
        `First call get_type_schema for any type you have not added before: it says what to write, the properties a body takes, and the identifier the type declares (an ISBN, a Google Place id, a Nintendo product code), so each thing carries it. ` +
        `For each row, call resolve_entity with the right media type and a hint (URL, alias URI, or name plus coordinates). ` +
        `When confidence is below 0.8, ask me before choosing. Collect the settled entity ids and call add_items in batches of up to 500` +
        (args.collection ? ` on the collection "${args.collection}"` : `, creating a collection first with create_collection`) +
        `. Report what was added, skipped as already present, and unresolved.` } }];
    case "rank_my":
      return [{ role: "user", content: { type: "text", text:
        `Help me rank my ${args.category ?? "(missing category)"}. Read my Saved with get_saved and find the things marked done in that category (get_saved with mark "done"). ` +
        `Create or find a collection for it (with item_type and category, and default_sort "rank_mine"). For each entity not yet ranked, add it with add_items, then ` +
        `call next_comparison: when it asks for a tier, ask me whether I liked it, it was fine, or I did not, and record it with rank_tier; then ask me which is better, recording each answer with compare, until it reports done. Keep questions short: two names, one question.` } }];
    case "plan_trip":
      return [{ role: "user", content: { type: "text", text:
        `Plan a list for ${args.city ?? "(missing city)"}. Find my friends with list_friends` +
        (args.friends ? `, limited to ${args.friends}` : "") +
        `. For each, read the collections I may see with list_collections (owner: their handle) and get_collection, keeping the places in or near the city, ` +
        `and call overlap for the things we have both marked. Propose a shortlist grouped by neighbourhood, ` +
        `then, if I agree, create_collection and add_items with each friend's note as the item note and provenance in the description.` } }];
    default:
      return null;
  }
}
