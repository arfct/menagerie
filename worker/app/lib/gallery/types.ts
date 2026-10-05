// The twenty entity types from plans/04-entity-types.md's rubric, in rubric
// order (ties broken as the table breaks them), then the marble (plans/12),
// the first type that exists only in Menagerie. `supported` marks the types
// that ship in v1 with a working resolver (plans/01): place, recipe, color
// palette, and product (the item type `setup` collections use). Everything
// else is the rubric's second wave and beyond, rendered dimmed.
//
// This is a side project, not a plan-07 step: a visual proposal for the
// entity-type gallery, not a decision to change the friends-first homepage
// plans/05 already settled. See worker/app/routes/lab.gallery.tsx.

export type IconType =
  | "place" | "film" | "music" | "palette" | "recipe" | "book" | "trail"
  | "prompt" | "product" | "app" | "wine" | "bookmark" | "site" | "terminal"
  | "contact" | "font" | "keyboard" | "gmail" | "workout" | "search" | "marble";

export interface GalleryType {
  key: IconType;
  label: string;
  rank: number;
  supported: boolean;
  /** The type's accent from models/STYLE.md, as a hex of its Tailwind token. */
  color: number;
}

export const GALLERY_TYPES: GalleryType[] = [
  { key: "place", label: "Place", rank: 1, supported: true, color: 0xef4444 },
  { key: "film", label: "Film", rank: 2, supported: false, color: 0xfbbf24 },
  { key: "music", label: "Music", rank: 2, supported: false, color: 0xf43f5e },
  { key: "palette", label: "Color palette", rank: 4, supported: true, color: 0x8b5cf6 },
  { key: "recipe", label: "Recipe", rank: 5, supported: true, color: 0xf97316 },
  { key: "book", label: "Book", rank: 5, supported: false, color: 0x1d4ed8 },
  { key: "trail", label: "Trail", rank: 7, supported: false, color: 0x059669 },
  { key: "prompt", label: "Prompt / agent config", rank: 8, supported: false, color: 0x38bdf8 },
  { key: "product", label: "Product", rank: 9, supported: true, color: 0x6366f1 },
  { key: "app", label: "App", rank: 9, supported: false, color: 0x8b5cf6 },
  { key: "wine", label: "Wine", rank: 9, supported: false, color: 0x9f1239 },
  { key: "bookmark", label: "Bookmark", rank: 12, supported: false, color: 0xec4899 },
  { key: "site", label: "Small HTML site", rank: 12, supported: false, color: 0x06b6d4 },
  { key: "terminal", label: "Terminal config", rank: 14, supported: false, color: 0x4ade80 },
  { key: "contact", label: "Contact", rank: 14, supported: false, color: 0x14b8a6 },
  { key: "font", label: "Font", rank: 16, supported: false, color: 0xd946ef },
  { key: "keyboard", label: "Keyboard config", rank: 17, supported: false, color: 0xfacc15 },
  { key: "gmail", label: "Gmail filter", rank: 17, supported: false, color: 0xa855f7 },
  { key: "workout", label: "Workout", rank: 19, supported: false, color: 0xa3e635 },
  { key: "search", label: "Chrome search", rank: 20, supported: false, color: 0x3b82f6 },
  { key: "marble", label: "Marble", rank: 21, supported: true, color: 0x0369a1 },
];
