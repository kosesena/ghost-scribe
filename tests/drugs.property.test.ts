// Proves: Req 6.12 (normalisation is idempotent and case-insensitive) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DRUGS, normalise, lookup } from "../shared/drugs";

const names = DRUGS.flatMap((d) => [d.canonical, ...d.aliases]);
const anyName = fc.oneof(
  fc.constantFrom(...names),
  fc.string({ unit: "grapheme-ascii", maxLength: 24 }),
  fc.stringMatching(/^[ \t]*[A-Za-z][A-Za-z \-.]{0,15}[ \t]*$/),
);

describe("normalise (Req 6.12)", () => {
  it("is idempotent", () => {
    fc.assert(
      fc.property(anyName, (s) => {
        const once = normalise(s);
        expect(normalise(once)).toBe(once);
      }),
    );
  });

  it("is case-insensitive", () => {
    fc.assert(
      fc.property(anyName, (s) => {
        expect(normalise(s.toUpperCase())).toBe(normalise(s.toLowerCase()));
        expect(normalise(s.toUpperCase())).toBe(normalise(s));
      }),
    );
  });

  it("maps every canonical name and alias to its canonical generic", () => {
    for (const d of DRUGS) {
      for (const n of [d.canonical, ...d.aliases]) expect(lookup(n)).toBe(d.canonical);
    }
  });

  it("maps the spec examples", () => {
    expect(normalise("Coumadin")).toBe("warfarin");
    expect(normalise("  ADVIL ")).toBe("ibuprofen");
  });
});
