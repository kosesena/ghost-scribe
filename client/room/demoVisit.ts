// STATIC DEMO FIXTURE (placeholder). Stands in for the store, pipeline and stream until phases 3 to 9.
// Replaced when the real visit state arrives; delete this file then. All data is synthetic.
import record from "../../data/patients/p1-maria-lindqvist.json";
import { checkMedications } from "../../shared/check";
import { PatientRecordSchema, type Chart, type Turn, type Visit, type Warning } from "../../shared/schema";
import type { PartialTurn } from "./viewModel";

export const demoRecord = PatientRecordSchema.parse(record);

const turn = (n: number, speaker: Turn["speaker"], text: string): Turn => ({
  id: `t${n}`,
  order: n,
  speaker,
  rawSpeakerLabel: speaker === "doctor" ? "Speaker 0" : "Speaker 1",
  text,
  startMs: n * 6000,
  extraction: "done",
});

export const demoTurns: Turn[] = [
  turn(1, "doctor", "Good morning, Maria. What brings you in today?"),
  turn(2, "patient", "My right knee has ached for about a week. I was thinking of taking ibuprofen for it."),
  turn(3, "doctor", "You are still on your warfarin, five milligrams a day?"),
  turn(4, "patient", "Yes, every morning. I have not missed a dose."),
  turn(5, "doctor", "Let me check your blood pressure. It is 134 over 82 today."),
];

export const demoChart: Chart = {
  chiefComplaint: { text: "Right knee pain for one week", sourceTurnIds: ["t2"], evidence: "My right knee has ached for about a week." },
  symptoms: [{ name: "Knee pain", duration: "1 week", sourceTurnIds: ["t2"], evidence: "ached for about a week" }],
  vitals: [{ kind: "bp", value: "134/82", sourceTurnIds: ["t5"], evidence: "134 over 82" }],
  medications: [
    { name: "warfarin", canonical: "warfarin", dose: "5 mg daily", status: "current", unchecked: false, sourceTurnIds: ["t3", "t4"], evidence: "warfarin, five milligrams a day" },
    { name: "ibuprofen", canonical: "ibuprofen", status: "planned", unchecked: false, sourceTurnIds: ["t2"], evidence: "thinking of taking ibuprofen" },
  ],
  removed: [],
};

/** Warfarin + ibuprofen (rule R01, high) from the real checkMedications, not hand-written. */
export const demoWarnings: Warning[] = checkMedications(
  demoChart.medications.map((m) => m.name),
  demoRecord.allergies,
);

/** A turn still being spoken, so the live shot shows a partial bubble. */
export const demoPartial: PartialTurn = { speaker: "patient", text: "No, nothing else hurts, just the knee when I" };

export type DemoState = Visit["state"];

export interface DemoVisitData {
  visit: Visit;
  warnings: Warning[];
  partial?: PartialTurn;
}

const emptyChart: Chart = { symptoms: [], vitals: [], medications: [], removed: [] };

export function demoVisitAt(state: DemoState): DemoVisitData {
  if (state === "idle") {
    return { visit: { id: "demo-idle", state, turns: [], chart: emptyChart, acknowledgements: {}, warningsShown: [] }, warnings: [] };
  }
  const visit: Visit = {
    id: "demo-1",
    state,
    demo: "Visit 1: Maria Lindqvist",
    record: demoRecord,
    turns: demoTurns,
    chart: demoChart,
    acknowledgements: {},
    warningsShown: demoWarnings,
  };
  return state === "listening" ? { visit, warnings: demoWarnings, partial: demoPartial } : { visit, warnings: demoWarnings };
}
