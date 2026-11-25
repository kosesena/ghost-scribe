// Proves: Req 7.5, 7.7, 7.8, 7.9, 7.12, 7.14, 7.15, 7.16, 7.17
import { describe, expect, it } from "vitest";
import { EMPTY_CHART } from "../shared/chart";
import { addAddendum, addToPastNotes, assembleNote, buildFallbackNote, parseNote, renderNote, signNote } from "../shared/note";
import type { Chart, PatientRecord, Turn, Visit } from "../shared/schema";
import { IDLE_VISIT, acknowledgeWarning, reduceVisit, setChart } from "../shared/visit";

const turn = (id: string, order: number, speaker: Turn["speaker"], text: string): Turn => ({
  id,
  order,
  speaker,
  rawSpeakerLabel: "A",
  text,
  startMs: order,
  extraction: "done",
});
const record: PatientRecord = {
  synthetic: true,
  id: "p1",
  fullName: "Test Person",
  birthDate: "1960-01-01",
  idNumber: "SYN-1",
  appointment: { doctor: "Dr A", room: "1" },
  age: 60,
  conditions: [],
  medications: [{ name: "warfarin", dose: "5 mg" }],
  allergies: [],
  pastNotes: [],
};
const turns = [
  turn("t0", 0, "patient", "I have a cough for two days"),
  turn("t1", 1, "doctor", "Take ibuprofen 400 mg for the pain"),
  turn("t2", 2, "doctor", "Come back in a week"),
];
const chart: Chart = {
  ...EMPTY_CHART,
  chiefComplaint: { text: "cough", sourceTurnIds: ["t0"], evidence: "a cough" },
  symptoms: [{ name: "cough", duration: "two days", sourceTurnIds: ["t0"], evidence: "cough for two days" }],
  medications: [
    { name: "ibuprofen", dose: "400 mg", status: "planned", unchecked: false, sourceTurnIds: ["t1"], evidence: "ibuprofen 400 mg" },
  ],
};

function ended(): Visit {
  let v = reduceVisit(IDLE_VISIT, { type: "start", id: "v1", record });
  v = setChart({ ...v, turns }, chart);
  return reduceVisit(v, { type: "end" });
}

describe("note core", () => {
  it("7.9 warnings come from the rule table with acknowledgement and plan status", () => {
    let v = ended();
    expect(v.warningsShown.length).toBeGreaterThan(0);
    v = acknowledgeWarning(v, v.warningsShown[0]!.id, "2026-01-01T10:00:00Z");
    const note = assembleNote({ subjective: [], objective: [], assessment: [], plan: [] }, v);
    expect(note.warnings[0]).toMatchObject({ acknowledgedAt: "2026-01-01T10:00:00Z", stillOnPlan: true });
  });

  it("7.7 and 7.8 assessment 'not stated', plan from chart, unsupported or patient-sourced statements dropped", () => {
    const v = ended();
    const draft = {
      subjective: [{ text: "Cough", sources: [{ turnId: "t0" }], evidence: "cough" }],
      objective: [],
      assessment: [{ text: "Patient says cough", sources: [{ turnId: "t0" }], evidence: "cough" }],
      plan: [
        { text: "Follow up in a week", sources: [{ turnId: "t2" }], evidence: "come back in a week" },
        { text: "Invented", sources: [{ turnId: "t2" }], evidence: "surgery" },
      ],
    };
    const note = assembleNote(draft, v);
    expect(note.assessment).toEqual([]);
    expect(renderNote(note)).toContain("## Assessment\nNot stated.");
    expect(note.plan.map((s) => s.text)).toEqual(["ibuprofen 400 mg (planned)", "Follow up in a week"]);
  });

  it("7.12 fallback note is built without an LLM", () => {
    const note = buildFallbackNote(ended());
    expect(note.subjective.map((s) => s.text)).toEqual(["Chief complaint: cough", "cough (two days)"]);
    expect(parseNote(renderNote(note))).toEqual(note);
  });

  it("7.14 to 7.17 signing, addendum, past notes", () => {
    const v = ended();
    const note = buildFallbackNote(v);
    const { record: _r, ...noRecord } = v;
    expect(signNote(noRecord, note, "t")).toEqual({ ok: false, reason: "no-record" });
    const res = signNote(v, note, "2026-02-03T09:00:00Z");
    if (!res.ok) throw new Error("expected ok");
    expect(res.entry).toMatchObject({ patientId: "p1", visitId: "v1" });
    const signed = res.entry.note;
    expect(signNote(v, signed, "x")).toEqual({ ok: false, reason: "already-signed" });
    const amended = addAddendum(signed, "2026-02-04T09:00:00Z", "Correction");
    expect(amended.subjective).toBe(signed.subjective);
    expect(amended.addenda).toHaveLength(1);
    const updated = addToPastNotes(record, amended);
    expect(updated.pastNotes).toHaveLength(1);
    expect(updated.pastNotes[0]!.date).toBe("2026-02-03");
    expect(addToPastNotes(updated, amended)).toBe(updated);
  });
});
