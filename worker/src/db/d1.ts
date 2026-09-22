// Small D1 helpers. D1 binds at most 100 parameters per statement (plans/02),
// so bulk inserts go through chunked().

export const MAX_BOUND_PARAMS = 100;

/** Split rows so that rows.length * columns stays under the bound-parameter limit. */
export function chunked<T>(rows: T[], columns: number): T[][] {
  const per = Math.max(1, Math.floor(MAX_BOUND_PARAMS / columns));
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += per) out.push(rows.slice(i, i + per));
  return out;
}

/** `(?, ?, ?), (?, ?, ?)` for `rows` rows of `columns` columns. */
export function placeholders(rows: number, columns: number): string {
  const one = `(${new Array(columns).fill("?").join(", ")})`;
  return new Array(rows).fill(one).join(", ");
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}
