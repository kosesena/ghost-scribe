// Proves: Req 4.7, 4.8 (filterPatch), 5.2, 5.3 (mergeChart idempotent, never removes), 5.4, 5.7 (one entry per
// key, unique sources, every item sourced), 4.11 (ordered queue) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  EMPTY_CHART,
  PatchQueue,
  filterPatch,
  mergeChart,
  medicationKey,
  normaliseMedications,
  normaliseText,
  symptomKey,
  vitalKey,
} from "../shared/chart";
import type { Chart, ChartPatch, Turn } from "../shared/schema";

const IDS = ["t0", "t1", "t2", "t3"];
const WORDS = ["Aspirin", "warfarin", "Cough", "two days", "fever", "ibuprofen", "I take", "Tylenol"];
const word = fc.constantFrom(...WORDS);
const idList = fc.uniqueArray(fc.constantFrom(...IDS, "t9"), { minLength: 1, maxLength: 3 });

const turnArb = (id: string, order: number): fc.Arbitrary<Turn> =>
  fc.array(word, { minLength: 1, maxLength: 5 }).map((ws) => ({
    id,
    order,
    speaker: "patient" as const,
    rawSpeakerLabel: "A",
    text: ws.join("  "),
    startMs: order * 1000,
    extraction: "pending" as const,
  }));
const turnsArb = fc.tuple(...IDS.map((id, i) => turnArb(id, i)));

const quote = fc.oneof(word, fc.constantFrom("nothing said", " ASPIRIN ", "i  take"));
const medArb = fc.record({
  name: fc.constantFrom("Aspirin", "aspirin", "Coumadin", "warfarin", "zorbex"),
  status: fc.constantFrom("current" as const, "planned" as const, "dropped" as const),
  unchecked: fc.boolean(),
  dose: fc.option(fc.constantFrom("5 mg", "10 mg"), { nil: undefined }),
  sourceTurnIds: idList,
  evidence: quote,
});
const symArb = fc.record({
  name: fc.constantFrom("cough", "Cough", "fever"),
  duration: fc.option(fc.constantFrom("2 days", "a week"), { nil: undefined }),
  sourceTurnIds: idList,
  evidence: quote,
});
const vitalArb = fc.record({
  kind: fc.constantFrom("temperature" as const, "hr" as const, "bp" as const),
  value: fc.constantFrom("38", "90", "120/80"),
  sourceTurnIds: idList,
  evidence: quote,
});
const patchArb: fc.Arbitrary<ChartPatch> = fc.record(
  {
    chiefComplaint: fc.record({ text: fc.constantFrom("cough", "fever"), sourceTurnIds: idList, evidence: quote }),
    symptoms: fc.array(symArb, { maxLength: 4 }),
    vitals: fc.array(vitalArb, { maxLength: 4 }),
    medications: fc.array(medArb, { maxLength: 4 }),
  },
  { requiredKeys: [] },
);
const patchesArb = fc.array(patchArb, { maxLength: 6 });

const fold = (patches: ChartPatch[], start: Chart = EMPTY_CHART) => patches.reduce(mergeChart, start);

const allItems = (c: Chart) => [
  ...(c.chiefComplaint ? [c.chiefComplaint] : []),
  ...c.symptoms,
  ...c.vitals,
  ...c.medications,
];
const keysOf = (c: Chart) => [
  ...c.symptoms.map(symptomKey),
  ...c.vitals.map(vitalKey),
  ...c.medications.map(medicationKey),
];

describe("filterPatch (Req 4.7, 4.8)", () => {
  it("keeps exactly the items with existing turn ids and a normalised substring of a cited turn", () => {
    fc.assert(
      fc.property(turnsArb, patchArb, (turns, patch) => {
        const known = new Map(turns.map((t) => [t.id, normaliseText(t.text)]));
        const supported = (i: { sourceTurnIds: string[]; evidence: string }) =>
          i.sourceTurnIds.every((id) => known.has(id)) &&
          i.sourceTurnIds.some((id) => known.get(id)!.includes(normaliseText(i.evidence)));
        const { patch: kept, dropped } = filterPatch(patch, turns);
        const items = [
          ...(patch.chiefComplaint ? [patch.chiefComplaint] : []),
          ...(patch.symptoms ?? []),
          ...(patch.vitals ?? []),
          ...(patch.medications ?? []),
        ];
        const keptItems = [
          ...(kept.chiefComplaint ? [kept.chiefComplaint] : []),
          ...(kept.symptoms ?? []),
          ...(kept.vitals ?? []),
          ...(kept.medications ?? []),
        ];
        expect(keptItems.every(supported)).toBe(true);
        expect(keptItems).toEqual(items.filter(supported));
        expect(keptItems.length + dropped.length).toBe(items.length);
      }),
    );
  });

  it("is idempotent", () => {
    fc.assert(
      fc.property(turnsArb, patchArb, (turns, patch) => {
        const once = filterPatch(patch, turns).patch;
        expect(filterPatch(once, turns).patch).toEqual(once);
      }),
    );
  });
});

describe("mergeChart (Req 5.2, 5.3)", () => {
  it("is idempotent", () => {
    fc.assert(
      fc.property(patchesArb, patchArb, (before, patch) => {
        const base = fold(before);
        const once = mergeChart(base, patch);
        expect(mergeChart(once, patch)).toEqual(once);
      }),
    );
  });

  it("never removes an item the patch does not mention", () => {
    fc.assert(
      fc.property(patchesArb, patchArb, (before, patch) => {
        const base = fold(before);
        const after = mergeChart(base, patch);
        const afterKeys = new Set(keysOf(after));
        for (const k of keysOf(base)) expect(afterKeys.has(k)).toBe(true);
        if (base.chiefComplaint) expect(after.chiefComplaint).toBeDefined();
      }),
    );
  });
});

describe("mergeChart keys and sources (Req 5.4, 5.7)", () => {
  it("keeps one entry per key with the unique union of sources, every item sourced", () => {
    fc.assert(
      fc.property(patchesArb, (patches) => {
        const chart = fold(patches);
        const keys = keysOf(chart);
        expect(new Set(keys).size).toBe(keys.length);
        for (const item of allItems(chart)) {
          expect(item.sourceTurnIds.length).toBeGreaterThan(0);
          expect(new Set(item.sourceTurnIds).size).toBe(item.sourceTurnIds.length);
        }
        const expected = new Map<string, Set<string>>();
        for (const p of patches) {
          const entries: [string, string[]][] = [
            ...(p.symptoms ?? []).map((s): [string, string[]] => [symptomKey(s), s.sourceTurnIds]),
            ...(p.vitals ?? []).map((v): [string, string[]] => [vitalKey(v), v.sourceTurnIds]),
            ...(p.medications ?? []).map((m): [string, string[]] => [medicationKey(m), m.sourceTurnIds]),
          ];
          for (const [k, ids] of entries) {
            const set = expected.get(k) ?? new Set<string>();
            ids.forEach((i) => set.add(i));
            expected.set(k, set);
          }
        }
        const actual = new Map<string, string[]>([
          ...chart.symptoms.map((s): [string, string[]] => [symptomKey(s), s.sourceTurnIds]),
          ...chart.vitals.map((v): [string, string[]] => [vitalKey(v), v.sourceTurnIds]),
          ...chart.medications.map((m): [string, string[]] => [medicationKey(m), m.sourceTurnIds]),
        ]);
        expect(new Set(actual.keys())).toEqual(new Set(expected.keys()));
        for (const [k, ids] of actual) expect(new Set(ids)).toEqual(expected.get(k));
      }),
    );
  });
});

describe("ordered patch application (Req 4.11)", () => {
  it("gives the same chart for any response timing", () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(patchArb, { nil: null }), { minLength: 1, maxLength: 6 }),
        fc.infiniteStream(fc.nat()),
        fc.boolean(),
        (patches, rand, dup) => {
          const expected = fold(patches.filter((p): p is ChartPatch => p !== null));
          const pool = patches.map((p, i) => ({ p, i }));
          const q = new PatchQueue();
          const it = rand[Symbol.iterator]();
          while (pool.length > 0) {
            const [{ p, i }] = pool.splice(it.next().value % pool.length, 1);
            q.settle(i, p);
            if (dup) q.settle(i, p);
          }
          expect(q.chart).toEqual(expected);
        },
      ),
    );
  });
});

describe("normaliseMedications (Req 4.9, 4.10)", () => {
  it("sets canonical for known drugs and marks others unchecked, keeping the written name", () => {
    fc.assert(
      fc.property(patchArb, (patch) => {
        const out = normaliseMedications(patch).medications ?? [];
        const input = patch.medications ?? [];
        expect(out.map((m) => m.name)).toEqual(input.map((m) => m.name));
        for (const m of out) expect(m.unchecked).toBe(m.canonical === undefined);
      }),
    );
  });
});
