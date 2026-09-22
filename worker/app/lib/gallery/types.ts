// The twenty entity types from plans/04-entity-types.md's rubric, in rubric
// order (ties broken as the table breaks them). `supported` marks the types
// that ship in v1 with a working resolver (plans/01): place, recipe, color
// palette, and product (the item type `setup` collections use). Everything
// else is the rubric's second wave and beyond, rendered dimmed.
//
// This is a side project, not a plan-07 step: a visual proposal for the
// entity-type gallery, not a decision to change the friends-first homepage
// plans/05 already settled. See worker/app/routes/lab.gallery.tsx.

export type IconKind =
  | "place" | "film" | "music" | "palette" | "recipe" | "book" | "trail"
  | "prompt" | "product" | "app" | "wine" | "bookmark" | "site" | "terminal"
  | "contact" | "font" | "keyboard" | "gmail" | "workout" | "search";

export interface GalleryType {
  key: IconKind;
  label: string;
  rank: number;
  supported: boolean;
  color: number;
}

export const GALLERY_TYPES: GalleryType[] = [
  { key: "place", label: "Place", rank: 1, supported: true, color: 0xe45c4c },
  { key: "film", label: "Film", rank: 2, supported: false, color: 0x2b2e3a },
  { key: "music", label: "Music", rank: 2, supported: false, color: 0xdb3b57 },
  { key: "palette", label: "Color palette", rank: 4, supported: true, color: 0xf2b807 },
  { key: "recipe", label: "Recipe", rank: 5, supported: true, color: 0xc9773f },
  { key: "book", label: "Book", rank: 5, supported: false, color: 0x3f6fb5 },
  { key: "trail", label: "Trail", rank: 7, supported: false, color: 0x4c9a56 },
  { key: "prompt", label: "Prompt / agent config", rank: 8, supported: false, color: 0x6fb7c9 },
  { key: "product", label: "Product", rank: 9, supported: true, color: 0x3f7fd1 },
  { key: "app", label: "App", rank: 9, supported: false, color: 0x8f5fd6 },
  { key: "wine", label: "Wine", rank: 9, supported: false, color: 0x7a2436 },
  { key: "bookmark", label: "Bookmark", rank: 12, supported: false, color: 0xe0523f },
  { key: "site", label: "Small HTML site", rank: 12, supported: false, color: 0x2c2f36 },
  { key: "terminal", label: "Terminal config", rank: 14, supported: false, color: 0x1d2b24 },
  { key: "contact", label: "Contact", rank: 14, supported: false, color: 0xe8b48a },
  { key: "font", label: "Font", rank: 16, supported: false, color: 0x2f3542 },
  { key: "keyboard", label: "Keyboard config", rank: 17, supported: false, color: 0xd8d0bf },
  { key: "gmail", label: "Gmail filter", rank: 17, supported: false, color: 0xd6432f },
  { key: "workout", label: "Workout", rank: 19, supported: false, color: 0x33383f },
  { key: "search", label: "Chrome search", rank: 20, supported: false, color: 0x4285f4 },
];
