import type { Handle, LookupAnswer, LookupResult, Mount, Port, RenderParams } from "./index";

// The harness every module renderer mounts through (plans/28): see harness.js.

/** The port a mode function gets: `post`, and `lookup`, which asks the host for shared records by name (plans/58). */
export interface HarnessPort extends Port {
  lookup(cls: string, q: string): Promise<LookupResult[]>;
}

/** What a mode function may return: nothing, a cleanup, or a handle that keeps its drawing across params, focuses an item, or takes a lookup's answer without redrawing. */
export type ModeHandle =
  | void
  | null
  | (() => void)
  | {
      dispose?(): void;
      focus?(id: string | null): void;
      update?(params: RenderParams): void;
      /** Edit mode: the host's answer to a lookup this drawing asked (plans/58). Without it, `update` gets the params with `lookup` set. */
      lookup?(answer: LookupAnswer): void;
    };

export type ModeFn = (host: HTMLElement, params: RenderParams, port: HarnessPort) => ModeHandle | Promise<ModeHandle>;

export interface Modes {
  style?: [string, string];
  one?: ModeFn;
  preview?: ModeFn;
  many?: ModeFn;
  /** Making or changing a thing. Making one has no `body`; a type made from things (plans/58) gets `params.from` instead. */
  edit?: ModeFn;
}

export function defineRenderer(modes: Modes): Mount;
export type { Handle };
