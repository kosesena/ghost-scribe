// Proves: Req 6.16 (validator accepts exactly the well-formed tables) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validateRules, type Rule, type Tables } from "../shared/rules";

/** Well-formed generated table: drugs d0..dn, classes c0..cm each with a member, unique rules. */
const wellFormed: fc.Arbitrary<Tables> = fc
  .record({
    nDrugs: fc.integer({ min: 2, max: 8 }),
    nClasses: fc.integer({ min: 1, max: 3 }),
    seed: fc.array(fc.nat(), { minLength: 8, maxLength: 8 }),
    ruleSeeds: fc.array(fc.tuple(fc.nat(), fc.nat(), fc.boolean()), { maxLength: 12 }),
  })
  .map(({ nDrugs, nClasses: wanted, seed, ruleSeeds }) => {
    const nClasses = Math.min(wanted, nDrugs);
    const classes = Array.from({ length: nClasses }, (_, i) => `class${i}`);
    const drugs = Array.from({ length: nDrugs }, (_, i) => ({
      canonical: `drug${i}`,
      aliases: [`brand${i}`],
      // the first nClasses drugs cover each class, so no class is empty
      classes: i < nClasses ? [classes[i]!] : seed[i] !== undefined && seed[i]! % 2 === 0 ? [classes[0]!] : [],
    }));
    const sides = [...drugs.map((x) => x.canonical), ...classes];
    const rules: Rule[] = [];
    const used = new Set<string>();
    for (const [x, y, sev] of ruleSeeds) {
      const a = sides[x % sides.length]!;
      const b = sides[y % sides.length]!;
      const key = [a, b].sort().join("|");
      if (a === b || used.has(key)) continue;
      used.add(key);
      rules.push({ id: `X${rules.length}`, a, b, severity: sev ? "high" : "moderate", risk: "Some risk", source: "FDA label: Example" });
    }
    return {
      drugs,
      classes,
      rules,
      allergyClasses: [{ id: "ac0", label: "ac0", aliases: [], members: [drugs[0]!.canonical], source: "FDA label: Example" }],
    };
  });

type Defect = (t: Tables) => Tables | null;
const clone = (t: Tables): Tables => structuredClone(t);

const defects: Defect[] = [
  (t) => (t.rules.length ? (() => { const c = clone(t); c.rules.push({ ...c.rules[0]!, id: "DUP" }); return c; })() : null), // duplicate rule
  (t) => (t.rules.length ? (() => { const c = clone(t); c.rules.push({ ...c.rules[0]!, a: c.rules[0]!.b, b: c.rules[0]!.a, id: "SWAP" }); return c; })() : null), // same pair, swapped
  (t) => (t.rules.length ? (() => { const c = clone(t); c.rules.push({ ...c.rules[0]!, a: "x", b: "y" }); return c; })() : null), // duplicate id
  (t) => (t.rules.length ? (() => { const c = clone(t); c.rules[0]!.a = "unknown_drug"; return c; })() : null),
  (t) => (t.rules.length ? (() => { const c = clone(t); c.rules[0]!.source = "   "; return c; })() : null),
  (t) => (t.rules.length ? (() => { const c = clone(t); c.rules[0]!.risk = ""; return c; })() : null),
  (t) => { const c = clone(t); c.classes.push("empty_class"); return c; },
  (t) => { const c = clone(t); c.allergyClasses[0]!.members = []; return c; },
  (t) => { const c = clone(t); c.allergyClasses[0]!.members = ["nope"]; return c; },
  (t) => { const c = clone(t); c.allergyClasses[0]!.source = ""; return c; },
  (t) => { const c = clone(t); c.drugs[1]!.aliases.push(c.drugs[0]!.canonical); return c; }, // name claimed twice
  (t) => { const c = clone(t); c.drugs[0]!.classes.push("undeclared"); return c; },
];

describe("validateRules (Req 6.16)", () => {
  it("accepts every well-formed table", () => {
    fc.assert(fc.property(wellFormed, (t) => {
      expect(validateRules(t)).toEqual([]);
    }));
  });

  it("rejects every table with a defect", () => {
    fc.assert(
      fc.property(wellFormed, fc.nat({ max: defects.length - 1 }), (t, i) => {
        const bad = defects[i]!(t);
        fc.pre(bad !== null);
        expect(validateRules(bad!).length).toBeGreaterThan(0);
      }),
    );
  });
});
