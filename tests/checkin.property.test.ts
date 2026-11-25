// Proves: Req 12.8 (matcher), 12.7 (greeting), 12.2 (stage), 12.1 and 1.7 (check-in never changes a visit) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  INITIAL_CHECKIN,
  beginAllowed,
  beginVisit,
  buildGreeting,
  matchIdCard,
  reduceCheckIn,
  type CheckInAction,
} from "../shared/checkin";
import type { CheckInState, IdCard, PatientRecord, Visit } from "../shared/schema";
import { IDLE_VISIT, LEGAL_TRANSITIONS, reduceVisit } from "../shared/visit";

const IDS = ["SYN-1", "SYN-2", "SYN-3"];
const NAMES = ["Maria Lindqvist", "Tomas Okafor", "Priya Nandakumar"];
const DATES = ["1959-01-10", "1981-01-15", "1992-02-20"];

const recordsArb: fc.Arbitrary<PatientRecord[]> = fc
  .uniqueArray(
    fc.record({
      id: fc.string({ minLength: 1, maxLength: 4 }),
      idNumber: fc.constantFrom(...IDS),
      fullName: fc.constantFrom(...NAMES),
      birthDate: fc.constantFrom(...DATES),
      doctor: fc.string({ minLength: 1, maxLength: 12 }),
      room: fc.string({ minLength: 1, maxLength: 8 }),
    }),
    { maxLength: 6, selector: (r) => r.id },
  )
  .map((rs) =>
    rs.map((r) => ({
      synthetic: true as const, id: r.id, fullName: r.fullName, birthDate: r.birthDate, idNumber: r.idNumber,
      appointment: { doctor: r.doctor, room: r.room }, age: 40, conditions: [], medications: [], allergies: [], pastNotes: [],
    })),
  );

const cardArb: fc.Arbitrary<IdCard> = fc.record({
  synthetic: fc.constant(true as const),
  label: fc.constant("card"),
  idNumber: fc.constantFrom(...IDS, "SYN-9"),
  fullName: fc.constantFrom(...NAMES, "Alex Morgan").chain((n) => fc.constantFrom(n, n.toUpperCase(), `  ${n} `, `Dr. ${n}`)),
  birthDate: fc.constantFrom(...DATES, "2001-01-01"),
});

const norm = (s: string) => s.toLowerCase().replace(/^dr\.\s*/, "").trim().replace(/\s+/g, " ");
const ids = (rs: PatientRecord[]) => rs.map((r) => r.id).sort();

describe("matchIdCard properties", () => {
  it("12.8 all and only the matching records, by the stated order of rules, independent of record order", () => {
    fc.assert(
      fc.property(recordsArb, cardArb, fc.integer(), (records, card, seed) => {
        const byId = records.filter((r) => r.idNumber === card.idNumber);
        const byName = records.filter((r) => norm(r.fullName) === norm(card.fullName) && r.birthDate === card.birthDate);
        const expected = byId.length > 0 ? byId : byName;
        const result = matchIdCard(card, records);
        const got = result.kind === "match" ? [result.record] : result.kind === "ambiguous" ? result.candidates : [];
        expect(got.map((r) => r.id)).toEqual(ids(expected));
        expect(result.kind).toBe(expected.length === 0 ? "none" : expected.length === 1 ? "match" : "ambiguous");
        if (result.kind === "ambiguous") expect(result.candidates.length).toBeGreaterThanOrEqual(2);
        // order of the records list does not matter
        const shuffled = [...records].sort((a, b) => ((a.id.charCodeAt(0) * 31 + seed) % 7) - ((b.id.charCodeAt(0) * 31 + seed) % 7));
        expect(matchIdCard(card, shuffled)).toEqual(result);
        // a different birth date never matches by name
        if (byId.length === 0) {
          const moved = matchIdCard({ ...card, birthDate: "2002-02-02" }, records);
          expect(moved.kind).toBe("none");
        }
      }),
    );
  });

  it("12.8 an exact ID returns that record whatever the name and birth date", () => {
    fc.assert(
      fc.property(recordsArb.filter((rs) => rs.length > 0), cardArb, fc.nat(), (records, card, pick) => {
        const target = records[pick % records.length]!;
        const unique = records.filter((r) => r.idNumber === target.idNumber).length === 1;
        fc.pre(unique);
        expect(matchIdCard({ ...card, idNumber: target.idNumber }, records)).toEqual({ kind: "match", record: target });
      }),
    );
  });
});

describe("buildGreeting properties", () => {
  it("12.7 the match line holds full name, doctor and room exactly, and is deterministic", () => {
    fc.assert(
      fc.property(recordsArb.filter((rs) => rs.length > 0), (records) => {
        for (const record of records) {
          const state = { result: { kind: "match" as const, record } };
          const line = buildGreeting(state);
          expect(line).toContain(record.fullName);
          expect(line).toContain(record.appointment.doctor);
          expect(line).toContain(record.appointment.room);
          expect(buildGreeting(structuredClone(state))).toBe(line);
        }
      }),
    );
  });
});

// ------------------------------------------------------------ 4.15 and 4.16: stage and visit

type Step = { kind: "visit"; action: "start" | "end" | "sign" | "discard" } | { kind: "checkin"; action: CheckInAction };

const stepArb = (records: PatientRecord[], card: IdCard): fc.Arbitrary<Step> =>
  fc.oneof(
    fc.constantFrom("start", "end", "sign", "discard").map((action) => ({ kind: "visit" as const, action })),
    fc.constantFrom<CheckInAction>(
      { type: "enter" },
      { type: "openScan" },
      { type: "scan", card, records },
      { type: "detach" },
      { type: "visitReturnedIdle" },
      { type: "reload" },
    ).map((action) => ({ kind: "checkin" as const, action })),
    fc.nat().map((n) => ({
      kind: "checkin" as const,
      action: { type: "choose" as const, recordId: records[n % Math.max(records.length, 1)]?.id ?? "none", records },
    })),
  );

describe("check-in with the visit state machine", () => {
  it("12.2, 12.1, 1.7 any sequence: Begin only inside, stage moves only on its two edges, visit moves only legally, check-in never touches a running visit", () => {
    fc.assert(
      fc.property(
        recordsArb,
        cardArb,
        fc.nat(),
        fc.array(fc.nat(), { maxLength: 40 }),
        (records, card, _s, picks) => {
          const arb = stepArb(records, card);
          const steps = picks.map((n) => fc.sample(arb, { seed: n, numRuns: 1 })[0]!);
          let visit: Visit = IDLE_VISIT;
          let ci: CheckInState = INITIAL_CHECKIN;
          let n = 0;
          for (const step of steps) {
            const beforeVisit = visit;
            const beforeCi = ci;
            if (step.kind === "checkin") {
              ci = reduceCheckIn(ci, step.action);
              expect(visit).toBe(beforeVisit); // 12.1: no check-in action changes the visit
              if (ci.checkedIn !== undefined && ci.checkedIn !== beforeCi.checkedIn) {
                expect(["scan", "choose"]).toContain(step.action.type);
                expect(records.some((r) => r.id === ci.checkedIn)).toBe(true);
              }
              if (ci.stage !== beforeCi.stage) {
                if (beforeCi.stage === "outside") expect(step.action.type).toBe("enter");
                else expect(["visitReturnedIdle", "reload"]).toContain(step.action.type);
              }
            } else if (step.action === "start") {
              visit = beginVisit(visit, ci, records, { id: `v${++n}` });
              if (visit !== beforeVisit) {
                expect(beginAllowed(beforeCi)).toBe(true); // Begin accepted only in inside
                expect(beforeVisit.state).toBe("idle");
              }
              if (!beginAllowed(ci)) expect(visit).toBe(beforeVisit);
            } else {
              visit = reduceVisit(visit, { type: step.action });
              if (visit.state === "idle" && beforeVisit.state === "ended") ci = reduceCheckIn(ci, { type: "visitReturnedIdle" });
            }
            if (visit.state !== beforeVisit.state) {
              expect(LEGAL_TRANSITIONS.some(([f, t]) => f === beforeVisit.state && t === visit.state)).toBe(true);
            }
          }
        },
      ),
    );
  });

  it("12.5 Begin attaches exactly the checked-in record, or none without a check-in", () => {
    fc.assert(
      fc.property(recordsArb, cardArb, (records, card) => {
        const inside = reduceCheckIn(INITIAL_CHECKIN, { type: "enter" });
        const ci = reduceCheckIn(inside, { type: "scan", card, records });
        const v = beginVisit(IDLE_VISIT, ci, records, { id: "v" });
        expect(v.state).toBe("listening");
        expect(v.record?.id).toBe(ci.checkedIn);
      }),
    );
  });
});
