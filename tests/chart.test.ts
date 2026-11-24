// Proves: Req 4.7, 4.8, 4.9, 4.10, 4.16, 5.5, 5.6 (examples)
import { describe, expect, it } from "vitest";
import { EMPTY_CHART, filterPatch, mergeChart, normaliseMedications, removeItem, medicationKey } from "../shared/chart";
import type { Turn } from "../shared/schema";

const turn = (id: string, text: string): Turn => ({
  id,
  order: Number(id.slice(1)),
  speaker: "patient",
  rawSpeakerLabel: "A",
  text,
  startMs: 0,
  extraction: "pending",
});
const turns = [turn("t0", "I take Coumadin every day"), turn("t1", "The cough started two days ago")];

describe("filterPatch", () => {
  it("drops unknown turns and unsupported evidence and lists them", () => {
    const { patch, dropped } = filterPatch(
      {
        symptoms: [
          { name: "cough", sourceTurnIds: ["t1"], evidence: "Cough  STARTED" },
          { name: "fever", sourceTurnIds: ["t1"], evidence: "fever" },
          { name: "x", sourceTurnIds: ["t7"], evidence: "cough" },
        ],
      },
      turns,
    );
    expect(patch.symptoms?.map((s) => s.name)).toEqual(["cough"]);
    expect(dropped.map((d) => d.reason)).toEqual(["unsupported-evidence", "unknown-turn"]);
  });
});

describe("mergeChart", () => {
  it("keeps the latest duration and both sources", () => {
    const a = mergeChart(EMPTY_CHART, { symptoms: [{ name: "cough", duration: "2 days", sourceTurnIds: ["t1"], evidence: "cough" }] });
    const b = mergeChart(a, { symptoms: [{ name: "Cough", duration: "a week", sourceTurnIds: ["t3"], evidence: "cough" }] });
    expect(b.symptoms).toHaveLength(1);
    expect(b.symptoms[0]).toMatchObject({ duration: "a week", sourceTurnIds: ["t1", "t3"] });
  });

  it("keeps a stopped medication with status dropped and its sources", () => {
    const med = { name: "ibuprofen", unchecked: false, sourceTurnIds: ["t1"], evidence: "ibuprofen" };
    const a = mergeChart(EMPTY_CHART, { medications: [{ ...med, status: "planned" }] });
    const b = mergeChart(a, { medications: [{ ...med, status: "dropped", sourceTurnIds: ["t2"] }] });
    expect(b.medications).toHaveLength(1);
    expect(b.medications[0]).toMatchObject({ status: "dropped", sourceTurnIds: ["t1", "t2"] });
  });

  it("does not re-add a removed item", () => {
    const med = { name: "Coumadin", canonical: "warfarin", status: "current" as const, unchecked: false, sourceTurnIds: ["t0"], evidence: "coumadin" };
    const a = mergeChart(EMPTY_CHART, { medications: [med] });
    const removed = removeItem(a, medicationKey(med));
    expect(removed.medications).toEqual([]);
    expect(mergeChart(removed, { medications: [med] }).medications).toEqual([]);
  });
});

describe("normaliseMedications", () => {
  it("canonicalises brand names and flags unknown drugs", () => {
    const base = { status: "current" as const, unchecked: false, sourceTurnIds: ["t0"], evidence: "x" };
    const out = normaliseMedications({ medications: [{ ...base, name: "Coumadin" }, { ...base, name: "Zorbex" }] }).medications!;
    expect(out[0]).toMatchObject({ canonical: "warfarin", unchecked: false });
    expect(out[1]).toMatchObject({ name: "Zorbex", unchecked: true });
    expect(out[1]!.canonical).toBeUndefined();
  });
});
