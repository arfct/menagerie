// Who the Share dialog's add line names (plans/09, Share; plans/44): someone
// on Menagerie by handle, or anyone by email address.

const HANDLE = "@?[a-z0-9][a-z0-9\\-]{1,30}[a-z0-9]";
const EMAIL = "[^@\\s]+@[^@\\s]+\\.[^@\\s]+";

/** What the field accepts, as an input's `pattern`. */
export const ADD_PATTERN = `${HANDLE}|${EMAIL}`;

export type AddTarget = { kind: "handle"; handle: string } | { kind: "email"; email: string };

/** The typed text as a handle or an address, or null when it is neither. An @ in front is a handle's; one further in makes it an address. */
export function addTarget(text: string): AddTarget | null {
  const t = text.trim();
  if (new RegExp(`^(?:${EMAIL})$`).test(t)) return { kind: "email", email: t.toLowerCase() };
  if (new RegExp(`^(?:${HANDLE})$`).test(t)) return { kind: "handle", handle: t.replace(/^@/, "") };
  return null;
}
