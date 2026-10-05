export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export class SignedOut extends Error {
  constructor() {
    super("Sign in to save");
    this.name = "SignedOut";
  }
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export const defaultFetch: Fetch = (input, init) => fetch(input, init);

/** The server's own message when it sent one; the status otherwise. */
export async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string; error_description?: string; error?: string };
    return body.message ?? body.error_description ?? body.error ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}
