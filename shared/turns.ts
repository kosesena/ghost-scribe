// Turn reducer and key terms (design section 6 steps 6 and 7; Req 2.5 to 2.9).
// Pure: no I/O, no LLM call. The reducer gives the same state for any delivery order of the same turns.
import { DRUGS } from "./drugs";
import type { PatientRecord, Turn } from "./schema";

/** A `Turn` message from the stream, before speaker mapping. */
export interface IncomingTurn {
  id: string; // `t${turn_order + epoch offset}`
  order: number;
  rawSpeakerLabel: string;
  text: string;
  startMs: number;
  /** Audio end of the last word, on the stream audio clock (Req 13.2). */
  endMs?: number | undefined;
}

export interface PartialTurn extends IncomingTurn {
  speaker: Turn["speaker"];
}

export interface TurnsState {
  turns: Turn[]; // final turns, sorted by order, one per id
  partial?: PartialTurn; // current live line (Req 2.5)
  swapped: boolean; // doctor used the swap control (Req 2.7)
}

export const EMPTY_TURNS: TurnsState = { turns: [], swapped: false };

export type TurnAction =
  | { type: "partial"; turn: IncomingTurn }
  | { type: "final"; turn: IncomingTurn }
  | { type: "swap" }
  | { type: "extraction"; id: string; status: Turn["extraction"] };

function byOrder(a: { order: number; id: string }, b: { order: number; id: string }): number {
  return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * The first speaker to speak is the doctor (Req 2.7). "First" is the lowest turn order, not the first
 * delivered, so the mapping does not depend on delivery order. Before any final turn, the partial decides.
 */
function doctorLabel(turns: readonly Turn[], partial: PartialTurn | undefined): string | undefined {
  return turns[0]?.rawSpeakerLabel ?? partial?.rawSpeakerLabel;
}

function speakerFor(label: string, doctor: string | undefined, swapped: boolean): Turn["speaker"] {
  const isDoctor = doctor === undefined ? true : label === doctor;
  return isDoctor !== swapped ? "doctor" : "patient";
}

/** Re-label every turn from the raw labels, so a late earlier turn or a swap relabels the past. */
function relabel(state: TurnsState): TurnsState {
  const doctor = doctorLabel(state.turns, state.partial);
  const turns = state.turns.map((t) => {
    const speaker = speakerFor(t.rawSpeakerLabel, doctor, state.swapped);
    return speaker === t.speaker ? t : { ...t, speaker };
  });
  const partial = state.partial
    ? { ...state.partial, speaker: speakerFor(state.partial.rawSpeakerLabel, doctor, state.swapped) }
    : undefined;
  return partial ? { ...state, turns, partial } : { turns, swapped: state.swapped };
}

export function reduceTurns(state: TurnsState, action: TurnAction): TurnsState {
  switch (action.type) {
    case "partial": {
      // A partial for a turn that is already final is a late duplicate: ignore it.
      if (state.turns.some((t) => t.id === action.turn.id)) return state;
      return relabel({ ...state, partial: { ...action.turn, speaker: "doctor" } }); // replaces earlier partial text
    }
    case "final": {
      const { turn } = action;
      const partial = state.partial?.id === turn.id ? undefined : state.partial;
      if (state.turns.some((t) => t.id === turn.id)) return partial === state.partial ? state : { ...state, partial }; // keep one copy (Req 2.8)
      const added: Turn = {
        id: turn.id,
        order: turn.order,
        speaker: "doctor",
        rawSpeakerLabel: turn.rawSpeakerLabel,
        text: turn.text,
        startMs: turn.startMs,
        ...(turn.endMs !== undefined ? { endMs: turn.endMs } : {}),
        extraction: "pending",
      };
      const next: TurnsState = { turns: [...state.turns, added].sort(byOrder), swapped: state.swapped };
      return relabel(partial ? { ...next, partial } : next);
    }
    case "swap":
      return relabel({ ...state, swapped: !state.swapped });
    case "extraction":
      return {
        ...state,
        turns: state.turns.map((t) => (t.id === action.id ? { ...t, extraction: action.status } : t)),
      };
  }
}

// ---------------------------------------------------------------- key terms (Req 2.9)

export const MAX_KEY_TERMS = 100;
export const MAX_KEY_TERM_LENGTH = 50;

/** Default list while no record is open: the canonical drug names of the dictionary. */
export const DEFAULT_KEY_TERMS: string[] = DRUGS.map((d) => d.canonical);

/**
 * Terms from the record's medications and allergies, or the default drug list while no record is open.
 * Trimmed, no duplicates (case-insensitive, first spelling kept), terms over 50 characters dropped because
 * AssemblyAI ignores them, at most 100 terms.
 */
export function buildKeyTerms(record?: Pick<PatientRecord, "medications" | "allergies">): string[] {
  const raw = record
    ? [...record.medications.map((m) => m.name), ...record.allergies.map((a) => a.substance)]
    : DEFAULT_KEY_TERMS;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const term = item.trim().replace(/\s+/g, " ");
    const key = term.toLowerCase();
    if (term === "" || term.length > MAX_KEY_TERM_LENGTH || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
    if (out.length === MAX_KEY_TERMS) break;
  }
  return out;
}
