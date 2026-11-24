// Proves: Req 2.8 (turn reducer idempotent and ordered for any delivery order with duplicates) [PBT],
// 2.7 (speaker mapping independent of delivery order), 2.9 (key terms bounds) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  EMPTY_TURNS,
  MAX_KEY_TERMS,
  MAX_KEY_TERM_LENGTH,
  buildKeyTerms,
  reduceTurns,
  type IncomingTurn,
  type TurnsState,
} from "../shared/turns";

const incoming = (order: number, label: string): IncomingTurn => ({
  id: `t${order}`,
  order,
  rawSpeakerLabel: label,
  text: `turn ${order}`,
  startMs: order * 1000,
});

/** Base turns 0..n-1 with fixed labels, then a delivery that contains every turn at least once, in any order. */
const deliveryArb = fc
  .tuple(fc.integer({ min: 1, max: 8 }), fc.array(fc.constantFrom("A", "B"), { minLength: 8, maxLength: 8 }))
  .chain(([n, labels]) => {
    const base = Array.from({ length: n }, (_, i) => incoming(i, labels[i]!));
    return fc
      .tuple(fc.shuffledSubarray(base, { minLength: n, maxLength: n }), fc.array(fc.constantFrom(...base), { maxLength: 10 }))
      .chain(([all, dups]) => fc.shuffledSubarray([...all, ...dups], { minLength: n + dups.length, maxLength: n + dups.length }))
      .map((delivery) => ({ base, delivery }));
  });

const run = (turns: IncomingTurn[], from: TurnsState = EMPTY_TURNS): TurnsState =>
  turns.reduce((s, turn) => reduceTurns(s, { type: "final", turn }), from);

describe("turn reducer properties", () => {
  it("2.8 any delivery order with duplicates gives the same ordered transcript", () => {
    fc.assert(
      fc.property(deliveryArb, ({ base, delivery }) => {
        const s = run(delivery);
        expect(s).toEqual(run(base));
        expect(s.turns.map((t) => t.order)).toEqual(base.map((t) => t.order));
        expect(new Set(s.turns.map((t) => t.id)).size).toBe(s.turns.length);
      }),
    );
  });

  it("2.8 delivering everything again changes nothing", () => {
    fc.assert(
      fc.property(deliveryArb, ({ delivery }) => {
        const once = run(delivery);
        expect(run(delivery, once)).toEqual(once);
      }),
    );
  });

  it("2.7 the lowest-order speaker is the doctor, whatever the delivery order", () => {
    fc.assert(
      fc.property(deliveryArb, ({ base, delivery }) => {
        const s = run(delivery);
        const first = base[0]!.rawSpeakerLabel;
        for (const t of s.turns) expect(t.speaker).toBe(t.rawSpeakerLabel === first ? "doctor" : "patient");
      }),
    );
  });
});

describe("key terms properties", () => {
  const text = fc.oneof(fc.string({ maxLength: 70 }), fc.constantFrom("Aspirin", "aspirin ", "WARFARIN", "warfarin"));
  const recordArb = fc.record({
    medications: fc.array(text.map((name) => ({ name, dose: "x" })), { maxLength: 150 }),
    allergies: fc.array(text.map((substance) => ({ substance, reaction: "x" })), { maxLength: 150 }),
  });

  it("2.9 no duplicates, at most 100 terms, none over 50 characters, none empty", () => {
    fc.assert(
      fc.property(fc.option(recordArb, { nil: undefined }), (record) => {
        const terms = buildKeyTerms(record);
        expect(terms.length).toBeLessThanOrEqual(MAX_KEY_TERMS);
        expect(new Set(terms.map((t) => t.toLowerCase())).size).toBe(terms.length);
        for (const t of terms) {
          expect(t.length).toBeLessThanOrEqual(MAX_KEY_TERM_LENGTH);
          expect(t).not.toBe("");
        }
      }),
    );
  });

  it("2.9 every short record medication and allergy is present when there is room", () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,20}$/), { maxLength: 40 }), (names) => {
        const terms = buildKeyTerms({ medications: names.map((name) => ({ name, dose: "x" })), allergies: [] });
        expect(new Set(terms)).toEqual(new Set(names));
      }),
    );
  });
});
