// Stream audio clock (Req 13.1): milliseconds of audio, the same for the microphone, a demo audio file and the
// transcript-only replay. Framework-free; the wall clock is injected so tests do not wait.
import { SAMPLE_RATE } from "./audio/wav";

/** Length of 16-bit mono PCM in ms. */
export function pcmMs(bytes: number): number {
  return (bytes / 2 / SAMPLE_RATE) * 1000;
}

export class AudioClock {
  private base = 0;
  private anchor: number;
  private rate = 0;

  constructor(private readonly wall: () => number = () => performance.now()) {
    this.anchor = wall();
  }

  now(): number {
    return this.base + (this.wall() - this.anchor) * this.rate;
  }

  /** Audio was handed to the stream: the clock is the audio sent, it does not run on its own. */
  addMs(ms: number): void {
    this.base += ms;
  }

  /**
   * Replay: there is no audio, so the clock follows the stored turn times. It jumps forward to `ms` (never
   * back) and then runs at the replay speed, so the time extraction takes counts.
   */
  seek(ms: number, rate: number): void {
    const current = this.now();
    this.base = Math.max(current, ms);
    this.anchor = this.wall();
    this.rate = rate > 0 ? rate : 1;
  }
}
