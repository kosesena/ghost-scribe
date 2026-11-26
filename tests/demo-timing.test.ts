// Proves: Req 15.5 (the times in each turns.json are the times of the speech in the WAV beside it)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readWav } from "../client/audio/wav";
import { DEMOS, DemoTurnsSchema, measureSpeech, withMeasuredTimes, type DemoInfo } from "../shared/demo";

const dir = path.resolve(import.meta.dirname, "../data/demos");
const file = (d: DemoInfo, ext: string) => path.join(dir, d.id, `${d.id}.${ext}`);

describe.each(DEMOS)("demo $id timing", (d) => {
  const turns = DemoTurnsSchema.parse(JSON.parse(readFileSync(file(d, "turns.json"), "utf8")));
  const pcm = readWav(readFileSync(file(d, "wav")));
  const stretches = measureSpeech(pcm);

  it("has one stretch of speech in the WAV for every turn (Req 15.5)", () => {
    expect(stretches).toHaveLength(turns.length);
  });

  it("has turn times equal to the stretches, to the millisecond (Req 15.5)", () => {
    expect(turns.map((t) => ({ startMs: t.startMs, endMs: t.endMs }))).toEqual(stretches);
  });

  it("has the 1.7 s pause between turns and ends with the last turn (Req 15.5)", () => {
    for (let i = 1; i < turns.length; i++) {
      expect(turns[i]!.startMs - turns[i - 1]!.endMs!).toBe(1700);
    }
    expect(turns[turns.length - 1]!.endMs).toBe(Math.round((pcm.length / 2 / 16000) * 1000));
  });
});

describe("withMeasuredTimes", () => {
  it("refuses audio with a different number of turns (Req 15.5)", () => {
    const turn = { id: "t0", order: 0, rawSpeakerLabel: "A", text: "Hello.", startMs: 0 };
    expect(() => withMeasuredTimes([turn], [])).toThrow(/0 stretches/);
  });
});
