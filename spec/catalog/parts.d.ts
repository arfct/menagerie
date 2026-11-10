/** Which parts of a type's body can be hearted (plans/61, decision 3). */
export interface PartsSpec {
  /** The body property holding the parts: an array. */
  path: string;
  /** The fields whose values make a part's key, in order. */
  key: string[];
  /** Fields a part must have to be one. */
  needs?: string[];
}

export function partValue(v: unknown): string;
export function partKey(values: unknown[]): string;
export function partsOf(spec: PartsSpec | null | undefined, body: unknown): { key: string; index: number }[];
