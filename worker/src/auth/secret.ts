// SESSION_SECRET signs sessions' state, OAuth consent forms, MCP request
// state, and unsubscribe links, and seals link keys. When it is missing the
// Worker refuses the request rather than signing with a known value (#226).

export class MissingSecretError extends Error {
  constructor() {
    super("SESSION_SECRET is not set");
    this.name = "MissingSecretError";
  }
}

/** The secret, or throws MissingSecretError. Never falls back to a default. */
export function sessionSecret(env: { SESSION_SECRET?: string }): string {
  const s = env.SESSION_SECRET;
  if (!s) throw new MissingSecretError();
  return s;
}
