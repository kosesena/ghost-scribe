// Proves: Req 2.4, 8.3 (16 kHz mono 16-bit, 50 ms frames, real-time pacing), 8.2 and 8.5 (file source behind the
// same interface), 2.12 (microphone permission denied)
import { describe, expect, it } from "vitest";
import { FileSource, MicError, MicSource, type MicEnvironment } from "../client/audio";
import { FRAME_BYTES, WavError, frameBytes, readWav } from "../client/audio/wav";

export function makeWav(samples: number, opts: { rate?: number; channels?: number; bits?: number } = {}): Uint8Array {
  const { rate = 16000, channels = 1, bits = 16 } = opts;
  const data = samples * 2;
  const buf = new Uint8Array(44 + data);
  const v = new DataView(buf.buffer);
  const tag = (at: number, s: string) => [...s].forEach((c, i) => (buf[at + i] = c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, bits, true);
  tag(36, "data");
  v.setUint32(40, data, true);
  for (let i = 0; i < samples; i++) v.setInt16(44 + i * 2, i % 1000, true);
  return buf;
}

describe("WAV reader and framer (Req 2.4, 8.3)", () => {
  it("frames are 1600 bytes (50 ms) with a shorter last frame", () => {
    expect(FRAME_BYTES).toBe(1600);
    const frames = frameBytes(readWav(makeWav(2000))); // 800 + 800 + 400 samples
    expect(frames.map((f) => f.length)).toEqual([1600, 1600, 800]);
  });

  it("an exact multiple has no short frame, and no samples give no frames", () => {
    expect(frameBytes(readWav(makeWav(1600))).map((f) => f.length)).toEqual([1600, 1600]);
    expect(frameBytes(readWav(makeWav(0)))).toEqual([]);
  });

  it("rejects other formats and non-WAV input", () => {
    expect(() => readWav(makeWav(10, { rate: 44100 }))).toThrow(WavError);
    expect(() => readWav(makeWav(10, { channels: 2 }))).toThrow(WavError);
    expect(() => readWav(new Uint8Array(20))).toThrow(WavError);
  });
});

describe("FileSource (Req 8.2, 8.3, 8.5)", () => {
  it("paces frames at 50 ms and ends", async () => {
    const sleeps: number[] = [];
    const src = new FileSource(makeWav(2000), { sleep: async (ms) => void sleeps.push(ms) });
    const got: number[] = [];
    let ended = false;
    const finished = new Promise<void>((r) => void src.start((f) => got.push(f.length), () => ((ended = true), r())));
    await finished;
    expect(got).toEqual([1600, 1600, 800]);
    expect(sleeps).toEqual([50, 50, 50]);
    expect(ended).toBe(true);
  });

  it("speed-up divides the delay", async () => {
    const sleeps: number[] = [];
    const src = new FileSource(makeWav(800), { speed: 10, sleep: async (ms) => void sleeps.push(ms) });
    await src.start(() => {});
    await src.stop();
    expect(sleeps).toEqual([5]);
  });

  it("stop halts delivery", async () => {
    let n = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const src = new FileSource(makeWav(4000), { sleep: () => gate });
    await src.start(() => n++);
    const stopped = src.stop();
    release();
    await stopped;
    expect(n).toBe(1);
  });
});

describe("MicSource (Req 2.4, 2.12)", () => {
  it("downsamples 48 kHz input to 16 kHz frames of 1600 bytes", async () => {
    let push!: (c: Float32Array) => void;
    const env: MicEnvironment = {
      open: async (cb) => ((push = cb), { sampleRate: 48000, close: async () => {} }),
    };
    const src = new MicSource(env);
    const frames: Uint8Array[] = [];
    await src.start((f) => frames.push(f));
    for (let i = 0; i < 10; i++) push(new Float32Array(2400).fill(0.5)); // 24000 samples = 0.5 s
    expect(frames).toHaveLength(10);
    expect(frames.every((f) => f.length === 1600)).toBe(true);
    await src.stop();
  });

  it("passes on a permission-denied error with a message offering demo mode", async () => {
    const src = new MicSource({ open: async () => Promise.reject(new MicError("denied")) });
    await expect(src.start(() => {})).rejects.toMatchObject({ code: "denied", message: expect.stringMatching(/demo mode/) });
  });
});
