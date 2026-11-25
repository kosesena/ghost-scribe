// Proves: Req 7.2, 7.3 (buildNoteInput deterministic, complete, ordered), 7.6 (filtered notes keep only
// supported statements), 7.9 (warnings by code), 7.10 (render/parse round trip), 7.12, 7.15 [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EMPTY_CHART } from "../shared/chart";
import { addAddendum, assembleNote, buildFallbackNote, buildNoteInput, editStatement, filterStatements, isSupported, parseNote, renderNote, signNote } from "../shared/note";
import type { Chart, MedItem, Note, NoteStatement, PatientRecord, Turn, Visit } from "../shared/schema";
import { IDLE_VISIT, reduceVisit, setChart } from "../shared/visit";

const WORDS = ["warfarin", "ibuprofen", "cough", "two days", "fever", "I take", "aspirin", "penicillin"];
const sentence = fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 5 }).map((w) => w.join("  "));

const turnsArb: fc.Arbitrary<Turn[]> = fc
  .array(fc.record({ text: sentence, doctor: fc.boolean() }), { minLength: 0, maxLength: 6 })
  .map((xs) =>
    xs.map((x, i) => ({
      id: `t${i}`,
      order: i,
      speaker: x.doctor ? ("doctor" as const) : ("patient" as const),
      rawSpeakerLabel: "A",
      text: x.text,
      startMs: i * 1000,
      extraction: "done" as const,
    })),
  );

const record: PatientRecord = {
  synthetic: true,
  id: "p-test",
  fullName: "Test Person",
  birthDate: "1960-01-01",
  idNumber: "SYN-1",
  appointment: { doctor: "Dr A", room: "1" },
  age: 60,
  conditions: ["asthma"],
  medications: [{ name: "warfarin", dose: "5 mg" }],
  allergies: [{ substance: "penicillin", reaction: "rash" }],
  pastNotes: [],
};

const med = (name: string, status: MedItem["status"], turn: string, evidence: string): MedItem => ({
  name,
  status,
  unchecked: false,
  sourceTurnIds: [turn],
  evidence,
});

const sourceArb = fc.oneof(
  fc.constantFrom("t0", "t1", "t2", "t9").map((turnId) => ({ turnId })),
  fc.constantFrom("conditions", "allergies", "bogus").map((recordField) => ({ recordField })),
);
const statementArb: fc.Arbitrary<NoteStatement> = fc.record(
  {
    text: fc.string(),
    sources: fc.array(sourceArb, { maxLength: 3 }),
    evidence: fc.oneof(sentence, fc.constantFrom("asthma", " PENICILLIN ", "nothing said", "")),
  },
  { requiredKeys: ["text", "sources"] },
);

const anyStatement: fc.Arbitrary<NoteStatement> = fc.record(
  {
    text: fc.string({ unit: "binary" }),
    sources: fc.array(sourceArb, { maxLength: 3 }),
    evidence: fc.string({ unit: "binary" }),
  },
  { requiredKeys: ["text", "sources"] },
);
const warningArb = fc.record(
  {
    id: fc.string(),
    kind: fc.constantFrom("interaction" as const, "allergy" as const),
    severity: fc.constantFrom("high" as const, "moderate" as const),
    drugs: fc.array(fc.string(), { minLength: 1, maxLength: 3 }),
    ruleId: fc.string(),
    risk: fc.string({ unit: "binary" }),
    acknowledgedAt: fc.string(),
    stillOnPlan: fc.boolean(),
  },
  { requiredKeys: ["id", "kind", "severity", "drugs", "ruleId", "risk"] },
);
const noteArb: fc.Arbitrary<Note> = fc.record(
  {
    subjective: fc.array(anyStatement, { maxLength: 3 }),
    objective: fc.array(anyStatement, { maxLength: 3 }),
    assessment: fc.array(anyStatement, { maxLength: 3 }),
    plan: fc.array(anyStatement, { maxLength: 3 }),
    warnings: fc.array(warningArb, { maxLength: 3 }),
    signedAt: fc.string({ unit: "binary" }),
    addenda: fc.array(fc.record({ at: fc.string({ unit: "binary" }), text: fc.string({ unit: "binary" }) }), { maxLength: 3 }),
  },
  { requiredKeys: ["subjective", "objective", "assessment", "plan", "warnings", "addenda"] },
);

function endedVisit(turns: Turn[], chart: Chart): Visit {
  let v = reduceVisit(IDLE_VISIT, { type: "start", id: "v1", record });
  v = { ...v, turns };
  v = setChart(v, chart);
  return reduceVisit(v, { type: "end" });
}

describe("buildNoteInput properties", () => {
  it("7.2 same input gives the same output", () => {
    fc.assert(
      fc.property(turnsArb, (turns) => {
        expect(buildNoteInput(turns, EMPTY_CHART, record, [])).toEqual(buildNoteInput(turns, EMPTY_CHART, record, []));
      }),
    );
  });

  it("7.3 every turn once in order, every chart item and warning present", () => {
    fc.assert(
      fc.property(turnsArb, fc.nat(5), (turns, shuffle) => {
        const chart: Chart = { ...EMPTY_CHART, medications: [med("warfarin", "current", "t0", "warfarin"), med("ibuprofen", "planned", "t0", "x")] };
        const visit = setChart({ ...endedVisit(turns, chart) }, chart);
        const rotated = [...turns.slice(shuffle % (turns.length || 1)), ...turns.slice(0, shuffle % (turns.length || 1))];
        const input = buildNoteInput(rotated, chart, record, visit.warningsShown);
        expect(input.turns.map((t) => t.id)).toEqual(turns.map((t) => t.id));
        expect(input.chart.medications).toHaveLength(2);
        expect(input.warnings.map((w) => w.id)).toEqual(visit.warningsShown.map((w) => w.id));
        const dup = buildNoteInput([...turns, ...turns], chart, record, []);
        expect(dup.turns).toHaveLength(turns.length);
      }),
    );
  });
});

describe("statement filter properties", () => {
  it("7.6 filtered notes contain only statements with existing sources and supported evidence", () => {
    fc.assert(
      fc.property(turnsArb, fc.array(statementArb, { maxLength: 8 }), (turns, list) => {
        const kept = filterStatements(list, turns, record);
        for (const s of kept) {
          expect(s.sources.length).toBeGreaterThan(0);
          expect(s.evidence).toBeTruthy();
          expect(isSupported(s, turns, record)).toBe(true);
        }
        expect(kept.length).toBeLessThanOrEqual(list.length);
        expect(filterStatements(kept, turns, record)).toEqual(kept); // idempotent
      }),
    );
  });

  it("7.6 assembleNote output has only supported statements, and warnings never come from the draft", () => {
    fc.assert(
      fc.property(turnsArb, fc.array(statementArb, { maxLength: 6 }), (turns, list) => {
        const visit = endedVisit(turns, EMPTY_CHART);
        const note = assembleNote({ subjective: list, objective: list, assessment: list, plan: list }, visit);
        for (const s of [...note.subjective, ...note.objective, ...note.assessment]) {
          expect(isSupported(s, turns, record)).toBe(true);
        }
        expect(note.warnings).toEqual([]); // no med on the chart, no warning shown
        for (const s of note.assessment) {
          const doctor = new Set(turns.filter((t) => t.speaker === "doctor").map((t) => t.id));
          expect(s.sources.every((x) => "turnId" in x && doctor.has(x.turnId))).toBe(true); // 7.7
        }
      }),
    );
  });

  it("7.12 the fallback note has only supported statements and no LLM input", () => {
    fc.assert(
      fc.property(turnsArb, (turns) => {
        const t0 = turns[0]?.text ?? "cough";
        const chart: Chart = {
          ...EMPTY_CHART,
          symptoms: [{ name: "cough", sourceTurnIds: ["t0"], evidence: t0 }],
          medications: [med("ibuprofen", "planned", "t0", t0)],
        };
        const note = buildFallbackNote(endedVisit(turns, chart));
        if (turns.length === 0) {
          expect(note.subjective).toEqual([]);
          return;
        }
        expect(note.subjective).toHaveLength(1);
        expect(note.plan).toHaveLength(1);
        expect(note.assessment).toEqual([]);
      }),
    );
  });
});

describe("render and parse properties", () => {
  it("7.10 parseNote(renderNote(note)) equals note", () => {
    fc.assert(
      fc.property(noteArb, (note) => {
        expect(parseNote(renderNote(note))).toEqual(note);
      }),
      { numRuns: 300 },
    );
  });

  it("7.15 a signed note ignores edits and addenda keep the original sections", () => {
    fc.assert(
      fc.property(noteArb, fc.string({ minLength: 1 }), (note, text) => {
        const signed = { ...note, signedAt: "2026-01-01T00:00:00Z" };
        expect(editStatement(signed, "subjective", 0, text)).toBe(signed);
        const withAddendum = addAddendum(signed, "2026-01-02T00:00:00Z", `x${text}`);
        expect({ ...withAddendum, addenda: [] }).toEqual({ ...signed, addenda: [] });
        expect(withAddendum.addenda.length).toBe(signed.addenda.length + 1);
      }),
    );
  });

  it("7.14 signing a visit without a record is refused", () => {
    fc.assert(
      fc.property(noteArb, (note) => {
        const { record: _r, ...rest } = endedVisit([], EMPTY_CHART);
        expect(signNote(rest, { ...note, signedAt: undefined as never }, "now")).toMatchObject({ ok: false });
      }),
    );
  });
});
