// Plays a demo WAV aloud and tells the position of the audio (Req 15.4). The replay of the stored turns waits on
// `positionMs()`, so the subtitles follow the voices and cannot drift from them.

/** What the pipeline needs from the audio of a replay. */
export interface ReplayPlayer {
  start(): Promise<void>;
  /** Milliseconds of audio played so far. */
  positionMs(): number;
  stop(): Promise<void>;
}

export interface WavPlayerDeps {
  /** The browser AudioContext; absent where there is no Web Audio. */
  audioContext?: (() => AudioContext) | undefined;
  wallMs?: () => number;
}

const browserContext = (): (() => AudioContext) | undefined => {
  const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
  return Ctx ? () => new Ctx() : undefined;
};

/**
 * Web Audio playback of an already fetched WAV. The position is the context clock from the moment the buffer
 * starts. Without Web Audio, or when the file cannot be decoded, nothing is heard and the position follows the
 * wall clock, so the replay still runs.
 */
export class WavPlayer implements ReplayPlayer {
  private ctx: AudioContext | undefined;
  private node: AudioBufferSourceNode | undefined;
  private startedAt = 0; // context seconds, or wall ms when silent
  private began = false;
  private readonly makeContext: (() => AudioContext) | undefined;
  private readonly wall: () => number;

  constructor(
    private readonly wav: ArrayBuffer,
    deps: WavPlayerDeps = {},
  ) {
    this.makeContext = "audioContext" in deps ? deps.audioContext : browserContext();
    this.wall = deps.wallMs ?? (() => performance.now());
  }

  async start(): Promise<void> {
    try {
      if (this.makeContext) {
        const ctx = this.makeContext();
        this.ctx = ctx;
        const buffer = await ctx.decodeAudioData(this.wav.slice(0));
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.connect(ctx.destination);
        this.node = node;
        this.startedAt = ctx.currentTime;
        node.start();
        this.began = true;
        return;
      }
    } catch {
      this.ctx = undefined; // silent demo is still a demo
    }
    this.startedAt = this.wall();
    this.began = true;
  }

  positionMs(): number {
    if (!this.began) return 0;
    return this.ctx ? (this.ctx.currentTime - this.startedAt) * 1000 : this.wall() - this.startedAt;
  }

  async stop(): Promise<void> {
    try {
      this.node?.stop();
      await this.ctx?.close();
    } catch {
      /* already stopped */
    }
    this.node = undefined;
    this.ctx = undefined;
  }
}
