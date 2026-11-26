// The recorded demo's subtitle track (Claude Code, Sena 26 Nov: "the subtitles are not in step with the
// voices"). In the static demo every stored turn reaches the pipeline only when the audio passes its end, so a
// subtitle built from the turns would always run one sentence late. Instead the subtitle reads this track: the
// stored turns with their audio times, and the position of the audio that is playing. Visual only; nothing here
// reaches the chart, the warnings or the note.
import type { IncomingTurn } from "../../shared/turns";

export interface SubtitleTrack {
  turns: readonly IncomingTurn[];
  /** Milliseconds of the demo audio played so far. */
  positionMs: () => number;
}

let current: SubtitleTrack | undefined;

export function setSubtitleTrack(track: SubtitleTrack | undefined): void {
  current = track;
}

export function subtitleTrack(): SubtitleTrack | undefined {
  return current;
}

/** The turn being spoken at `pos` (held briefly after it ends) and how many of its words have been said. */
export function lineAt(turns: readonly IncomingTurn[], pos: number, holdMs = 700): { turn: IncomingTurn; at: number } | undefined {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]!;
    const end = t.endMs ?? t.startMs + 3000;
    if (pos < t.startMs) continue;
    if (pos > end + holdMs) return undefined;
    const n = t.text.split(/\s+/).filter(Boolean).length;
    const frac = Math.min(1, Math.max(0, (pos - t.startMs) / Math.max(1, end - t.startMs)));
    return { turn: t, at: Math.min(n, Math.floor(frac * n)) };
  }
  return undefined;
}
