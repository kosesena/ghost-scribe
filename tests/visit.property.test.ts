// Proves: Req 1.7 (random action sequences never produce an illegal transition) [PBT], 1.6,
// 6.9 (shown warnings always equal checkMedications of the current list) [PBT], 6.11, 5.6
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EMPTY_CHART } from "../shared/chart";
import { checkMedications } from "../shared/check";
import type { Chart, MedItem, PatientRecord, Visit } from "../shared/schema";
import {
  IDLE_VISIT,
  LEGAL_TRANSITIONS,
  acknowledgeWarning,
  deriveWarnings,
  reduceVisit,
  setChart,
  setRecord,
  type VisitAction,
} from "../shared/visit";

const actionArb: fc.Arbitrary<VisitAction> = fc.oneof(
  fc.string({ minLength: 1, maxLength: 4 }).map((id) => ({ type: "start" as const, id })),
  fc.constant({ type: "end" as const }),
  fc.constant({ type: "sign" as const }),
  fc.constant({ type: "discard" as const }),
);

describe("visit state machine properties", () => {
  it("1.7 no action sequence produces a transition outside the legal four", () => {
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 40 }), (actions) => {
        let v: Visit = IDLE_VISIT;
        for (const a of actions) {
          const next = reduceVisit(v, a);
          if (next.state === v.state) {
            expect(next).toBe(v); // an illegal action changes nothing (1.6)
          } else {
            expect(LEGAL_TRANSITIONS.some(([from, to]) => from === v.state && to === next.state)).toBe(true);
          }
          v = next;
        }
      }),
    );
  });

  it("1.6 a start never replaces a visit that is not idle", () => {
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 20 }), (actions) => {
        let v: Visit = IDLE_VISIT;
        for (const a of actions) {
          const next = reduceVisit(v, a);
          if (a.type === "start" && v.state !== "idle") expect(next).toBe(v);
          v = next;
        }
      }),
    );
  });
});

// ------------------------------------------------------------ 4.11

const NAMES = ["warfarin", "aspirin", "ibuprofen", "naproxen", "sertraline", "tramadol", "amoxicillin", "loratadine", "mystery-drug"];
const medArb: fc.Arbitrary<MedItem> = fc
  .record({ name: fc.constantFrom(...NAMES), status: fc.constantFrom("current", "planned", "dropped") as fc.Arbitrary<MedItem["status"]> })
  .map(({ name, status }) => ({ name, status, unchecked: name === "mystery-drug", sourceTurnIds: ["t0"], evidence: name }));
const chartArb: fc.Arbitrary<Chart> = fc
  .uniqueArray(medArb, { maxLength: 6, selector: (m) => m.name })
  .map((medications) => ({ ...EMPTY_CHART, medications }));

const recordArb: fc.Arbitrary<PatientRecord | undefined> = fc.option(
  fc.record({
    meds: fc.subarray(NAMES, { maxLength: 3 }),
    allergies: fc.subarray(["penicillin", "sulfonamides", "nsaids", "aspirin"], { maxLength: 2 }),
  }).map(({ meds, allergies }) => ({
    synthetic: true as const,
    id: "p",
    fullName: "Pat Test",
    birthDate: "1976-01-01",
    idNumber: "SYN-0000",
    appointment: { doctor: "Dr. Test", room: "Room 1" },
    age: 50,
    conditions: [],
    medications: meds.map((name) => ({ name, dose: "1" })),
    allergies: allergies.map((substance) => ({ substance, reaction: "rash" })),
    pastNotes: [],
  })),
  { nil: undefined },
);

type Edit = { kind: "chart"; chart: Chart } | { kind: "record"; record: PatientRecord | undefined } | { kind: "ack"; pick: number };
const editArb: fc.Arbitrary<Edit> = fc.oneof(
  chartArb.map((chart) => ({ kind: "chart" as const, chart })),
  recordArb.map((record) => ({ kind: "record" as const, record })),
  fc.nat().map((pick) => ({ kind: "ack" as const, pick })),
);

/** Reference: the combined list written out by hand (Req 6.6, 5.6). */
function reference(v: Visit) {
  const meds = [
    ...(v.record?.medications.map((m) => m.name) ?? []),
    ...v.chart.medications.filter((m) => m.status === "current" || m.status === "planned").map((m) => m.name),
  ];
  return checkMedications(meds, v.record?.allergies.map((a) => a.substance) ?? []);
}

describe("derived warnings properties", () => {
  it("6.9 shown warnings equal checkMedications of the current list after any edit sequence", () => {
    fc.assert(
      fc.property(fc.array(editArb, { maxLength: 15 }), (edits) => {
        let v = reduceVisit(IDLE_VISIT, { type: "start", id: "v" });
        let clock = 0;
        for (const e of edits) {
          if (e.kind === "chart") v = setChart(v, e.chart);
          else if (e.kind === "record") v = setRecord(v, e.record);
          else {
            const shown = deriveWarnings(v);
            if (shown.length > 0) v = acknowledgeWarning(v, shown[e.pick % shown.length]!.id, `t${++clock}`);
          }
          const shown = deriveWarnings(v);
          expect(shown.map(({ acknowledgedAt: _a, ...w }) => w)).toEqual(reference(v));
          // dropped medications are skipped: removing them from the chart changes nothing (Req 5.6)
          const live = { ...v.chart, medications: v.chart.medications.filter((m) => m.status !== "dropped") };
          expect(deriveWarnings({ ...v, chart: live })).toEqual(shown);
          // acknowledgements exist only for shown warnings; history has one entry per id and covers all shown
          const ids = new Set(shown.map((w) => w.id));
          for (const id of Object.keys(v.acknowledgements)) expect(ids.has(id)).toBe(true);
          const hist = v.warningsShown.map((w) => w.id);
          expect(new Set(hist).size).toBe(hist.length);
          for (const id of ids) expect(hist).toContain(id);
        }
      }),
    );
  });

  it("6.9 checking the same list again changes nothing (idempotent sync)", () => {
    fc.assert(
      fc.property(chartArb, recordArb, (chart, record) => {
        const v = setChart(setRecord(reduceVisit(IDLE_VISIT, { type: "start", id: "v" }), record), chart);
        expect(setChart(v, chart)).toEqual(v);
      }),
    );
  });
});
