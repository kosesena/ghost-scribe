// Proves: Req 3.6 [PBT] (matches any case, title and punctuation variant, and one-character slips for names of
// 6 or more characters; never matches text that has no name in it), 3.3 and 3.4 (unique and shared names)
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { matchPatients } from "../shared/names";

// Names use letters a-m, other words use n-z, so no ordinary word is near a name.
const nameWord = fc.stringMatching(/^[a-m]{4,10}$/);
const otherWord = fc.stringMatching(/^[n-z]{1,12}$/);
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const patientsArb = fc
  .uniqueArray(fc.tuple(nameWord, nameWord), { minLength: 1, maxLength: 4, selector: ([f, l]) => `${f}|${l}` })
  .filter((ps) => {
    const parts = ps.flatMap(([f, l]) => [f, l]);
    return new Set(parts).size === parts.length && parts.every((p) => parts.every((q) => p === q || p.length < 6 || q.length < 6 || p.slice(1) !== q.slice(1)));
  })
  .map((ps) => ps.map(([f, l], i) => ({ id: `p${i}`, fullName: `${cap(f)} ${cap(l)}` })));

const decorate = fc.record({
  upper: fc.boolean(),
  title: fc.constantFrom("", "Mr ", "Mrs. ", "Dr ", "MS. "),
  before: fc.array(otherWord, { maxLength: 3 }),
  after: fc.array(otherWord, { maxLength: 3 }),
  punct: fc.constantFrom("", ",", ".", "!", "'"),
});

describe("matchPatients properties", () => {
  it("3.6 matches every case, title and punctuation variant of a full name", () => {
    fc.assert(
      fc.property(patientsArb, fc.nat(), decorate, (patients, n, d) => {
        const target = patients[n % patients.length]!;
        const name = d.upper ? target.fullName.toUpperCase() : target.fullName.toLowerCase();
        const text = [...d.before, `${d.title}${name}${d.punct}`, ...d.after].join(" ");
        expect(matchPatients(text, patients)).toEqual({ kind: "match", patient: target });
      }),
    );
  });

  it("3.3 matches a unique first name or last name alone", () => {
    fc.assert(
      fc.property(patientsArb, fc.nat(), fc.boolean(), decorate, (patients, n, useFirst, d) => {
        const target = patients[n % patients.length]!;
        const [first, last] = target.fullName.split(" ") as [string, string];
        const part = useFirst ? first : last;
        const text = [...d.before, `${d.title}${part}${d.punct}`, ...d.after].join(" ");
        expect(matchPatients(text, patients)).toEqual({ kind: "match", patient: target });
      }),
    );
  });

  it("3.6 tolerates one wrong, missing or extra character in a name of 6 or more characters", () => {
    fc.assert(
      fc.property(patientsArb, fc.nat(), fc.nat(), fc.constantFrom("sub", "del", "ins"), (patients, n, at, kind) => {
        const target = patients[n % patients.length]!;
        const last = target.fullName.split(" ")[1]!.toLowerCase();
        fc.pre(last.length >= 6);
        const i = at % last.length;
        const slip = kind === "sub" ? last.slice(0, i) + "z" + last.slice(i + 1) : kind === "del" ? last.slice(0, i) + last.slice(i + 1) : last.slice(0, i) + "z" + last.slice(i);
        expect(matchPatients(`this is ${slip}`, patients)).toEqual({ kind: "match", patient: target });
      }),
    );
  });

  it("3.6 never matches text without a name", () => {
    fc.assert(
      fc.property(patientsArb, fc.array(fc.oneof(otherWord, fc.constantFrom("Mr", "Dr.", "Mrs", "Ms,", "123", "...")), { maxLength: 12 }), (patients, words) => {
        expect(matchPatients(words.join(" "), patients)).toEqual({ kind: "none" });
      }),
    );
  });

  it("3.4 a shared surname is ambiguous and lists every patient that has it", () => {
    fc.assert(
      fc.property(nameWord, nameWord, nameWord, (f1, f2, last) => {
        fc.pre(f1 !== f2 && f1 !== last && f2 !== last);
        const ps = [
          { id: "a", fullName: `${cap(f1)} ${cap(last)}` },
          { id: "b", fullName: `${cap(f2)} ${cap(last)}` },
        ];
        expect(matchPatients(`Mr ${last}`, ps)).toEqual({ kind: "ambiguous", candidates: ps });
      }),
    );
  });
});
