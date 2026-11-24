// Name matcher (Req 3.3, 3.4, 3.6). Pure; the fallback when the patient did not check in.
export interface NamedPatient {
  id: string;
  fullName: string;
}

export type NameMatch<P extends NamedPatient = NamedPatient> =
  | { kind: "match"; patient: P }
  | { kind: "ambiguous"; candidates: P[] }
  | { kind: "none" };

const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr"]);
const MIN_FUZZY_LENGTH = 6;

/** Lowercase, accents removed, punctuation to spaces, titles dropped. */
export function nameTokens(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t !== "" && !TITLES.has(t));
}

/** True when the edit distance between a and b is at most 1 (insert, delete or substitute one character). */
function withinOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

function tokenMatches(token: string, name: string): boolean {
  return token === name || (name.length >= MIN_FUZZY_LENGTH && withinOne(token, name));
}

/**
 * Patients whose full name (first and last name both present) is in the text win over patients matched by one
 * name only. One result is a match; two or more are ambiguous (Req 3.4); none is none.
 */
export function matchPatients<P extends NamedPatient>(text: string, patients: readonly P[]): NameMatch<P> {
  const tokens = nameTokens(text);
  if (tokens.length === 0) return { kind: "none" };
  const hits = (name: string) => tokens.some((t) => tokenMatches(t, name));
  const full: P[] = [];
  const partial: P[] = [];
  for (const p of patients) {
    const parts = nameTokens(p.fullName);
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (first === undefined || last === undefined) continue;
    const f = hits(first);
    const l = hits(last);
    if (f && l && first !== last) full.push(p);
    else if (f || l) partial.push(p);
  }
  const found = full.length > 0 ? full : partial;
  if (found.length === 0) return { kind: "none" };
  const [only] = found;
  return found.length === 1 && only ? { kind: "match", patient: only } : { kind: "ambiguous", candidates: found };
}
