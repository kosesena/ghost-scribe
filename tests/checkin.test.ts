import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  INITIAL_CHECKIN,
  beginAllowed,
  beginVisit,
  buildGreeting,
  matchIdCard,
  reduceCheckIn,
  CHOICE_LINE,
  WELCOME_LINE,
} from "../shared/checkin";
import type { IdCard, PatientRecord } from "../shared/schema";
import { buildKeyTerms } from "../shared/turns";
import { IDLE_VISIT, attachFromTurn } from "../shared/visit";

function rec(id: string, fullName: string, idNumber: string, birthDate: string): PatientRecord {
  return {
    synthetic: true, id, fullName, birthDate, idNumber, appointment: { doctor: "Dr. A", room: "Room 1" }, age: 40,
    conditions: [], medications: [{ name: "warfarin", dose: "5 mg" }], allergies: [{ substance: "penicillin", reaction: "rash" }], pastNotes: [],
  };
}
const A = rec("a", "Maria Lindqvist", "SYN-1", "1959-01-10");
const B = rec("b", "Tomas Okafor", "SYN-2", "1981-01-15");
const card = (idNumber: string, fullName: string, birthDate: string): IdCard => ({ synthetic: true, label: "c", idNumber, fullName, birthDate });

describe("matchIdCard", () => {
  it("Proves 12.8: match by ID number", () => {
    expect(matchIdCard(card("SYN-1", "Maria Lindqvist", "1959-01-10"), [B, A])).toEqual({ kind: "match", record: A });
  });
  it("Proves 12.8: the ID number wins over a conflicting name", () => {
    expect(matchIdCard(card("SYN-1", "Tomas Okafor", "1981-01-15"), [A, B])).toEqual({ kind: "match", record: A });
  });
  it("Proves 12.8: fallback by normalised name and exact birth date", () => {
    expect(matchIdCard(card("SYN-9", "  DR. maria  lindqvist", "1959-01-10"), [A, B])).toEqual({ kind: "match", record: A });
  });
  it("Proves 12.8: a wrong birth date gives none", () => {
    expect(matchIdCard(card("SYN-9", "Maria Lindqvist", "1959-01-11"), [A, B])).toEqual({ kind: "none" });
  });
  it("Proves 12.8: an off-by-one ID number gives none, with no tolerance for typing errors", () => {
    expect(matchIdCard(card("SYN-10", "Nobody Here", "2000-01-01"), [A, B])).toEqual({ kind: "none" });
    expect(matchIdCard(card("syn-1", "Nobody Here", "2000-01-01"), [A, B])).toEqual({ kind: "none" });
    expect(matchIdCard(card("SYN-9", "Maria Lindqvst", "1959-01-10"), [A, B])).toEqual({ kind: "none" });
  });
  it("Proves 12.8: two records with the same ID number are ambiguous, sorted by record id", () => {
    const twin = rec("c", "Other Person", "SYN-1", "1990-01-01");
    expect(matchIdCard(card("SYN-1", "X Y", "2000-01-01"), [twin, A])).toEqual({ kind: "ambiguous", candidates: [A, twin] });
  });
  it("Proves 12.8: two records with the same name and birth date are ambiguous", () => {
    const twin = rec("c", "Maria Lindqvist", "SYN-3", "1959-01-10");
    expect(matchIdCard(card("SYN-9", "Maria Lindqvist", "1959-01-10"), [twin, A]).kind).toBe("ambiguous");
  });
});

describe("greeting, stage and begin", () => {
  it("Proves 12.7: fixed templates", () => {
    expect(buildGreeting({})).toBe(WELCOME_LINE);
    expect(buildGreeting({ result: { kind: "none" } })).toBe(CHOICE_LINE);
    expect(buildGreeting({ result: { kind: "match", record: A } })).toBe("Welcome, Maria Lindqvist. Dr. A, Room 1.");
  });

  it("Proves 12.7: nothing in shared/checkin.ts imports a network or LLM client", () => {
    const src = readFileSync(path.resolve(__dirname, "../shared/checkin.ts"), "utf8");
    const imports = [...src.matchAll(/^import .* from "(.+)";/gm)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["./names", "./schema", "./visit"]);
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/fetch\(|WebSocket|XMLHttpRequest|llm|node:http|node:net/i);
  });

  it("Proves 12.2: Enter, scan, detach and return to idle", () => {
    let s = reduceCheckIn(INITIAL_CHECKIN, { type: "scan", card: card("SYN-1", "A", "2000-01-01"), records: [A] });
    expect(s).toBe(INITIAL_CHECKIN); // no scan outside
    s = reduceCheckIn(INITIAL_CHECKIN, { type: "enter" });
    expect(beginAllowed(s)).toBe(true);
    s = reduceCheckIn(s, { type: "scan", card: card("SYN-1", "A", "2000-01-01"), records: [A] });
    expect(s.checkedIn).toBe("a");
    expect(reduceCheckIn(s, { type: "detach" })).toEqual({ stage: "inside", scanning: false });
    expect(reduceCheckIn(s, { type: "visitReturnedIdle" })).toEqual(INITIAL_CHECKIN);
  });

  it("Proves 12.5: a choice sets checkedIn, from the candidates or from all records for none", () => {
    let s = reduceCheckIn(reduceCheckIn(INITIAL_CHECKIN, { type: "enter" }), { type: "scan", card: card("SYN-9", "Z Z", "2000-01-01"), records: [A, B] });
    expect(s.result).toEqual({ kind: "none" });
    expect(s.checkedIn).toBeUndefined();
    expect(reduceCheckIn(s, { type: "choose", recordId: "zzz", records: [A, B] })).toBe(s);
    s = reduceCheckIn(s, { type: "choose", recordId: "b", records: [A, B] });
    expect(s.checkedIn).toBe("b");
    expect(buildGreeting(s)).toContain("Tomas Okafor");
  });

  it("Proves 12.5, 3.5, 2.9: Begin attaches the checked-in record, key terms come from it, later name matches are ignored", () => {
    const inside = reduceCheckIn(reduceCheckIn(INITIAL_CHECKIN, { type: "enter" }), { type: "scan", card: card("SYN-1", "A", "2000-01-01"), records: [A, B] });
    const v = beginVisit(IDLE_VISIT, inside, [A, B], { id: "v1" });
    expect(v.state).toBe("listening");
    expect(v.record).toEqual(A);
    expect(buildKeyTerms(v.record)).toEqual(buildKeyTerms(A));
    expect(attachFromTurn({ record: v.record }, "Tomas Okafor", [A, B]).record).toEqual(A);
  });

  it("Proves 12.2: Begin from outside starts nothing", () => {
    expect(beginVisit(IDLE_VISIT, INITIAL_CHECKIN, [A], { id: "v1" })).toBe(IDLE_VISIT);
  });

  it("Proves 12.5, 3.3: without a check-in the visit has no record and the name fallback attaches one", () => {
    const inside = reduceCheckIn(INITIAL_CHECKIN, { type: "enter" });
    const v = beginVisit(IDLE_VISIT, inside, [A, B], { id: "v1" });
    expect(v.state).toBe("listening");
    expect(v.record).toBeUndefined();
    expect(attachFromTurn({}, "I am Tomas Okafor", [A, B]).record).toEqual(B);
  });
});
