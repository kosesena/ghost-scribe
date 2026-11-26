// Visit store: the single source of truth for the screen (design section 4; Req 5.10, 6.9, 12.1).
// Framework-free: a state object, `getState`, `update` and `subscribe`, so React can read it with
// `useSyncExternalStore` (task 9.1) and tests can read it directly. Every change goes through a pure
// function of `shared/`; this file holds no domain rule. Warnings are derived by `shared/visit.ts` only.
import { checkedInRecord, INITIAL_CHECKIN } from "../../shared/checkin";
import type { DroppedItem } from "../../shared/chart";
import type { CheckInState, IdCard, Note, PatientRecord, Turn, Visit, Warning } from "../../shared/schema";
import { EMPTY_TURNS, type TurnsState } from "../../shared/turns";
import { deriveWarnings, IDLE_VISIT, type AttachState } from "../../shared/visit";
import type { StreamStatus } from "../stream";

export type NoteStatus = "idle" | "generating" | "ready" | "fallback" | "chart";

export interface AppState {
  /** The visit. `visit.turns` always mirrors `turns.turns`. */
  visit: Visit;
  /** Turn reducer state: the live partial line and the swap flag (Req 2.5, 2.7). */
  turns: TurnsState;
  /** Check-in lives beside the visit, never inside it (Req 12.1). */
  checkIn: CheckInState;
  /** All synthetic records from GET /api/patients. */
  records: PatientRecord[];
  /** Cards from GET /api/idcards; empty when that failed (Req 12.9). */
  idCards: IdCard[];
  /** Why the records failed to load: the visit is refused (Req 3.10). */
  recordsError?: string;
  /** Why the cards failed to load: Scan ID card is hidden, Begin still works (Req 12.9). */
  idCardsError?: string;
  /** "Which patient?" choice after an ambiguous name (Req 3.4). */
  choices?: PatientRecord[];
  connection: StreamStatus | "idle";
  /** One-line error for the screen (token failure, wrong model, mic denied, reconnect lost). */
  error?: string;
  /** Items the filter dropped, for the debug panel (Req 4.7, 4.8). */
  dropped: DroppedItem[];
  /** Key terms now in use; the set used for any reconnect (Req 3.7). */
  keyTerms: string[];
  noteStatus: NoteStatus;
  noteError?: string;
}

export const INITIAL_STATE: AppState = {
  visit: IDLE_VISIT,
  turns: EMPTY_TURNS,
  checkIn: INITIAL_CHECKIN,
  records: [],
  idCards: [],
  connection: "idle",
  dropped: [],
  keyTerms: [],
  noteStatus: "idle",
};

export interface Store {
  getState(): AppState;
  /** Replace the state with `fn(state)`. Listeners run only when the result is a new object. */
  update(fn: (s: AppState) => AppState): void;
  subscribe(listener: () => void): () => void;
}

export function createStore(initial: AppState = INITIAL_STATE): Store {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    update(fn) {
      const next = fn(state);
      if (next === state) return;
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

// ---------------------------------------------------------------- pure state changes

/** Put a new visit in the state and keep `turns` in step with it. */
export function withVisit(s: AppState, visit: Visit): AppState {
  return visit === s.visit ? s : { ...s, visit };
}

/** New turn state; `visit.turns` follows it. */
export function withTurns(s: AppState, turns: TurnsState): AppState {
  if (turns === s.turns) return s;
  return { ...s, turns, visit: turns.turns === s.visit.turns ? s.visit : { ...s.visit, turns: turns.turns } };
}

export function setExtraction(s: AppState, id: string, status: Turn["extraction"]): AppState {
  if (!s.turns.turns.some((t) => t.id === id && t.extraction !== status)) return s;
  return withTurns(s, {
    ...s.turns,
    turns: s.turns.turns.map((t) => (t.id === id ? { ...t, extraction: status } : t)),
  });
}

export function setNote(s: AppState, note: Note | undefined): AppState {
  const { note: _old, ...rest } = s.visit;
  return { ...s, visit: note ? { ...rest, note } : rest };
}

// ---------------------------------------------------------------- selectors

/** Warnings shown now: always `checkMedications` of the current list (Req 6.9). */
export function selectWarnings(s: AppState): Warning[] {
  return deriveWarnings(s.visit);
}

/**
 * The record on screen: the visit's record while a visit runs, else the one opened by check-in
 * (record panel and profile card, Req 12.5).
 */
export function selectRecord(s: AppState): PatientRecord | undefined {
  return s.visit.state === "idle" ? checkedInRecord(s.checkIn, s.records) : s.visit.record;
}

export function selectAttach(s: AppState): AttachState {
  return { ...(s.visit.record ? { record: s.visit.record } : {}), ...(s.choices ? { choices: s.choices } : {}) };
}

/** Turns still being extracted: shown as "updating" (Req 4.12). */
export function selectUpdating(s: AppState): Turn[] {
  return s.turns.turns.filter((t) => t.extraction === "pending");
}
