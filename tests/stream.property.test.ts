// Proves: Req 2.4 (frames are 50 ms of 16-bit PCM for any chunking), 2.10 (turn ids unique across connections
// with any per-connection numbering) [PBT]
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Downsampler, FRAME_BYTES, PcmFramer, frameBytes } from "../client/audio/wav";
import { EPOCH_STRIDE, parseTurn } from "../client/stream";
import { EMPTY_TURNS, reduceTurns } from "../shared/turns";

describe("framing (Req 2.4) [PBT]", () => {
  it("frameBytes keeps every byte, in order, in frames of at most 1600 bytes with only the last short", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 20000 }).map((a) => a.subarray(0, a.length & ~1)), (pcm) => {
        const frames = frameBytes(pcm);
        expect(frames.slice(0, -1).every((f) => f.length === FRAME_BYTES)).toBe(true);
        expect(frames.every((f) => f.length > 0 && f.length <= FRAME_BYTES)).toBe(true);
        expect(Uint8Array.from(frames.flatMap((f) => [...f]))).toEqual(Uint8Array.from(pcm));
      }),
    );
  });

  it("PcmFramer gives the same full frames for any chunking of the same samples", () => {
    fc.assert(
      fc.property(
        fc.int16Array({ maxLength: 5000 }),
        fc.array(fc.integer({ min: 1, max: 1500 }), { minLength: 1, maxLength: 20 }),
        (samples, cuts) => {
          const whole = new PcmFramer().push(samples);
          const framer = new PcmFramer();
          const parts: Uint8Array[] = [];
          let at = 0;
          for (let i = 0; at < samples.length; i++) {
            const n = cuts[i % cuts.length]!;
            parts.push(...framer.push(samples.subarray(at, at + n)));
            at += n;
          }
          expect(parts).toEqual(whole);
          expect(whole.every((f) => f.length === FRAME_BYTES)).toBe(true);
          expect(whole.length).toBe(Math.floor(samples.length / 800));
        },
      ),
    );
  });

  it("Downsampler yields about one 16 kHz sample per input-rate ratio, whatever the chunking", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(16000, 32000, 44100, 48000),
        fc.array(fc.float({ min: -1, max: 1, noNaN: true }), { maxLength: 4000 }),
        fc.integer({ min: 1, max: 700 }),
        (rate, xs, chunk) => {
          const d = new Downsampler(rate);
          let total = 0;
          for (let i = 0; i < xs.length; i += chunk) total += d.push(Float32Array.from(xs.slice(i, i + chunk))).length;
          expect(Math.abs(total - Math.floor((xs.length * 16000) / rate))).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

describe("epoch ids (Req 2.10) [PBT]", () => {
  it("turns from separate connections never share an id, even when each restarts turn_order at 0", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 30 }), { minLength: 1, maxLength: 4 }), (counts) => {
        let state = EMPTY_TURNS;
        let total = 0;
        counts.forEach((n, epoch) => {
          for (let order = 0; order < n; order++) {
            const turn = parseTurn({ turn_order: order, transcript: "x", speaker_label: "A" }, epoch)!;
            state = reduceTurns(state, { type: "final", turn });
            total += 1;
          }
        });
        expect(state.turns).toHaveLength(total);
        const orders = state.turns.map((t) => t.order);
        expect(orders).toEqual([...orders].sort((a, b) => a - b)); // later connections sort after earlier ones
        expect(EPOCH_STRIDE).toBeGreaterThan(30);
      }),
    );
  });
});
