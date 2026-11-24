// Pure mapping from visit state to what the room shows (design 12.3, Req 11.2, 11.6 to 11.8).
// Not in shared/: the core stays unchanged. The scene reads this model and nothing else.
import type { Speaker, Turn, Visit, Warning } from "../../shared/schema";

export type ShotName = "lobby" | "live" | "note";

export interface BubbleText {
  text: string;
  /** True while the text is a partial (not yet final) turn. */
  partial: boolean;
}

export interface RoomViewModel {
  shot: ShotName;
  bubbles: { doctor?: BubbleText; patient?: BubbleText };
  warningVisible: boolean;
  noteRaised: boolean;
  activeSpeaker?: Speaker;
}

/** A turn still being spoken. Comes from the stream, not from the visit's final turns. */
export interface PartialTurn {
  speaker: Speaker;
  text: string;
}

export interface RoomInput {
  visit: Pick<Visit, "state" | "turns">;
  warnings: readonly Warning[];
  partial?: PartialTurn;
}

export function shotFor(state: Visit["state"]): ShotName {
  switch (state) {
    case "idle":
      return "lobby";
    case "listening":
      return "live";
    case "ended":
    case "signed":
      return "note";
  }
}

function lastFinal(turns: readonly Turn[], speaker: Speaker): Turn | undefined {
  let best: Turn | undefined;
  for (const t of turns) {
    if (t.speaker === speaker && t.text.trim() !== "" && (!best || t.order >= best.order)) best = t;
  }
  return best;
}

function bubbleFor(input: RoomInput, speaker: Speaker): BubbleText | undefined {
  // A partial turn wins over the last final turn of the same speaker.
  if (input.partial?.speaker === speaker && input.partial.text.trim() !== "") {
    return { text: input.partial.text, partial: true };
  }
  const t = lastFinal(input.visit.turns, speaker);
  return t ? { text: t.text, partial: false } : undefined;
}

export function roomViewModel(input: RoomInput): RoomViewModel {
  const { state, turns } = input.visit;
  const shot = shotFor(state);
  const bubbles: RoomViewModel["bubbles"] = {};
  // Bubbles belong to the live shot; the lobby and note shots show none.
  if (state === "listening") {
    const d = bubbleFor(input, "doctor");
    const p = bubbleFor(input, "patient");
    if (d) bubbles.doctor = d;
    if (p) bubbles.patient = p;
  }
  let activeSpeaker: Speaker | undefined;
  if (state === "listening") {
    activeSpeaker = input.partial && input.partial.text.trim() !== "" ? input.partial.speaker : undefined;
    if (!activeSpeaker && turns.length > 0) {
      activeSpeaker = turns.reduce((a, b) => (b.order >= a.order ? b : a)).speaker;
    }
  }
  const model: RoomViewModel = {
    shot,
    bubbles,
    // The warning floats over the desk in the live shot. After the visit ends it stays only while a
    // warning is unacknowledged, so Acknowledge stays reachable by Tab (11.9); on the note shot the
    // raised sheet stands in front of it.
    warningVisible: state === "listening" ? input.warnings.length > 0 : state !== "idle" && input.warnings.some((w) => !w.acknowledgedAt),
    noteRaised: state === "ended" || state === "signed",
  };
  if (activeSpeaker) model.activeSpeaker = activeSpeaker;
  return model;
}
