// redact(): removes secret values from anything that is logged or put in an error (Req 9.2).

export const REDACTED = "[redacted]";

type Secrets = string | undefined | readonly (string | undefined)[];

function toText(input: unknown): string {
  if (typeof input === "string") return input;
  if (input instanceof Error) return `${input.name}: ${input.message}${input.cause ? ` (cause: ${toText(input.cause)})` : ""}`;
  try {
    const json = JSON.stringify(input);
    if (json !== undefined) return json;
  } catch {
    // fall through to String()
  }
  return String(input);
}

/** Forms a secret can take once it has been quoted, URL-encoded or base64-encoded on its way to a log. */
function variants(secret: string): string[] {
  const out = new Set<string>([secret, encodeURIComponent(secret), Buffer.from(secret).toString("base64")]);
  const quoted = JSON.stringify(secret).slice(1, -1);
  out.add(quoted);
  // Longest first, so a longer form is not left half-replaced by a shorter one.
  return [...out].filter((v) => v.length > 0).sort((a, b) => b.length - a.length);
}

/**
 * Text form of `input` with every secret value removed. The result never contains any secret, even when
 * removing one occurrence would join its neighbours into a new one.
 */
export function redact(input: unknown, secrets?: Secrets): string {
  const list = (Array.isArray(secrets) ? secrets : [secrets]).filter(
    (s): s is string => typeof s === "string" && s.length > 0,
  );
  let text = toText(input);
  if (list.length === 0) return text;
  const forms = list.flatMap(variants);
  const leaks = (t: string) => forms.some((f) => t.includes(f));
  // A key that is part of the marker (a one-letter key, say) would be replaced again and again, so delete it instead.
  const marker = leaks(REDACTED) ? "" : REDACTED;
  for (let pass = 0; pass < 50 && leaks(text); pass++) {
    for (const f of forms) text = text.split(f).join(marker);
  }
  // Replacing can join the text on either side into a new copy of the key; give up on the text rather than leak.
  return leaks(text) ? marker : text;
}
