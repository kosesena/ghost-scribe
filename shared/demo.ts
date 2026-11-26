// Scripted demo visits (design section 10; Req 8.1, 8.2, 8.7, 8.8). Pure: script text to turns, and the schemas
// of the stored files. The script is the source of the audio, of `turns.json` and of the golden test.
import { z } from "zod";
import { ChartPatchSchema, WarningSchema } from "./schema";
import type { IncomingTurn } from "./turns";

export interface DemoInfo {
  id: string;
  title: string;
  /** Full name of the record the patient says aloud, so the record opens by name (Req 8.4). */
  patient: string;
}

export const DEMOS: readonly DemoInfo[] = [
  { id: "visit-1", title: "Visit 1: Maria Lindqvist, headache and fever", patient: "Maria Lindqvist" },
  { id: "visit-2", title: "Visit 2: Tomas Okafor, sore throat", patient: "Tomas Okafor" },
  { id: "visit-3", title: "Visit 3: Priya Nandakumar, sore knee", patient: "Priya Nandakumar" },
];

export const isDemoId = (id: string): boolean => DEMOS.some((d) => d.id === id);

/** Files are served by name only, never by a path built from user input. */
export const DEMO_FILE_PATTERN = /^visit-\d+(\.wav|\.turns\.json)$/;

export interface ScriptLine {
  speaker: "doctor" | "patient";
  text: string;
}

/** "Doctor: ..." and "Patient: ..." lines; anything else (blank lines, headings) is ignored. */
export function parseScript(markdown: string): ScriptLine[] {
  const out: ScriptLine[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const m = /^\s*\**(Doctor|Patient)\**\s*:\s*(.+?)\s*$/.exec(line);
    if (m) out.push({ speaker: m[1] === "Doctor" ? "doctor" : "patient", text: m[2]! });
  }
  return out;
}

const WORDS_PER_SECOND = 2.6;
const PAUSE_MS = 600;

/**
 * Final turns for the offline replay. The doctor speaks first, so the doctor is label "A" (Req 2.7). Start times
 * are estimated from the word count at a speaking pace plus the pause the voice script puts between lines.
 */
export function scriptToTurns(lines: readonly ScriptLine[]): IncomingTurn[] {
  let at = 0;
  return lines.map((l, order) => {
    const speechMs = (l.text.split(/\s+/).length / WORDS_PER_SECOND) * 1000;
    const turn: IncomingTurn = {
      id: `t${order}`,
      order,
      rawSpeakerLabel: l.speaker === "doctor" ? "A" : "B",
      text: l.text,
      startMs: Math.round(at),
      endMs: Math.round(at + speechMs), // audio end of the last word (Req 13.2)
    };
    at += speechMs + PAUSE_MS;
    return turn;
  });
}

/** The pause `scripts/demo-voices.py` puts between turns: exact digital silence (Req 15.5). */
export const DEMO_PAUSE_MS = 1700;
const WAV_RATE = 16000;
/** A run of zero samples this long is a pause. Speech from the voice service never has one. */
const MIN_PAUSE_SAMPLES = Math.round(WAV_RATE * 1.6);

export interface SpeechStretch {
  startMs: number;
  endMs: number;
}

/**
 * The stretches of speech in 16 kHz mono 16-bit little-endian PCM: what lies between runs of at least 1.6 s of
 * exact-zero samples (Req 15.5). Times are rounded to the millisecond.
 */
export function measureSpeech(pcm: Uint8Array): SpeechStretch[] {
  const samples = pcm.length >> 1;
  const ms = (n: number) => Math.round((n * 1000) / WAV_RATE);
  const out: SpeechStretch[] = [];
  let start = 0;
  let zeros = 0;
  for (let i = 0; i < samples; i++) {
    if (pcm[2 * i] === 0 && pcm[2 * i + 1] === 0) {
      zeros++;
      continue;
    }
    if (zeros >= MIN_PAUSE_SAMPLES) {
      out.push({ startMs: ms(start), endMs: ms(i - zeros) });
      start = i;
    }
    zeros = 0;
  }
  if (zeros >= MIN_PAUSE_SAMPLES) {
    out.push({ startMs: ms(start), endMs: ms(samples - zeros) });
  } else if (samples > start) {
    out.push({ startMs: ms(start), endMs: ms(samples) });
  }
  return out;
}

/** Put the measured start and end on each turn. The counts must agree, or the audio is not this script's. */
export function withMeasuredTimes(turns: readonly IncomingTurn[], stretches: readonly SpeechStretch[]): IncomingTurn[] {
  if (turns.length !== stretches.length) {
    throw new Error(`The audio has ${stretches.length} stretches of speech but the script has ${turns.length} turns.`);
  }
  return turns.map((t, i) => ({ ...t, startMs: stretches[i]!.startMs, endMs: stretches[i]!.endMs }));
}

export const DemoTurnSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().min(0),
  rawSpeakerLabel: z.string().min(1),
  text: z.string().min(1),
  startMs: z.number().min(0),
  endMs: z.number().min(0).optional(),
});
export const DemoTurnsSchema = z.array(DemoTurnSchema).min(1);

/** The stub LLM's stored answers: one chart patch per turn id (the golden test and nothing else reads them). */
export const DemoPatchesSchema = z.record(z.string(), ChartPatchSchema);
export type DemoPatches = z.infer<typeof DemoPatchesSchema>;

/** Expected result of a demo (Req 8.7): chart facts, the warnings shown, and the key facts of the note. */
export const DemoGoldenSchema = z.object({
  record: z.string(),
  chart: z.object({
    chiefComplaint: z.string().optional(),
    symptoms: z.array(z.object({ name: z.string(), duration: z.string().optional() })),
    vitals: z.array(z.object({ kind: z.string(), value: z.string() })),
    medications: z.array(z.object({ name: z.string(), canonical: z.string().optional(), dose: z.string().optional(), status: z.string(), unchecked: z.boolean() })),
  }),
  warnings: z.array(WarningSchema.pick({ kind: true, severity: true, ruleId: true, drugs: true })),
  note: z.object({
    subjective: z.array(z.string()),
    objective: z.array(z.string()),
    plan: z.array(z.string()),
    warnings: z.array(z.object({ ruleId: z.string(), stillOnPlan: z.boolean() })),
  }),
});
export type DemoGolden = z.infer<typeof DemoGoldenSchema>;
