// Proves: Req 6.3 (deterministic), 6.4 (symmetric), 6.5 (order-independent),
// 6.6 (pairs complete and precise vs a naive reference), 6.7 (allergy classes complete and precise) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkMedications } from "../shared/check";
import { DRUGS } from "../shared/drugs";
import { ALLERGY_CLASSES, RULES } from "../shared/rules";

const brandOrGeneric = DRUGS.flatMap((d) => [d.canonical, ...d.aliases]);
const medName = fc.oneof(
  { arbitrary: fc.constantFrom(...brandOrGeneric), weight: 6 },
  { arbitrary: fc.constantFrom("zzzdrug", "mystery pill", "Vitamin Q"), weight: 1 },
);
const casing = fc.constantFrom<(s: string) => string>((s) => s, (s) => s.toUpperCase(), (s) => ` ${s.toLowerCase()} `);
const medList = fc.array(fc.tuple(medName, casing).map(([n, f]) => f(n)), { maxLength: 8 });

const allergyPool = [
  ...ALLERGY_CLASSES.flatMap((c) => [c.id, c.label, ...c.aliases, ...c.members]),
  ...DRUGS.map((d) => d.canonical),
  "latex",
  "Shellfish",
];
const allergyList = fc.array(fc.constantFrom(...allergyPool), { maxLength: 4 });

// ---- naive reference, written without using the production helpers ----
const canonicalOf = new Map<string, string>();
for (const d of DRUGS) for (const n of [d.canonical, ...d.aliases]) {
  const k = n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!canonicalOf.has(k)) canonicalOf.set(k, d.canonical);
}
const canon = (s: string) => canonicalOf.get(s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());

function inSide(drug: string, side: string): boolean {
  const entry = DRUGS.find((d) => d.canonical === drug)!;
  return entry.canonical === side || entry.classes.includes(side);
}

function referencePairs(meds: string[]): Set<string> {
  const known = meds.map(canon).filter((x): x is string => x !== undefined);
  const out = new Set<string>();
  for (const x of known) for (const y of known) {
    if (x === y) continue;
    for (const r of RULES) {
      if (inSide(x, r.a) && inSide(y, r.b)) out.add(`${r.id}:${[x, y].sort().join("+")}`);
    }
  }
  return out;
}

function referenceAllergyMeds(meds: string[], allergies: string[]): Set<string> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const known = new Set(meds.map(canon).filter((x): x is string => x !== undefined));
  const flagged = new Set<string>();
  for (const med of known) {
    for (const al of allergies) {
      const alCanon = canon(al);
      let matchedClass = false;
      for (const c of ALLERGY_CLASSES) {
        const names = [c.id, c.label, ...c.aliases].map(norm);
        if (names.includes(norm(al)) || (alCanon !== undefined && c.members.includes(alCanon))) {
          matchedClass = true;
          if (c.members.includes(med)) flagged.add(med);
        }
      }
      if (!matchedClass && alCanon === med) flagged.add(med);
    }
  }
  return flagged;
}

const pairIds = (meds: string[]) => checkMedications(meds, []).map((w) => w.id);

describe("checkMedications properties", () => {
  it("is deterministic (Req 6.3)", () => {
    fc.assert(
      fc.property(medList, allergyList, (m, a) => {
        expect(checkMedications(m, a)).toEqual(checkMedications([...m], [...a]));
      }),
    );
  });

  it("is symmetric in any pair (Req 6.4)", () => {
    fc.assert(
      fc.property(medName, medName, (x, y) => {
        expect(checkMedications([x, y], [])).toEqual(checkMedications([y, x], []));
      }),
    );
  });

  it("is independent of medication and allergy order (Req 6.5)", () => {
    fc.assert(
      fc.property(
        fc.tuple(medList, allergyList).chain(([m, a]) =>
          fc.tuple(fc.constant(m), fc.constant(a), fc.shuffledSubarray(m, { minLength: m.length, maxLength: m.length }), fc.shuffledSubarray(a, { minLength: a.length, maxLength: a.length })),
        ),
        ([m, a, m2, a2]) => {
          expect(checkMedications(m2, a2)).toEqual(checkMedications(m, a));
        },
      ),
    );
  });

  it("reports exactly the pairs a naive reference finds (Req 6.6)", () => {
    fc.assert(
      fc.property(medList, (m) => {
        expect(new Set(pairIds(m))).toEqual(referencePairs(m));
      }),
    );
  });

  it("reports allergy warnings for exactly the reference medications (Req 6.7)", () => {
    fc.assert(
      fc.property(medList, allergyList, (m, a) => {
        const got = new Set(checkMedications(m, a).filter((w) => w.kind === "allergy").map((w) => w.drugs[0]!));
        expect(got).toEqual(referenceAllergyMeds(m, a));
      }),
    );
  });

  it("never warns about allergies when none are recorded, and never twice for one medication and class", () => {
    fc.assert(
      fc.property(medList, allergyList, (m, a) => {
        expect(checkMedications(m, []).filter((w) => w.kind === "allergy")).toEqual([]);
        const ids = checkMedications(m, a).map((w) => w.id);
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });
});
