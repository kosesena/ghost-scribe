// Temporary streaming tokens (Req 9.3, 9.4, 9.6). A fresh token for every call; nothing is cached.
import { redact } from "../shared/redact";

export const TOKEN_URL = "https://token.assemblyai.com/v1/token";
export const TOKEN_TTL_SECONDS = 600;
export const MAX_SESSION_SECONDS = 3600;

export class TokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenError";
  }
}

export interface TokenResult {
  token: string;
  expiresAt: string;
}

export async function mintToken(opts: { apiKey: string; fetch?: typeof fetch; now?: () => number }): Promise<TokenResult> {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const fail = (text: string) => new TokenError(redact(text, opts.apiKey));
  let res: Response;
  try {
    res = await doFetch(TOKEN_URL, {
      method: "POST",
      headers: { Authorization: opts.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        product: "streaming",
        expires_in_seconds: TOKEN_TTL_SECONDS,
        max_session_duration_seconds: MAX_SESSION_SECONDS,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw fail("Could not reach the AssemblyAI token service. Check the network and try again.");
  }
  if (res.status === 401 || res.status === 403) {
    throw fail("AssemblyAI did not accept the API key. Check ASSEMBLYAI_API_KEY in .env.local.");
  }
  if (!res.ok) throw fail(`The AssemblyAI token service answered ${res.status}. Try again.`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw fail("The AssemblyAI token service sent an unreadable answer.");
  }
  const { token, expires_in_seconds: ttl } = (body ?? {}) as { token?: unknown; expires_in_seconds?: unknown };
  if (typeof token !== "string" || token.length === 0) throw fail("The AssemblyAI token service sent no token.");
  const seconds = typeof ttl === "number" && ttl > 0 ? ttl : TOKEN_TTL_SECONDS;
  // Only the token and its expiry leave the server (Req 9.3).
  return { token, expiresAt: new Date(now() + seconds * 1000).toISOString() };
}
