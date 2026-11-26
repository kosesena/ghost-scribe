// Audio sources behind one small interface (Req 8.5): the stream client cannot tell mic from file.
import { Downsampler, FRAME_MS, PcmFramer, frameBytes, readWav } from "./wav";

export interface AudioSource {
  /** Start delivering 16 kHz mono 16-bit PCM frames of about 50 ms. `onEnd` fires when a finite source runs out. */
  start(onFrame: (frame: Uint8Array) => void, onEnd?: () => void): Promise<void>;
  stop(): Promise<void>;
}

export interface FileSourceOptions {
  /** 1 is real time (Req 8.3); larger values play faster for tests. */
  speed?: number;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class FileSource implements AudioSource {
  private frames: Uint8Array[];
  private running = false;
  private run: Promise<void> = Promise.resolve();
  private readonly speed: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(wav: ArrayBuffer | Uint8Array, opts: FileSourceOptions = {}) {
    this.frames = frameBytes(readWav(wav));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
    this.sleep = opts.sleep ?? realSleep;
  }

  async start(onFrame: (frame: Uint8Array) => void, onEnd?: () => void): Promise<void> {
    this.running = true;
    this.run = (async () => {
      for (const frame of this.frames) {
        if (!this.running) return;
        onFrame(frame);
        await this.sleep(FRAME_MS / this.speed);
      }
      if (this.running) {
        this.running = false;
        onEnd?.();
      }
    })();
  }

  async stop(): Promise<void> {
    this.running = false;
    await this.run;
  }
}

export type MicErrorCode = "denied" | "no-device" | "unsupported";

/** The message is shown to the doctor as is (Req 2.12). */
export class MicError extends Error {
  constructor(readonly code: MicErrorCode) {
    super(
      code === "denied"
        ? "Microphone permission was denied. You can allow it in the browser, or use demo mode."
        : code === "no-device"
          ? "No microphone was found. Connect one, or use demo mode."
          : "This browser cannot capture the microphone. Use demo mode.",
    );
  }
}

/** The slice of the browser audio API that MicSource uses, so tests can fake it. */
export interface MicEnvironment {
  /** Ask for the microphone and start capture; `onSamples` gets mono float chunks at `sampleRate`. Throws MicError. */
  open(onSamples: (chunk: Float32Array) => void): Promise<{ sampleRate: number; close(): Promise<void> }>;
}

const WORKLET_SOURCE = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
}
registerProcessor("ghost-scribe-tap", Tap);`;

/** Real browser environment: getUserMedia plus an AudioWorklet that forwards raw samples. */
export function browserMic(): MicEnvironment {
  return {
    async open(onSamples) {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
        throw new MicError("unsupported");
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      } catch (err) {
        const name = (err as { name?: string }).name;
        throw new MicError(name === "NotFoundError" || name === "OverconstrainedError" ? "no-device" : "denied");
      }
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "text/javascript" }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(ctx, "ghost-scribe-tap");
      node.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data);
      ctx.createMediaStreamSource(stream).connect(node);
      return {
        sampleRate: ctx.sampleRate,
        async close() {
          node.disconnect();
          stream.getTracks().forEach((t) => t.stop());
          await ctx.close();
        },
      };
    },
  };
}

/** Microphone capture. The worklet only forwards samples; downsampling to 16 kHz and framing happen here. */
export class MicSource implements AudioSource {
  private handle: { close(): Promise<void> } | undefined;
  constructor(private readonly env: MicEnvironment = browserMic()) {}

  async start(onFrame: (frame: Uint8Array) => void): Promise<void> {
    let down: Downsampler | undefined;
    const framer = new PcmFramer();
    const early: Float32Array[] = [];
    const feed = (chunk: Float32Array) => {
      if (!down) {
        early.push(chunk); // arrived before the sample rate was known
        return;
      }
      for (const f of framer.push(down.push(chunk))) onFrame(f);
    };
    const handle = await this.env.open(feed);
    down = new Downsampler(handle.sampleRate);
    this.handle = handle;
    early.splice(0).forEach(feed);
  }

  async stop(): Promise<void> {
    const h = this.handle;
    this.handle = undefined;
    await h?.close();
  }
}

/**
 * A demo file you can hear (Claude Code, Sena 26 Nov: "why can't I hear their voices?"): plays the same WAV
 * through the speakers while the wrapped source streams it at real time, so the voices match the subtitles.
 * Stops with the source. Playback is best effort: without Web Audio the demo still runs silently.
 */
export class AudibleFileSource implements AudioSource {
  private ctx: AudioContext | undefined;
  private node: AudioBufferSourceNode | undefined;

  constructor(
    private readonly inner: AudioSource,
    private readonly wav: ArrayBuffer,
  ) {}

  async start(onFrame: (frame: Uint8Array) => void, onEnd?: () => void): Promise<void> {
    try {
      const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (Ctx) {
        this.ctx = new Ctx();
        const buffer = await this.ctx.decodeAudioData(this.wav.slice(0));
        this.node = this.ctx.createBufferSource();
        this.node.buffer = buffer;
        this.node.connect(this.ctx.destination);
        this.node.start();
      }
    } catch {
      /* silent demo is still a demo */
    }
    return this.inner.start(onFrame, onEnd);
  }

  async stop(): Promise<void> {
    try {
      this.node?.stop();
      await this.ctx?.close();
    } catch {
      /* already stopped */
    }
    return this.inner.stop();
  }
}
