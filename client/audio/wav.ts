// WAV reader and PCM framer (Req 2.4, 8.3). Pure: no I/O.
export const SAMPLE_RATE = 16000;
export const FRAME_MS = 50;
/** 16 kHz * 50 ms = 800 samples, 2 bytes each. */
export const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1000;
export const FRAME_BYTES = FRAME_SAMPLES * 2;

export class WavError extends Error {}

/** Read a 16 kHz mono 16-bit PCM WAV and return the raw little-endian sample bytes of its data chunk. */
export function readWav(input: ArrayBuffer | Uint8Array): Uint8Array {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new WavError("Not a WAV file.");
  let fmtOk = false;
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const id = tag(pos);
    const size = view.getUint32(pos + 4, true);
    const body = pos + 8;
    if (id === "fmt ") {
      if (size < 16 || body + 16 > bytes.length) throw new WavError("The WAV format chunk is truncated.");
      const format = view.getUint16(body, true);
      const channels = view.getUint16(body + 2, true);
      const rate = view.getUint32(body + 4, true);
      const bits = view.getUint16(body + 14, true);
      if (format !== 1 || channels !== 1 || rate !== SAMPLE_RATE || bits !== 16) {
        throw new WavError("The WAV file must be 16 kHz mono 16-bit PCM.");
      }
      fmtOk = true;
    } else if (id === "data") {
      if (!fmtOk) throw new WavError("The WAV data chunk comes before its format chunk.");
      const end = Math.min(body + size, bytes.length);
      const len = (end - body) & ~1; // whole samples only
      return bytes.subarray(body, body + len);
    }
    pos = body + size + (size & 1); // chunks are word-aligned
  }
  throw new WavError("The WAV file has no data chunk.");
}

/** Cut PCM bytes into 50 ms frames. Every frame is FRAME_BYTES long except a shorter last one. */
export function frameBytes(pcm: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (let at = 0; at < pcm.length; at += FRAME_BYTES) frames.push(pcm.subarray(at, Math.min(at + FRAME_BYTES, pcm.length)));
  return frames;
}

function littleEndianBytes(s: Int16Array): Uint8Array {
  const out = new Uint8Array(s.length * 2);
  const view = new DataView(out.buffer);
  s.forEach((v, i) => view.setInt16(i * 2, v, true));
  return out;
}

/** Push-style framer for live audio: collects Int16 samples and emits full 50 ms frames. */
export class PcmFramer {
  private buf = new Int16Array(FRAME_SAMPLES);
  private fill = 0;

  push(samples: Int16Array): Uint8Array[] {
    const out: Uint8Array[] = [];
    let i = 0;
    while (i < samples.length) {
      const n = Math.min(FRAME_SAMPLES - this.fill, samples.length - i);
      this.buf.set(samples.subarray(i, i + n), this.fill);
      this.fill += n;
      i += n;
      if (this.fill === FRAME_SAMPLES) {
        out.push(littleEndianBytes(this.buf));
        this.fill = 0;
      }
    }
    return out;
  }
}

/** Streaming downsampler from any input rate to 16 kHz mono Int16 by averaging (box filter). */
export class Downsampler {
  private pos = 0; // fractional index of the next output window in the carried data
  private carry: Float32Array = new Float32Array(0);
  constructor(private readonly inputRate: number) {}

  push(input: Float32Array): Int16Array {
    const ratio = this.inputRate / SAMPLE_RATE;
    const data = new Float32Array(this.carry.length + input.length);
    data.set(this.carry);
    data.set(input, this.carry.length);
    const out: number[] = [];
    let start = this.pos;
    while (start + ratio <= data.length + 1e-9) {
      const a = Math.floor(start);
      const b = Math.min(data.length, Math.max(a + 1, Math.floor(start + ratio + 1e-9)));
      let sum = 0;
      for (let i = a; i < b; i++) sum += data[i]!;
      const avg = Math.max(-1, Math.min(1, sum / (b - a)));
      out.push(Math.round(avg < 0 ? avg * 0x8000 : avg * 0x7fff));
      start += ratio;
    }
    const keepFrom = Math.min(Math.floor(start), data.length);
    this.carry = data.slice(keepFrom);
    this.pos = start - keepFrom;
    return Int16Array.from(out);
  }
}
