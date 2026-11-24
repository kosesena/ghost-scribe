// Proves: Req 1.2, 1.3, 1.6, 1.7 (state machine), 2.5 to 2.8 (turn reducer), 2.9 (key terms),
// 3.3 to 3.6 (matchPatients), 3.3 to 3.5 (attach), 3.7, 6.9 to 6.11 (derived warnings), 5.6 (dropped skipped)
import path from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMPTY_CHART } from "../shared/chart";
import { matchPatients } from "../shared/names";
import { PatientRecordSchema, type Chart, type MedItem, type PatientRecord } from "../shared/schema";
import { DEFAULT_KEY_TERMS, EMPTY_TURNS, buildKeyTerms, reduceTurns, type IncomingTurn } from "../shared/turns";
import {
  IDLE_VISIT,
  acknowledgeWarning,
  attachFromTurn,
  choosePatient,
  deriveWarnings,
  reduceVisit,
  setChart,
  setRecord,
} from "../shared/visit";

const dir = path.resolve(__dirname, "../data/patients");
const records: PatientRecord[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => PatientRecordSchema.parse(JSON.parse(readFileSync(path.join(dir, f), "utf8"))));
const maria = records.find((r) => r.id.startsWith("p1"))!;
const tomas = records.find((r) => r.id.startsWith("p2"))!;

const med = (name: string, status: MedItem["status"] = "current"): MedItem => ({
  name,
  canonical: name,
  status,
  unchecked: false,
  sourceTurnIds: ["t0"],
  evidence: name,
});
const chartWith = (...meds: MedItem[]): Chart => ({ ...EMPTY_CHART, medications: meds });

describe("visit state machine", () => {
  it("1.2 starts listening with an empty chart and transcript", () => {
    const v = reduceVisit(IDLE_VISIT, { type: "start", id: "v1" });
    expect(v.state).toBe("listening");
    expect(v.turns).toEqual([]);
    expect(v.chart).toEqual(EMPTY_CHART);
  });
  it("1.6 a second start keeps the running visit", () => {
    const v = reduceVisit(IDLE_VISIT, { type: "start", id: "v1" });
    expect(reduceVisit(v, { type: "start", id: "v2" })).toBe(v);
    const ended = reduceVisit(v, { type: "end" });
    expect(reduceVisit(ended, { type: "start", id: "v2" })).toBe(ended);
  });
  it("1.7 follows idle, listening, ended, signed, and discards ended to idle", () => {
    const v = reduceVisit(IDLE_VISIT, { type: "start", id: "v1" });
    expect(reduceVisit(v, { type: "sign" })).toBe(v);
    expect(reduceVisit(v, { type: "discard" })).toBe(v);
    const ended = reduceVisit(v, { type: "end" });
    expect(reduceVisit(ended, { type: "sign" }).state).toBe("signed");
    expect(reduceVisit(ended, { type: "discard" }).state).toBe("idle");
  });
  it("1.7 a signed visit has no further transition", () => {
    const s = reduceVisit(reduceVisit(reduceVisit(IDLE_VISIT, { type: "start", id: "v" }), { type: "end" }), { type: "sign" });
    for (const a of [{ type: "end" }, { type: "sign" }, { type: "discard" }, { type: "start", id: "x" }] as const) {
      expect(reduceVisit(s, a)).toBe(s);
    }
  });
});

describe("turn reducer", () => {
  const t = (order: number, label: string, text = "hi"): IncomingTurn => ({
    id: `t${order}`,
    order,
    rawSpeakerLabel: label,
    text,
    startMs: order * 1000,
  });
  it("2.8 keeps one copy and the order", () => {
    let s = EMPTY_TURNS;
    for (const turn of [t(1, "B"), t(0, "A"), t(1, "B"), t(0, "A")]) s = reduceTurns(s, { type: "final", turn });
    expect(s.turns.map((x) => x.id)).toEqual(["t0", "t1"]);
  });
  it("2.5 a partial replaces the earlier partial and a final clears it", () => {
    let s = reduceTurns(EMPTY_TURNS, { type: "partial", turn: t(0, "A", "he") });
    s = reduceTurns(s, { type: "partial", turn: t(0, "A", "hello") });
    expect(s.partial?.text).toBe("hello");
    s = reduceTurns(s, { type: "final", turn: t(0, "A", "hello there") });
    expect(s.partial).toBeUndefined();
    expect(reduceTurns(s, { type: "partial", turn: t(0, "A", "late") }).partial).toBeUndefined();
  });
  it("2.7 first speaker is the doctor and swap relabels past turns", () => {
    let s = EMPTY_TURNS;
    for (const turn of [t(0, "B"), t(1, "A")]) s = reduceTurns(s, { type: "final", turn });
    expect(s.turns.map((x) => x.speaker)).toEqual(["doctor", "patient"]);
    s = reduceTurns(s, { type: "swap" });
    expect(s.turns.map((x) => x.speaker)).toEqual(["patient", "doctor"]);
  });
  it("2.7 a late first turn takes the doctor role regardless of arrival", () => {
    let s = EMPTY_TURNS;
    for (const turn of [t(1, "A"), t(0, "B")]) s = reduceTurns(s, { type: "final", turn });
    expect(s.turns.map((x) => x.speaker)).toEqual(["doctor", "patient"]);
  });
});

describe("key terms", () => {
  it("2.9 uses the record's medications and allergies", () => {
    expect(buildKeyTerms(maria)).toEqual(["warfarin", "lisinopril", "penicillin"]);
  });
  it("2.9 falls back to the default drug list without a record", () => {
    expect(buildKeyTerms()).toEqual(DEFAULT_KEY_TERMS);
    expect(DEFAULT_KEY_TERMS).toContain("warfarin");
  });
  it("2.9 drops long and duplicate terms", () => {
    const r = {
      medications: [{ name: "Aspirin", dose: "x" }, { name: "x".repeat(51), dose: "x" }],
      allergies: [{ substance: "aspirin ", reaction: "x" }],
    };
    expect(buildKeyTerms(r)).toEqual(["Aspirin"]);
  });
});

describe("matchPatients", () => {
  it("3.3 matches a full name or a unique first or last name", () => {
    expect(matchPatients("This is Maria Lindqvist", records)).toMatchObject({ kind: "match", patient: { id: maria.id } });
    expect(matchPatients("hello, I'm Okafor", records)).toMatchObject({ kind: "match", patient: { id: tomas.id } });
  });
  it("3.6 ignores case, titles and punctuation", () => {
    expect(matchPatients("MR. TOMAS, okafor!", records)).toMatchObject({ kind: "match", patient: { id: tomas.id } });
    expect(matchPatients("Dr Henrik", records)).toMatchObject({ kind: "match" });
  });
  it("3.6 tolerates one character for names of 6 or more characters only", () => {
    expect(matchPatients("Lindqvest", records).kind).toBe("match");
    expect(matchPatients("Marja", records).kind).toBe("none"); // Maria has 5 characters
    expect(matchPatients("Lindqvast and", records).kind).toBe("match");
    expect(matchPatients("Lindqvaat", records).kind).toBe("none"); // two characters off
  });
  it("3.4 a shared surname is ambiguous, a full name resolves it", () => {
    const two = [
      { id: "a", fullName: "Anna Berg" },
      { id: "b", fullName: "Karl Berg" },
    ];
    expect(matchPatients("Mr Berg", two)).toEqual({ kind: "ambiguous", candidates: two });
    expect(matchPatients("Karl Berg", two)).toMatchObject({ kind: "match", patient: { id: "b" } });
  });
  it("3.3 text without a name gives none", () => {
    expect(matchPatients("I have a headache and a fever", records).kind).toBe("none");
    expect(matchPatients("", records).kind).toBe("none");
  });
});

describe("attach record", () => {
  it("3.3 first match opens, 3.5 later matches are ignored", () => {
    const s1 = attachFromTurn({}, "Hello Maria Lindqvist", records);
    expect(s1.record?.id).toBe(maria.id);
    expect(attachFromTurn(s1, "and Tomas Okafor", records)).toBe(s1);
  });
  it("3.4 an ambiguous name opens nothing and lists the choices", () => {
    const two = [{ ...maria, id: "a", fullName: "Anna Berg" }, { ...maria, id: "b", fullName: "Karl Berg" }];
    const s = attachFromTurn({}, "Mr Berg", two);
    expect(s.record).toBeUndefined();
    expect(s.choices?.map((c) => c.id)).toEqual(["a", "b"]);
  });
  it("3.5 the doctor can change the patient", () => {
    const s = choosePatient(attachFromTurn({}, "Maria", records), tomas);
    expect(s.record?.id).toBe(tomas.id);
  });
  it("3.3 a record opened by check-in counts as attached", () => {
    const s = { record: maria };
    expect(attachFromTurn(s, "Tomas Okafor", records)).toBe(s);
  });
});

describe("derived warnings", () => {
  const started = (record?: PatientRecord) => reduceVisit(IDLE_VISIT, { type: "start", id: "v", ...(record ? { record } : {}) });
  it("6.9 a new interacting medication produces a warning, dropping it clears it", () => {
    let v = setRecord(started(), maria);
    expect(deriveWarnings(v).map((w) => w.ruleId)).toEqual([]);
    v = setChart(v, chartWith(med("ibuprofen")));
    expect(deriveWarnings(v).length).toBeGreaterThan(0);
    v = setChart(v, chartWith(med("ibuprofen", "dropped")));
    expect(deriveWarnings(v)).toEqual([]);
  });
  it("5.6 a dropped medication never triggers a warning or an allergy warning", () => {
    const v = setChart(started(maria), chartWith(med("amoxicillin", "dropped")));
    expect(deriveWarnings(v)).toEqual([]);
    expect(setChart(started(maria), chartWith(med("amoxicillin"))).warningsShown.some((w) => w.kind === "allergy")).toBe(true);
  });
  it("3.7 a record opening at start is checked at once", () => {
    const v = setChart(started(maria), chartWith(med("aspirin")));
    expect(v.warningsShown.length).toBeGreaterThan(0);
  });
  it("6.11 acknowledgement stays while the cause remains and the history keeps it", () => {
    let v = setChart(started(maria), chartWith(med("ibuprofen")));
    const id = deriveWarnings(v)[0]!.id;
    v = acknowledgeWarning(v, id, "2026-01-01T10:00:00Z");
    v = setChart(v, chartWith(med("ibuprofen"), med("loratadine")));
    expect(deriveWarnings(v).find((w) => w.id === id)?.acknowledgedAt).toBe("2026-01-01T10:00:00Z");
    expect(acknowledgeWarning(v, id, "later")).toBe(v);
    v = setChart(v, EMPTY_CHART);
    expect(v.acknowledgements).toEqual({});
    expect(v.warningsShown.find((w) => w.id === id)?.acknowledgedAt).toBe("2026-01-01T10:00:00Z");
    v = setChart(v, chartWith(med("ibuprofen")));
    expect(deriveWarnings(v).find((w) => w.id === id)?.acknowledgedAt).toBeUndefined();
    expect(v.warningsShown.filter((w) => w.id === id)).toHaveLength(1);
  });
  it("6.11 only a warning that is shown can be acknowledged", () => {
    const v = started(maria);
    expect(acknowledgeWarning(v, "nope", "x")).toBe(v);
  });
});
