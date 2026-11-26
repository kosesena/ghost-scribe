// Props shared by every panel. All actions are optional so a panel renders read-only without them
// (the static fixture and the component tests pass only what they need).
import type { CheckInState, IdCard, PatientRecord, Speaker, Visit, Warning } from "../../shared/schema";
import type { Section } from "../../shared/note";
import type { DroppedItem } from "../../shared/chart";

export interface PanelData {
  visit: Visit;
  warnings: readonly Warning[];
  /** The line being spoken now: shown after the final turns (Req 2.5). */
  partial?: { speaker: Speaker; text: string };
  /** Swap Doctor and Patient labels (Req 2.7). The control bar owns the visible swap control in both views. */
  onSwap?: () => void;
  onAcknowledge?: (warningId: string) => void;
  /** Items the extraction filter dropped, shown for 6 s as struck-through pills (Req 14.1). */
  dropped?: readonly DroppedItem[];
  /** Remove a chart item by key (Req 4.16). */
  onRemoveItem?: (key: string) => void;
  /** All synthetic records, for changing the patient and for the note's patient choice. */
  records?: readonly PatientRecord[];
  /** "Which patient?" matches (Req 3.4). */
  choices?: readonly PatientRecord[];
  onChooseRecord?: (recordId: string) => void;
  /** Note state from the store (Req 7.11, 7.12). */
  noteStatus?: "idle" | "generating" | "ready" | "fallback" | "chart";
  noteError?: string;
  onTryAgain?: () => void;
  onEditStatement?: (section: Section, index: number, text: string) => void;
  onAddAddendum?: (text: string) => void;
  onSign?: () => void;
  /** True while the signed note is being saved. */
  signing?: boolean;
  /** Why saving failed (Req 7.18). */
  signError?: string;
  onBegin?: () => void;
  /** Static hosted demo (Req 15.8): no microphone, no live choices, no transcript-only button. */
  recordedDemo?: boolean;
  /** Demo picker wiring (Req 8.2, 8.8). Without it the picker lists the demos but cannot select. */
  demoPicker?: {
    selected: string | undefined;
    onSelect: (id: string | undefined) => void;
    /** "Transcript only" replay of the selected demo: no audio, no AssemblyAI (Req 8.8). */
    onReplay: () => void;
  };
  /** Check-in at reception (Req 12). Without it no check-in panel shows and Begin is not gated. */
  checkIn?: {
    state: CheckInState;
    cards: readonly IdCard[];
    /** Set when the cards failed to load: Scan ID card is hidden (Req 12.9). */
    cardsError?: string;
    onEnter?: () => void;
    onOpenScan?: () => void;
    onScanCard?: (card: IdCard) => void;
    onChoose?: (recordId: string) => void;
    onNotThisPatient?: () => void;
  };
  /** Portrait data URL for the profile card, drawn by the room scene. Never set in the flat view. */
  portraitUrl?: string;
}
