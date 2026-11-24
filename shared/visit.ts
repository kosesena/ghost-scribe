// Visit core: state machine (Req 1.2, 1.3, 1.6, 1.7), attach-record logic (Req 3.3 to 3.5) and derived
// warnings (Req 3.7, 6.9 to 6.11). Pure: no I/O, no LLM call. Warnings come from checkMedications only.
import { EMPTY_CHART } from "./chart";
import { checkMedications } from "./check";
import { matchPatients } from "./names";
import type { Chart, PatientRecord, Visit, Warning } from "./schema";

// ---------------------------------------------------------------- state machine (4.1)

export const IDLE_VISIT: Visit = {
  id: "",
  state: "idle",
  turns: [],
  chart: EMPTY_CHART,
  acknowledgements: {},
  warningsShown: [],
};

export type VisitAction =
  | { type: "start"; id: string; demo?: string; record?: PatientRecord }
  | { type: "end" }
  | { type: "sign" }
  | { type: "discard" };

/** The only legal moves (Req 1.7): idle to listening, listening to ended, ended to signed, ended to idle. */
export const LEGAL_TRANSITIONS: ReadonlyArray<readonly [Visit["state"], Visit["state"]]> = [
  ["idle", "listening"],
  ["listening", "ended"],
  ["ended", "signed"],
  ["ended", "idle"],
];

/** Begin is accepted only while no visit exists (Req 1.2, 1.3, 1.6). */
export function canStart(visit: Visit): boolean {
  return visit.state === "idle";
}

/**
 * An action that is not legal in the current state returns the same visit object unchanged, so a second
 * Begin keeps the running visit (Req 1.6).
 */
export function reduceVisit(visit: Visit, action: VisitAction): Visit {
  switch (action.type) {
    case "start": {
      if (!canStart(visit)) return visit;
      const started: Visit = {
        id: action.id,
        state: "listening",
        ...(action.demo !== undefined ? { demo: action.demo } : {}),
        ...(action.record ? { record: action.record } : {}),
        turns: [],
        chart: EMPTY_CHART,
        acknowledgements: {},
        warningsShown: [],
      };
      return syncWarnings(started); // a checked-in record is checked at once (Req 3.7)
    }
    case "end":
      return visit.state === "listening" ? { ...visit, state: "ended" } : visit;
    case "sign":
      return visit.state === "ended" ? { ...visit, state: "signed" } : visit;
    case "discard":
      return visit.state === "ended" ? IDLE_VISIT : visit;
  }
}

// ---------------------------------------------------------------- attach record (4.9)

export interface AttachState {
  record?: PatientRecord;
  /** "Which patient?" choice shown after an ambiguous name (Req 3.4). */
  choices?: PatientRecord[];
}

/**
 * Run the name matcher on a final turn. Only the first single match opens a record; once a record is attached,
 * by check-in or by name, later matches are ignored (Req 3.3, 3.5). Several matches open nothing and offer a choice.
 */
export function attachFromTurn(state: AttachState, text: string, patients: readonly PatientRecord[]): AttachState {
  if (state.record) return state;
  const found = matchPatients(text, patients);
  if (found.kind === "match") return { record: found.patient };
  if (found.kind === "ambiguous") return { choices: found.candidates };
  return state;
}

/** The doctor picks a patient from the choice, or changes the patient with the control (Req 3.4, 3.5). */
export function choosePatient(_state: AttachState, record: PatientRecord): AttachState {
  return { record };
}

// ---------------------------------------------------------------- derived warnings (4.10)

type WarningInput = Pick<Visit, "chart" | "record" | "acknowledgements">;

/**
 * Medication names for the check: the record's current medications plus the chart's current and planned ones.
 * Chart medications with status "dropped" are skipped (Req 5.6, 6.6).
 */
export function medicationsToCheck(chart: Chart, record?: PatientRecord): string[] {
  return [
    ...(record?.medications.map((m) => m.name) ?? []),
    ...chart.medications.filter((m) => m.status !== "dropped").map((m) => m.canonical ?? m.name),
  ];
}

/** The warnings now shown: `checkMedications` of the current list, with acknowledgement times (Req 6.9, 6.11). */
export function deriveWarnings(visit: WarningInput): Warning[] {
  const warnings = checkMedications(medicationsToCheck(visit.chart, visit.record), visit.record?.allergies ?? []);
  return warnings.map((w) => {
    const at = visit.acknowledgements[w.id];
    return at === undefined ? w : { ...w, acknowledgedAt: at };
  });
}

/**
 * Call after every chart or record change. Keeps acknowledgements only for warnings whose cause remains, and
 * adds each new warning to the history `warningsShown` once (Req 6.9 to 6.11, 7.9).
 */
export function syncWarnings(visit: Visit): Visit {
  const current = deriveWarnings(visit);
  const ids = new Set(current.map((w) => w.id));
  const acknowledgements = Object.fromEntries(Object.entries(visit.acknowledgements).filter(([id]) => ids.has(id)));
  const known = new Set(visit.warningsShown.map((w) => w.id));
  const added = current.filter((w) => !known.has(w.id));
  const same =
    added.length === 0 && Object.keys(acknowledgements).length === Object.keys(visit.acknowledgements).length;
  if (same) return visit;
  return { ...visit, acknowledgements, warningsShown: [...visit.warningsShown, ...added] };
}

/** Doctor acknowledges a warning that is shown now; the first time is kept (Req 6.11). */
export function acknowledgeWarning(visit: Visit, id: string, at: string): Visit {
  if (visit.acknowledgements[id] !== undefined) return visit;
  if (!deriveWarnings(visit).some((w) => w.id === id)) return visit;
  const synced = syncWarnings(visit);
  return {
    ...synced,
    acknowledgements: { ...synced.acknowledgements, [id]: at },
    warningsShown: synced.warningsShown.map((w) => (w.id === id ? { ...w, acknowledgedAt: at } : w)),
  };
}

/** Replace the chart and re-run the check (Req 6.9). */
export function setChart(visit: Visit, chart: Chart): Visit {
  return syncWarnings({ ...visit, chart });
}

/** Attach or change the record and re-run the check (Req 3.7). */
export function setRecord(visit: Visit, record: PatientRecord | undefined): Visit {
  const { record: _old, ...rest } = visit;
  return syncWarnings(record ? { ...rest, record } : rest);
}
