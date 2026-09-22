export function bytesToBase64(bytes: Uint8Array): string;
export function base64ToBytes(b64: string): Uint8Array;
export function deflate(bytes: Uint8Array): Promise<Uint8Array>;
export function inflate(bytes: Uint8Array): Promise<Uint8Array>;
export function encodeTitle(title: string | null | undefined): string;
export function decodeTitle(s: string): string;
export function encodeLink(input: { title?: string | null; mediaType: string; bytes: Uint8Array; subtype?: string | null }): Promise<string>;
export function decodeLink(fragment: string): Promise<{ title: string; mediaType: string; subtype: string | null; bytes: Uint8Array }>;
export function textOf(bytes: Uint8Array): string;
