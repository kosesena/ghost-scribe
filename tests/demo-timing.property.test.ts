// Proves: Req 15.5 (measuring speech: for any speech stretches separated by 1.7 s of silence, the measure gives
// the same stretches back)
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { measureSpeech } from "../shared/demo";

const RATE = 16000;
const PAUSE = Math.round(RATE * 1.7);
const ms = (n: number) => Math.round((n * 1000) / RATE);

/** Speech: any samples, but it starts and ends on a non-zero one and never holds 1.6 s of zeros. */
const speech = fc
  .array(fc.integer({ min: -32768, max: 32767 }), { minLength: 1, maxLength: 400 })
  .map((a) => a.map((v) => (v === 0 ? 1 : v)));

const toPcm = (samples: number[]): Uint8Array => {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  samples.forEach((v, i) => view.setInt16(i * 2, v, true));
  return out;
};

describe("measureSpeech (Req 15.5)", () => {
  it("gives back every stretch with its start and end", () => {
    fc.assert(
      fc.property(fc.array(speech, { minLength: 1, maxLength: 6 }), (parts) => {
        const samples: number[] = [];
        const expected: { startMs: number; endMs: number }[] = [];
        parts.forEach((p, i) => {
          if (i > 0) samples.push(...new Array<number>(PAUSE).fill(0));
          expected.push({ startMs: ms(samples.length), endMs: ms(samples.length + p.length) });
          samples.push(...p);
        });
        expect(measureSpeech(toPcm(samples))).toEqual(expected);
      }),
    );
  });

  it("does not split speech on a short silence", () => {
    const pcm = toPcm([5, ...new Array<number>(RATE).fill(0), 5]); // 1 s of zeros inside one turn
    expect(measureSpeech(pcm)).toHaveLength(1);
  });
});
