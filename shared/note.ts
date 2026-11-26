// Note core: pure functions, no LLM call, no I/O (design section 7.2, Req 7.2 to 7.16).
import { normaliseText } from "./chart";
import { deriveWarnings, formatCaught } from "./visit";
import { NoteSchema } from "./schema";
import type { Chart, Note, NoteStatement, PatientRecord, Turn, Visit, Warning, WarningSummary } from "./schema";

export type Section = "subjective" | "objective" | "assessment" | "plan";
export const SECTIONS: readonly Section[] = ["subjective", "objective", "assessment", "plan"];

/** What the LLM may write: the four sections only. Its warnings, if any, are ignored (Req 7.9). */
export type NoteDraft = Pick<Note, Section>;

// ---------------------------------------------------------------- buildNoteInput (5.1)

export interface NoteInput {
  turns: { id: string; order: number; speaker: Turn["speaker"]; text: string }[];
  chart: Chart;
  record: { fields: Record<string, string> } | null;
  warnings: WarningSummary[];
}

/** Text of each record field a statement may cite, by field name. */
export function recordFields(record: PatientRecord): Record<string, string> {
  return {
    fullName: record.fullName,
    birthDate: record.birthDate,
    age: String(record.age),
    conditions: record.conditions.join("; "),
    medications: record.medications.map((m) => `${m.name} ${m.dose}`).join("; "),
    allergies: record.allergies.map((a) => `${a.substance} ${a.reaction}`).join("; "),
    pastNotes: record.pastNotes.map((n) => `${n.date} ${n.text}`).join("\n"),
  };
}

export function summariseWarning(w: Warning, stillOnPlan?: boolean): WarningSummary {
  return {
    id: w.id,
    kind: w.kind,
    severity: w.severity,
    drugs: [...w.drugs],
    ruleId: w.ruleId,
    risk: w.risk,
    ...(w.acknowledgedAt !== undefined ? { acknowledgedAt: w.acknowledgedAt } : {}),
    ...(w.caughtAfterMs !== undefined ? { caughtAfterMs: w.caughtAfterMs } : {}),
    ...(stillOnPlan !== undefined ? { stillOnPlan } : {}),
  };
}

/** Stable document for the note prompt: every final turn once in order, the chart, the record, the warnings. */
export function buildNoteInput(
  turns: readonly Turn[],
  chart: Chart,
  record: PatientRecord | undefined,
  warnings: readonly Warning[],
): NoteInput {
  const seen = new Set<string>();
  const unique = turns.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
  const ordered = unique.map((t, i) => ({ t, i })).sort((a, b) => a.t.order - b.t.order || a.i - b.i);
  return {
    turns: ordered.map(({ t }) => ({ id: t.id, order: t.order, speaker: t.speaker, text: t.text })),
    chart,
    record: record ? { fields: recordFields(record) } : null,
    warnings: warnings.map((w) => summariseWarning(w)),
  };
}

// ---------------------------------------------------------------- statement filter (5.3)

function fieldName(ref: string): string {
  return ref.split(/[.[]/, 1)[0] ?? ref;
}

/** True when the statement cites at least one source, every source exists, and the evidence quotes a cited source. */
export function isSupported(s: NoteStatement, turns: readonly Turn[], record?: PatientRecord): boolean {
  if (s.sources.length === 0 || s.evidence === undefined) return false; // Req 7.5, 7.6
  const quote = normaliseText(s.evidence);
  if (quote === "") return false;
  const byId = new Map(turns.map((t) => [t.id, normaliseText(t.text)]));
  const fields = record ? recordFields(record) : undefined;
  const texts: string[] = [];
  for (const src of s.sources) {
    if ("turnId" in src) {
      const text = byId.get(src.turnId);
      if (text === undefined) return false;
      texts.push(text);
    } else {
      const text = fields?.[fieldName(src.recordField)];
      if (text === undefined) return false;
      texts.push(normaliseText(text));
    }
  }
  return texts.some((t) => t.includes(quote));
}

export function filterStatements(
  list: readonly NoteStatement[],
  turns: readonly Turn[],
  record?: PatientRecord,
): NoteStatement[] {
  return list.filter((s) => isSupported(s, turns, record));
}

/** Assessment and follow-up are only what the doctor said: every cited source must be a doctor turn (Req 7.7). */
function doctorOnly(s: NoteStatement, turns: readonly Turn[]): boolean {
  const doctor = new Set(turns.filter((t) => t.speaker === "doctor").map((t) => t.id));
  return s.sources.every((src) => "turnId" in src && doctor.has(src.turnId));
}

// ---------------------------------------------------------------- warnings and plan by code (5.5)

/** Every warning shown during the visit, with acknowledgement and whether it still applies at the end (Req 7.9). */
export function buildWarningsSection(
  visit: Pick<Visit, "chart" | "record" | "warningsShown" | "acknowledgements">,
): WarningSummary[] {
  const now = new Set(deriveWarnings(visit).map((w) => w.id));
  return visit.warningsShown.map((w) => {
    const at = w.acknowledgedAt ?? visit.acknowledgements[w.id];
    return summariseWarning(at !== undefined ? { ...w, acknowledgedAt: at } : w, now.has(w.id));
  });
}

function planFromChart(chart: Chart): NoteStatement[] {
  return chart.medications
    .filter((m) => m.status === "planned")
    .map((m) => ({
      text: `${m.name}${m.dose ? ` ${m.dose}` : ""} (planned)`,
      sources: m.sourceTurnIds.map((turnId) => ({ turnId })),
      evidence: m.evidence,
    }));
}

function fromChart(chart: Chart): { subjective: NoteStatement[]; objective: NoteStatement[] } {
  const subjective: NoteStatement[] = [];
  if (chart.chiefComplaint) {
    const c = chart.chiefComplaint;
    subjective.push({
      text: `Chief complaint: ${c.text}`,
      sources: c.sourceTurnIds.map((turnId) => ({ turnId })),
      evidence: c.evidence,
    });
  }
  for (const s of chart.symptoms) {
    subjective.push({
      text: `${s.name}${s.duration ? ` (${s.duration})` : ""}`,
      sources: s.sourceTurnIds.map((turnId) => ({ turnId })),
      evidence: s.evidence,
    });
  }
  const objective = chart.vitals.map((v) => ({
    text: `${v.kind}: ${v.value}`,
    sources: v.sourceTurnIds.map((turnId) => ({ turnId })),
    evidence: v.evidence,
  }));
  return { subjective, objective };
}

/**
 * Final note from an LLM draft: statements are filtered, Assessment keeps doctor statements only, Plan starts
 * with the chart's planned medications, and Warnings come from the rule table result (Req 7.6 to 7.9).
 */
export function assembleNote(draft: NoteDraft, visit: Visit): Note {
  const keep = (list: readonly NoteStatement[]) => filterStatements(list, visit.turns, visit.record);
  return {
    subjective: keep(draft.subjective),
    objective: keep(draft.objective),
    assessment: keep(draft.assessment).filter((s) => doctorOnly(s, visit.turns)),
    plan: [...planFromChart(visit.chart), ...keep(draft.plan).filter((s) => doctorOnly(s, visit.turns))],
    warnings: buildWarningsSection(visit),
    addenda: [],
  };
}

// ---------------------------------------------------------------- fallback (5.6)

/** Skeleton note without the LLM (Req 7.12). Assessment stays empty and renders as "not stated". */
export function buildFallbackNote(visit: Visit): Note {
  const { subjective, objective } = fromChart(visit.chart);
  return assembleNote({ subjective, objective, assessment: [], plan: [] }, visit);
}

// ---------------------------------------------------------------- render and parse (5.7)

const NOT_STATED = "Not stated.";
const NONE = "None.";
const TITLE = "# SOAP note";
const HEADINGS: Record<Section | "warnings", string> = {
  subjective: "## Subjective",
  objective: "## Objective",
  assessment: "## Assessment",
  plan: "## Plan",
  warnings: "## Warnings",
};
const SIGNED = "## Signed";
const ADDENDA = "## Addenda";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r");
}
function unesc(s: string): string | undefined {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== "\\") out += c;
    else {
      const n = s[++i];
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "\\") out += "\\";
      else return undefined;
    }
  }
  return out;
}
/** JSON that never contains "<", so "-->" cannot appear inside the comment. */
function meta(v: unknown): string {
  return `<!--${JSON.stringify(v).replace(/</g, "\\u003c")}-->`;
}
function bullet(text: string, m: unknown): string {
  return `- ${esc(text)} ${meta(m)}`;
}
function describe(w: WarningSummary): string {
  const parts = [`[${w.severity}] ${w.kind}: ${w.drugs.join(" + ")}. ${w.risk}`];
  if (w.caughtAfterMs !== undefined) parts.push(formatCaught(w.caughtAfterMs).replace(/^c/, "C"));
  parts.push(w.acknowledgedAt ? `Acknowledged ${w.acknowledgedAt}` : "Not acknowledged");
  if (w.stillOnPlan !== undefined) parts.push(w.stillOnPlan ? "Still on plan at end" : "Not on plan at end");
  return parts.join(" | ");
}

/** Markdown for the note; `parseNote(renderNote(n))` equals `n` (Req 7.10). */
export function renderNote(note: Note): string {
  const out: string[] = [TITLE];
  for (const sec of SECTIONS) {
    out.push("", HEADINGS[sec]);
    const list = note[sec];
    if (list.length === 0) out.push(sec === "assessment" ? NOT_STATED : NONE);
    for (const s of list) {
      out.push(bullet(s.text, { sources: s.sources, ...(s.evidence !== undefined ? { evidence: s.evidence } : {}) }));
    }
  }
  out.push("", HEADINGS.warnings);
  if (note.warnings.length === 0) out.push(NONE);
  for (const w of note.warnings) out.push(bullet(describe(w), w));
  if (note.signedAt !== undefined) out.push("", SIGNED, `At: ${esc(note.signedAt)}`);
  if (note.addenda.length > 0) {
    out.push("", ADDENDA);
    for (const a of note.addenda) out.push(bullet(a.text, { at: a.at }));
  }
  return out.join("\n") + "\n";
}

type Parsed = { text: string; meta: any };

function parseBullet(line: string): Parsed | undefined {
  if (!line.startsWith("- ") || !line.endsWith("-->")) return undefined;
  const at = line.lastIndexOf(" <!--");
  if (at < 2) return undefined;
  const text = unesc(line.slice(2, at));
  if (text === undefined) return undefined;
  try {
    return { text, meta: JSON.parse(line.slice(at + 5, -3)) };
  } catch {
    return undefined;
  }
}

function parseBullets(body: string[]): Parsed[] | undefined {
  const parsed = body.map(parseBullet);
  return parsed.every((p) => p !== undefined) ? (parsed as Parsed[]) : undefined;
}

/** Inverse of `renderNote`. Returns undefined when the text is not a note this module wrote. */
export function parseNote(markdown: string): Note | undefined {
  const lines = markdown.split("\n");
  if (lines.pop() !== "" || lines[0] !== TITLE) return undefined;
  const blocks = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of lines.slice(1)) {
    if (line.startsWith("## ")) {
      if (blocks.has(line)) return undefined;
      current = [];
      blocks.set(line, current);
    } else if (line === "") {
      continue;
    } else if (current) current.push(line);
    else return undefined;
  }
  const bullets = (heading: string, placeholder: string): Parsed[] | undefined => {
    const body = blocks.get(heading);
    if (!body) return undefined;
    if (body.length === 1 && body[0] === placeholder) return [];
    return parseBullets(body);
  };
  const draft: Record<string, unknown> = { addenda: [] };
  for (const sec of SECTIONS) {
    const items = bullets(HEADINGS[sec], sec === "assessment" ? NOT_STATED : NONE);
    if (!items) return undefined;
    draft[sec] = items.map((i) => ({ text: i.text, ...(i.meta as object) }));
  }
  const w = bullets(HEADINGS.warnings, NONE);
  if (!w) return undefined;
  draft.warnings = w.map((i) => i.meta);
  const signed = blocks.get(SIGNED);
  if (signed) {
    const at = signed.length === 1 && signed[0]!.startsWith("At: ") ? unesc(signed[0]!.slice(4)) : undefined;
    if (at === undefined) return undefined;
    draft.signedAt = at;
  }
  const add = blocks.get(ADDENDA);
  if (add) {
    const items = parseBullets(add);
    if (!items) return undefined;
    draft.addenda = items.map((i) => ({ at: i.meta?.at, text: i.text }));
  }
  const result = NoteSchema.safeParse(draft);
  return result.success ? result.data : undefined;
}

// ---------------------------------------------------------------- signing (5.8)

export interface SignedNoteEntry {
  patientId: string;
  visitId: string;
  note: Note;
}

export type SignResult =
  | { ok: true; entry: SignedNoteEntry }
  | { ok: false; reason: "not-ended" | "no-record" | "already-signed" };

/**
 * Prepare the signed note (Req 7.14, 7.17). Pure: the caller stores it and only then moves the visit to
 * `signed` (Req 7.18).
 */
export function signNote(visit: Visit, note: Note, at: string): SignResult {
  if (note.signedAt !== undefined || visit.state === "signed") return { ok: false, reason: "already-signed" };
  if (visit.state !== "ended") return { ok: false, reason: "not-ended" };
  if (!visit.record) return { ok: false, reason: "no-record" };
  return { ok: true, entry: { patientId: visit.record.id, visitId: visit.id, note: { ...note, signedAt: at } } };
}

export function isSigned(note: Note): boolean {
  return note.signedAt !== undefined;
}

/** Edit one statement's text. A signed note is read-only and comes back unchanged (Req 7.13, 7.15). */
export function editStatement(note: Note, section: Section, index: number, text: string): Note {
  const target = note[section][index];
  if (isSigned(note) || !target) return note;
  return { ...note, [section]: note[section].map((s, i) => (i === index ? { ...s, text } : s)) };
}

/** Add an addendum to a signed note; the original sections stay as they were (Req 7.15). */
export function addAddendum(note: Note, at: string, text: string): Note {
  if (!isSigned(note) || text.trim() === "") return note;
  return { ...note, addenda: [...note.addenda, { at, text }] };
}

/** Add a signed note to the record as a past visit note (Req 7.16). Adding the same note twice changes nothing. */
export function addToPastNotes(record: PatientRecord, note: Note): PatientRecord {
  if (!note.signedAt) return record;
  const entry = { date: note.signedAt.slice(0, 10), text: renderNote(note) };
  if (record.pastNotes.some((n) => n.date === entry.date && n.text === entry.text)) return record;
  return { ...record, pastNotes: [...record.pastNotes, entry] };
}
