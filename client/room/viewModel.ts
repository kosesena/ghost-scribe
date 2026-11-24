// Pure mapping from visit state to what the room shows (design 12.3, Req 11.2, 11.6 to 11.8).
// Not in shared/: the core stays unchanged. The scene reads this model and nothing else.
import type { Speaker, Turn, Visit, Warning } from "../../shared/schema";

export type ShotName = "lobby" | "live" | "note";

export interface BubbleText {
  text: string;
  /** True while the text is a partial (not yet final) turn. */
  partial: boolean;
}

/** Where the patient is: not in the room, walking in (the entrance plays), or seated. */
export type PatientPhase = "absent" | "entering" | "seated";

/** Fields of the patient profile card, from the open record (Req 11.22). */
export interface ProfileCard {
  name: string;
  age: number;
  medications: string[];
  allergies: string[];
}

export interface RoomViewModel {
  shot: ShotName;
  /**
   * idle is absent; a listening visit is entering (the scene plays the walk once, on the change from
   * absent, and a later model with the same value does not replay it); ended and signed are seated.
   * The walk never delays the visit: this field follows the visit state at once (Req 11.20).
   */
  patient: PatientPhase;
  /** From the open record while a visit is under way; absent when idle or detached. */
  profileCard?: ProfileCard;
  bubbles: { doctor?: BubbleText; patient?: BubbleText };
  warningVisible: boolean;
  /** Rule ids of the warnings on screen (R01..R20 or ALLERGY:*): the Rule Room lights those drawers. */
  firedRules: readonly string[];
  noteRaised: boolean;
  activeSpeaker?: Speaker;
}

/** A turn still being spoken. Comes from the stream, not from the visit's final turns. */
export interface PartialTurn {
  speaker: Speaker;
  text: string;
}

export interface RoomInput {
  visit: Pick<Visit, "state" | "turns"> & Partial<Pick<Visit, "record">>;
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

export function patientFor(state: Visit["state"]): PatientPhase {
  return state === "idle" ? "absent" : state === "listening" ? "entering" : "seated";
}

/** The profile card text, worded like the record panel (Req 11.22). */
export function profileCardFor(record: NonNullable<Visit["record"]>): ProfileCard {
  return {
    name: record.fullName,
    age: record.age,
    medications: record.medications.map((m) => `${m.name} ${m.dose}`),
    allergies: record.allergies.map((a) => `${a.substance} (${a.reaction})`),
  };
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
    patient: patientFor(state),
    bubbles,
    // The warning floats over the desk in the live shot. After the visit ends it stays only while a
    // warning is unacknowledged, so Acknowledge stays reachable by Tab (11.9); on the note shot the
    // raised sheet stands in front of it.
    firedRules: input.warnings.map((w) => w.ruleId),
    warningVisible: state === "listening" ? input.warnings.length > 0 : state !== "idle" && input.warnings.some((w) => !w.acknowledgedAt),
    noteRaised: state === "ended" || state === "signed",
  };
  if (state !== "idle" && input.visit.record) model.profileCard = profileCardFor(input.visit.record);
  if (activeSpeaker) model.activeSpeaker = activeSpeaker;
  return model;
}
