/** The text export of each script whose entry declares one, by script path. */
export const TEXT_EXPORTS: Record<string, (body: string) => string>;
/** The thing as plain text, or null when its type has no text export. */
export function textExport(registry: { renderers: Record<string, unknown> }, mediaType: string, subtype: string | null | undefined, body: string): string | null;
