// Proves: Req 9.2 (the key value never survives redaction of any generated error or log text) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { redact } from "../shared/redact";

const key = fc.string({ minLength: 1, maxLength: 24 });

describe("redact", () => {
  it("Proves 9.2: no generated text leaves the key value in the output", () => {
    fc.assert(
      fc.property(key, fc.array(fc.string(), { maxLength: 4 }), (k, parts) => {
        const input = parts.join(k) + k + parts.join("");
        expect(redact(input, k)).not.toContain(k);
      }),
    );
  });

  it("Proves 9.2: a key that would re-form after one replacement is still removed", () => {
    fc.assert(
      fc.property(key, fc.string({ maxLength: 8 }), (k, pad) => {
        const input = `${k.slice(0, 1)}${k}${k.slice(1)}${pad}`;
        expect(redact(input, k)).not.toContain(k);
      }),
    );
  });

  it("Proves 9.2: errors, objects, and encoded forms of the key are redacted", () => {
    fc.assert(
      fc.property(key, (k) => {
        const err = new Error(`failed with ${k}`, { cause: `cause ${k}` });
        expect(redact(err, k)).not.toContain(k);
        expect(redact({ headers: { Authorization: k }, list: [k] }, k)).not.toContain(k);
        expect(redact(`?key=${encodeURIComponent(k)}`, k)).not.toContain(k);
      }),
    );
  });

  it("Proves 9.2: text without the key is unchanged, and no key means no change", () => {
    expect(redact("nothing secret here", "abcdef123456")).toBe("nothing secret here");
    expect(redact("abc", undefined)).toBe("abc");
    expect(redact("abc", "")).toBe("abc");
  });
});
