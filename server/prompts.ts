// Extraction and note prompts (design sections 7.1, 7.2). Pure: the same input gives the same messages.
import { z } from "zod";
import { NoteSchema, TurnSchema, ChartSchema, ChartPatchSchema, WarningSummarySchema } from "../shared/schema";
import type { ChatMessage } from "./llm";

// ---------------------------------------------------------------- request bodies (Req 9.9)

const PromptTurnSchema = TurnSchema.pick({ id: true, order: true, speaker: true, text: true });

/** The part of a record the model may read as context: never a source for the chart (Req 4.8). */
export const RecordSummarySchema = z.object({
  conditions: z.array(z.string()),
  medications: z.array(z.object({ name: z.string(), dose: z.string() })),
  allergies: z.array(z.object({ substance: z.string(), reaction: z.string() })),
});

export const ExtractRequestSchema = z.object({
  turnId: z.string().min(1),
  turns: z.array(PromptTurnSchema).min(1).max(50),
  chart: ChartSchema,
  record: RecordSummarySchema.optional(),
});
export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;

export const NoteRequestSchema = z.object({
  turns: z.array(PromptTurnSchema).min(1).max(2000),
  chart: ChartSchema,
  record: z.object({ fields: z.record(z.string(), z.string()) }).nullable(),
  warnings: z.array(WarningSummarySchema),
});
export type NoteRequest = z.infer<typeof NoteRequestSchema>;

// ---------------------------------------------------------------- response schemas (Req 4.3, 7.4)

export const EXTRACTION_SCHEMA_NAME = "chart_patch";
export const extractionJsonSchema: object = z.toJSONSchema(ChartPatchSchema);

export const NoteDraftSchema = NoteSchema.pick({ subjective: true, objective: true, assessment: true, plan: true });
export const NOTE_SCHEMA_NAME = "soap_note_draft";
export const noteJsonSchema: object = z.toJSONSchema(NoteDraftSchema);

// ---------------------------------------------------------------- extraction prompt (Req 4.2, 4.15)

export const EXTRACTION_SYSTEM_PROMPT = [
  "You are the extraction step of a medical scribe. You read a short part of a spoken doctor-patient visit and return a JSON patch for the visit chart.",
  "",
  "Rules:",
  "1. Extract only what was said in the listed turns. Nothing from your own knowledge, nothing from the record summary.",
  "2. The record summary is background only. Never use it as evidence, and never add an item because it appears there.",
  "3. Every item needs `sourceTurnIds` (ids of the turns that say it, taken from the list) and `evidence` (the exact words from one of those turns, copied verbatim).",
  "4. Never infer or suggest a diagnosis, a vital sign, or a drug that nobody said. Never recommend a treatment. Do not decide whether anything is dangerous.",
  "5. Return an empty object {} when nothing new was said. Do not repeat items that are already on the chart.",
  "6. Medication status: a drug the doctor says they will give, prescribe or start (\"I'll give you\", \"let's start\") is `planned`. A drug the patient says they take is `current`. A drug the patient says they will take, are thinking of taking, want to take or have just started (\"I was thinking of taking ibuprofen\") is also `planned`; never leave it out, because the rule table checks it against the other drugs. A drug the doctor stops, or that is ruled out (\"let's stop\", \"no ibuprofen\") is `dropped`.",
  "7. Write the medication `name` as spoken. Set `unchecked` to false and leave `canonical` out; the application sets both.",
  "8. `chiefComplaint` is the main reason for the visit in the patient's words. `symptoms` may carry a `duration` when one was said. `vitals` need a `kind` and the `value` as spoken.",
  "9. Answer with JSON only, matching the schema.",
].join("\n");

export function buildExtractionMessages(req: ExtractRequest): ChatMessage[] {
  const payload = {
    newTurnId: req.turnId,
    turns: req.turns,
    chart: req.chart,
    recordSummary: req.record ?? null,
  };
  return [
    { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
    {
      role: "user",
      content: `Extract from the newest turn (id ${req.turnId}); earlier turns are context only.\n${JSON.stringify(payload, null, 2)}`,
    },
  ];
}

// ---------------------------------------------------------------- note prompt (Req 7.4, 7.7, 7.8)

export const NOTE_SYSTEM_PROMPT = [
  "You write the four sections of a SOAP note from a transcript of a doctor-patient visit, the visit chart and a patient record. You write for the doctor to review and sign.",
  "",
  "Rules:",
  "1. Every statement must come from the input. Add no fact, diagnosis, vital sign or drug that is not in it.",
  "2. Every statement needs `sources`: at least one `{ \"turnId\": ... }` (a turn id from the input) or `{ \"recordField\": ... }` (a field name from the record), and `evidence`: the exact words copied from a cited turn, or the exact text of a cited record field.",
  "3. Subjective: what the patient reported. Objective: vitals and measurements that were stated.",
  "4. Assessment: only what the doctor said, as said. Do not add or suggest a diagnosis. Return an empty list when the doctor stated none.",
  "5. Plan: only the medications the chart lists as planned and any follow-up the doctor said. Add nothing else. Never recommend a treatment.",
  "6. Do not write about drug interaction or allergy warnings. The application adds them.",
  "7. Answer with JSON only, matching the schema, with the keys subjective, objective, assessment and plan.",
].join("\n");

export function buildNoteMessages(req: NoteRequest): ChatMessage[] {
  return [
    { role: "system", content: NOTE_SYSTEM_PROMPT },
    { role: "user", content: `Write the note from this visit.\n${JSON.stringify(req, null, 2)}` },
  ];
}
