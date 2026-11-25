// AI check-in at reception (Req 12). Pure: no I/O, no network, no LLM. Kiro's lines are fixed templates, the
// matcher is deterministic, and the check-in state lives beside the visit, never inside it (Req 12.1).
import { nameTokens } from "./names";
import type { CheckInResult, CheckInState, IdCard, PatientRecord, Visit } from "./schema";
import { reduceVisit } from "./visit";

// ---------------------------------------------------------------- matcher (4.12)

/** Case, accent, title, punctuation and whitespace normalisation of 3.6, without the typing-error tolerance. */
function normName(name: string): string {
  return nameTokens(name).join(" ");
}

function byRecordId(a: PatientRecord, b: PatientRecord): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function toResult(found: PatientRecord[]): CheckInResult {
  const sorted = [...found].sort(byRecordId);
  const [only] = sorted;
  if (sorted.length === 0 || !only) return { kind: "none" };
  return sorted.length === 1 ? { kind: "match", record: only } : { kind: "ambiguous", candidates: sorted };
}

/**
 * Req 12.8. (a) records with exactly the card's ID number (no trimming, no case folding); (b) only when (a)
 * finds none, records with the same normalised full name and exactly the same birth date; (c) otherwise none.
 * Candidates are sorted by record id, so the result does not depend on the order of `records`.
 */
export function matchIdCard(card: IdCard, records: readonly PatientRecord[]): CheckInResult {
  const byId = records.filter((r) => r.idNumber === card.idNumber);
  if (byId.length > 0) return toResult(byId);
  const name = normName(card.fullName);
  if (name === "") return { kind: "none" };
  return toResult(records.filter((r) => r.birthDate === card.birthDate && normName(r.fullName) === name));
}

// ---------------------------------------------------------------- greeting (4.14)

export const WELCOME_LINE = "Welcome. Please scan your ID card.";
export const CHOICE_LINE = "I could not match this card. Doctor, please choose the patient.";

/** Kiro's line (Req 12.7): fixed templates filled only from the record. Same input, same text. */
export function buildGreeting(state: Pick<CheckInState, "result">): string {
  const result = state.result;
  if (!result) return WELCOME_LINE;
  if (result.kind === "match") {
    const { fullName, appointment } = result.record;
    return `Welcome, ${fullName}. ${appointment.doctor}, ${appointment.room}.`;
  }
  return CHOICE_LINE;
}

// ---------------------------------------------------------------- stage and check-in reducer (4.15)

export const INITIAL_CHECKIN: CheckInState = { stage: "outside", scanning: false };

export type CheckInAction =
  | { type: "enter" }
  | { type: "openScan" }
  | { type: "scan"; card: IdCard; records: readonly PatientRecord[] }
  /** The doctor picks from the "which patient?" choice: the listed candidates, or all records for none. */
  | { type: "choose"; recordId: string; records: readonly PatientRecord[] }
  | { type: "detach" }
  | { type: "visitReturnedIdle" }
  | { type: "reload" };

/** Begin is offered only while the stage is `inside` (Req 12.2). */
export function beginAllowed(state: CheckInState): boolean {
  return state.stage === "inside";
}

/**
 * The only code that changes `stage` and `checkedIn` (Req 12.2, 12.5). An action that does not apply returns
 * the same state object. `checkedIn` is set only by a single match or by a choice from the listed patients.
 */
export function reduceCheckIn(state: CheckInState, action: CheckInAction): CheckInState {
  switch (action.type) {
    case "enter":
      return state.stage === "outside" ? { ...state, stage: "inside" } : state;
    case "openScan":
      return state.stage === "inside" && !state.scanning ? { ...state, scanning: true } : state;
    case "scan": {
      if (state.stage !== "inside") return state;
      const result = matchIdCard(action.card, action.records);
      if (result.kind === "match") return { stage: "inside", scanning: false, result, checkedIn: result.record.id };
      return { stage: "inside", scanning: false, result };
    }
    case "choose": {
      const result = state.result;
      if (state.stage !== "inside" || !result || result.kind === "match") return state;
      const pool = result.kind === "ambiguous" ? result.candidates : action.records;
      const record = pool.find((r) => r.id === action.recordId);
      if (!record) return state;
      return { stage: "inside", scanning: false, result: { kind: "match", record }, checkedIn: record.id };
    }
    case "detach": {
      if (state.result === undefined && state.checkedIn === undefined) return state;
      return { stage: state.stage, scanning: state.scanning };
    }
    case "visitReturnedIdle":
    case "reload":
      return INITIAL_CHECKIN;
  }
}

// ---------------------------------------------------------------- Begin with a checked-in record (4.17)

/** The record opened by check-in, if it is still in the list. */
export function checkedInRecord(state: CheckInState, records: readonly PatientRecord[]): PatientRecord | undefined {
  return state.checkedIn === undefined ? undefined : records.find((r) => r.id === state.checkedIn);
}

/**
 * Begin (Req 12.2, 12.5). Not accepted outside the clinic. With a checked-in record the visit starts with it
 * attached, so the key terms (2.9) are built from it; without one it starts with no record and the name
 * fallback (3.3) applies. The visit reducer does not know how the record was opened (Req 12.12).
 */
export function beginVisit(
  visit: Visit,
  checkIn: CheckInState,
  records: readonly PatientRecord[],
  start: { id: string; demo?: string },
): Visit {
  if (!beginAllowed(checkIn)) return visit;
  const record = checkedInRecord(checkIn, records);
  return reduceVisit(visit, { type: "start", ...start, ...(record ? { record } : {}) });
}
