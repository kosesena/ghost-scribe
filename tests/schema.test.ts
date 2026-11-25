import { describe, expect, it } from "vitest";
import { ChartPatchSchema, ChartSchema, NoteSchema, VisitSchema, WarningSchema, PatientRecordSchema, TurnSchema, IdCardSchema } from "../shared/schema";

const ev = { sourceTurnIds: ["t0"], evidence: "headache" };

describe("schemas", () => {
  it("Proves 4.1: a chart with all sections parses", () => {
    const chart = {
      chiefComplaint: { text: "headache", ...ev },
      symptoms: [{ name: "headache", duration: "3 days", ...ev }],
      vitals: [{ kind: "temperature", value: "38.5 C", ...ev }],
      medications: [{ name: "ibuprofen", status: "planned", unchecked: false, ...ev }],
      removed: [],
    };
    expect(ChartSchema.safeParse(chart).success).toBe(true);
  });

  it("Proves 4.6: a chart item without evidence is rejected", () => {
    const patch = { symptoms: [{ name: "fever", sourceTurnIds: ["t0"] }] };
    expect(ChartPatchSchema.safeParse(patch).success).toBe(false);
  });

  it("Proves 4.6: a chart item with no source turn is rejected", () => {
    const patch = { symptoms: [{ name: "fever", sourceTurnIds: [], evidence: "fever" }] };
    expect(ChartPatchSchema.safeParse(patch).success).toBe(false);
  });

  it("Proves 3.1: a turn needs a known speaker", () => {
    const turn = { id: "t0", order: 0, speaker: "nurse", rawSpeakerLabel: "A", text: "hi", startMs: 0, extraction: "pending" };
    expect(TurnSchema.safeParse(turn).success).toBe(false);
  });

  it("Proves 9.12: a record must carry synthetic true", () => {
    const rec = { synthetic: false, id: "x", fullName: "A B", age: 1, conditions: [], medications: [], allergies: [], pastNotes: [] };
    expect(PatientRecordSchema.safeParse(rec).success).toBe(false);
  });

  it("Proves 7.5: a note statement may cite a turn or a record field, nothing else", () => {
    const base = { objective: [], assessment: [], plan: [], warnings: [], addenda: [] };
    const ok = { ...base, subjective: [{ text: "Headache", sources: [{ turnId: "t1" }, { recordField: "allergies" }] }] };
    const bad = { ...base, subjective: [{ text: "Headache", sources: [{ other: 1 }] }] };
    expect(NoteSchema.safeParse(ok).success).toBe(true);
    expect(NoteSchema.safeParse(bad).success).toBe(false);
  });

  it("Proves 4.1: an empty idle visit and a warning parse", () => {
    const chart = { symptoms: [], vitals: [], medications: [], removed: [] };
    expect(VisitSchema.safeParse({ id: "v1", state: "idle", turns: [], chart, acknowledgements: {}, warningsShown: [] }).success).toBe(true);
    const w = { id: "w1", kind: "interaction", severity: "high", drugs: ["warfarin", "ibuprofen"], ruleId: "r1", risk: "Bleeding risk" };
    expect(WarningSchema.safeParse(w).success).toBe(true);
  });

  const rec = {
    synthetic: true, id: "x", fullName: "A B", birthDate: "1980-01-01", idNumber: "SYN-1",
    appointment: { doctor: "Dr. A", room: "Room 1" }, age: 1, conditions: [], medications: [], allergies: [], pastNotes: [],
  };

  it("Proves 12.4: a record needs a SYN- ID number, an ISO birth date and an appointment", () => {
    expect(PatientRecordSchema.safeParse(rec).success).toBe(true);
    expect(PatientRecordSchema.safeParse({ ...rec, idNumber: "12345" }).success).toBe(false);
    expect(PatientRecordSchema.safeParse({ ...rec, birthDate: "14 March 1980" }).success).toBe(false);
    expect(PatientRecordSchema.safeParse({ ...rec, appointment: { doctor: "Dr. A" } }).success).toBe(false);
  });

  it("Proves 12.4: an ID card needs synthetic true, a SYN- number and an ISO birth date", () => {
    const card = { synthetic: true, label: "L", idNumber: "SYN-1", fullName: "A B", birthDate: "1980-01-01" };
    expect(IdCardSchema.safeParse(card).success).toBe(true);
    expect(IdCardSchema.safeParse({ ...card, synthetic: false }).success).toBe(false);
    expect(IdCardSchema.safeParse({ ...card, idNumber: "ID-1" }).success).toBe(false);
    expect(IdCardSchema.safeParse({ ...card, birthDate: "1980-1-1" }).success).toBe(false);
  });
});
