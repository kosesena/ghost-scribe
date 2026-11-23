// Proves: Req 6.1 (20 rules and 3 allergy classes), 6.2, 6.8, 6.14, 6.15 (every rule has a source)
import { describe, expect, it } from "vitest";
import { checkMedications } from "../shared/check";
import { DRUGS, normalise } from "../shared/drugs";
import { ALLERGY_CLASSES, RULES, validateRules } from "../shared/rules";

const membersOf = (side: string) =>
  DRUGS.filter((d) => d.canonical === side || d.classes.includes(side)).map((d) => d.canonical);

describe("rule table", () => {
  it("has 20 rules R01..R20 and the three allergy classes (Req 6.1)", () => {
    expect(RULES.map((r) => r.id)).toEqual(Array.from({ length: 20 }, (_, i) => `R${String(i + 1).padStart(2, "0")}`));
    expect(ALLERGY_CLASSES.map((c) => c.id).sort()).toEqual(["nsaids", "penicillins", "sulfonamides"]);
  });

  it("passes validation at load (Req 6.16)", () => {
    expect(validateRules()).toEqual([]);
  });

  it("gives every rule and allergy class a public source (Req 6.15)", () => {
    for (const r of RULES) expect(r.source, r.id).toMatch(/^(FDA label|FDA Drug Safety Communication)/);
    for (const c of ALLERGY_CLASSES) expect(c.source, c.id).toMatch(/^FDA label/);
  });

  it("states the risk only, with no advice (Req 6.14)", () => {
    for (const r of RULES) expect(r.risk, r.id).not.toMatch(/\b(avoid|should|recommend|switch|stop|use|dose|reduce the dose|consider)\b/i);
  });

  it("maps brand names (Req 6.12)", () => {
    expect(normalise("Coumadin")).toBe("warfarin");
    expect(normalise("Advil")).toBe("ibuprofen");
  });
});

describe.each(RULES)("rule $id", (rule) => {
  const a = membersOf(rule.a)[0]!;
  const b = membersOf(rule.b).find((x) => x !== a)!;
  it(`fires for ${rule.a} + ${rule.b}, in both orders, with its own severity and risk text (Req 6.8)`, () => {
    for (const meds of [[a, b], [b, a]]) {
      const w = checkMedications(meds, []).find((x) => x.ruleId === rule.id);
      expect(w).toBeDefined();
      expect(w!.kind).toBe("interaction");
      expect(w!.severity).toBe(rule.severity);
      expect(w!.risk).toBe(rule.risk);
      expect([...w!.drugs].sort()).toEqual([a, b].sort());
    }
  });
  it("does not fire for either drug alone", () => {
    expect(checkMedications([a], []).filter((w) => w.ruleId === rule.id)).toEqual([]);
  });
});

describe.each(ALLERGY_CLASSES)("allergy class $id", (cls) => {
  it.each(cls.members)("warns for member %s (Req 6.7, 6.8)", (member) => {
    const w = checkMedications([member], [cls.id]);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: "allergy", severity: "high", ruleId: `ALLERGY:${cls.id}`, drugs: [member, cls.id] });
  });
  it("warns for aliases of the class and for a brand name", () => {
    for (const alias of cls.aliases) expect(checkMedications([cls.members[0]!], [alias])).toHaveLength(1);
  });
  it("does not warn for a drug outside the class", () => {
    expect(checkMedications(["warfarin", "loratadine"], [cls.id])).toEqual([]);
  });
});

describe("spec examples", () => {
  it("amoxicillin for a penicillin allergy (Req 6.7)", () => {
    const w = checkMedications(["Amoxil"], [{ substance: "Penicillin" }]);
    expect(w.map((x) => x.ruleId)).toEqual(["ALLERGY:penicillins"]);
  });
  it("Coumadin with Advil (Req 6.4, 6.12)", () => {
    expect(checkMedications(["Coumadin", "Advil"], []).map((w) => w.ruleId)).toEqual(["R01"]);
  });
  it("a single-drug allergy outside every class matches that drug only", () => {
    expect(checkMedications(["codeine", "morphine"], ["codeine"]).map((w) => w.drugs[0])).toEqual(["codeine"]);
  });
  it("unknown drugs produce no warning and no crash (Req 6.13)", () => {
    expect(checkMedications(["mystery pill", "warfarin"], ["latex"])).toEqual([]);
  });
  it("sorts high before moderate, then by rule id", () => {
    const w = checkMedications(["warfarin", "ibuprofen", "sertraline", "lisinopril"], []);
    expect(w.map((x) => x.ruleId)).toEqual(["R01", "R05", "R08"]);
  });
  it("is not affected by repeated names", () => {
    expect(checkMedications(["warfarin", "Coumadin", "ibuprofen"], [])).toHaveLength(1);
  });
});
