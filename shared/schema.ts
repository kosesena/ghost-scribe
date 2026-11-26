import { z } from "zod";

export const SpeakerSchema = z.enum(["doctor", "patient"]);

export const TurnSchema = z.object({
  id: z.string(),
  order: z.number().int(),
  speaker: SpeakerSchema,
  rawSpeakerLabel: z.string(),
  text: z.string(),
  startMs: z.number(),
  /** Audio end of the last word on the stream audio clock (Req 13.2). */
  endMs: z.number().optional(),
  extraction: z.enum(["pending", "done", "failed"]),
});

export const EvidenceSchema = z.object({
  sourceTurnIds: z.array(z.string()).min(1),
  evidence: z.string().min(1),
});

export const MedItemSchema = EvidenceSchema.extend({
  name: z.string().min(1),
  canonical: z.string().optional(),
  dose: z.string().optional(),
  status: z.enum(["current", "planned", "dropped"]),
  unchecked: z.boolean(),
});

export const SymptomItemSchema = EvidenceSchema.extend({
  name: z.string().min(1),
  duration: z.string().optional(),
});

export const VitalItemSchema = EvidenceSchema.extend({
  kind: z.enum(["temperature", "bp", "hr", "rr", "spo2", "weight", "other"]),
  value: z.string().min(1),
});

export const ChiefComplaintSchema = EvidenceSchema.extend({ text: z.string().min(1) });

export const ChartSchema = z.object({
  chiefComplaint: ChiefComplaintSchema.optional(),
  symptoms: z.array(SymptomItemSchema),
  vitals: z.array(VitalItemSchema),
  medications: z.array(MedItemSchema),
  removed: z.array(z.string()),
});

export const ChartPatchSchema = z.object({
  chiefComplaint: ChiefComplaintSchema.optional(),
  symptoms: z.array(SymptomItemSchema).optional(),
  vitals: z.array(VitalItemSchema).optional(),
  medications: z.array(MedItemSchema).optional(),
});

/** ISO calendar date, e.g. 1958-03-14. */
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be an ISO date (YYYY-MM-DD)");
/** Synthetic ID numbers always start with SYN-, so they can never be real (Req 12.4). */
export const SynIdSchema = z.string().regex(/^SYN-.+/, 'must start with "SYN-"');

export const PatientRecordSchema = z.object({
  synthetic: z.literal(true),
  id: z.string().min(1),
  fullName: z.string().min(1),
  birthDate: IsoDateSchema,
  idNumber: SynIdSchema,
  appointment: z.object({ doctor: z.string().min(1), room: z.string().min(1) }),
  age: z.number().int().min(0).max(120),
  conditions: z.array(z.string()),
  medications: z.array(z.object({ name: z.string().min(1), dose: z.string().min(1) })),
  allergies: z.array(z.object({ substance: z.string().min(1), reaction: z.string().min(1) })),
  pastNotes: z.array(z.object({ date: z.string(), text: z.string().min(1) })),
});

export const IdCardSchema = z.object({
  synthetic: z.literal(true),
  label: z.string().min(1),
  idNumber: SynIdSchema,
  fullName: z.string().min(1),
  birthDate: IsoDateSchema,
});

export const CheckInResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("match"), record: PatientRecordSchema }),
  z.object({ kind: z.literal("ambiguous"), candidates: z.array(PatientRecordSchema).min(2) }),
  z.object({ kind: z.literal("none") }),
]);

export const CheckInStateSchema = z.object({
  stage: z.enum(["outside", "inside"]),
  scanning: z.boolean(),
  result: CheckInResultSchema.optional(),
  checkedIn: z.string().optional(),
});

export const WarningSchema = z.object({
  id: z.string(),
  kind: z.enum(["interaction", "allergy"]),
  severity: z.enum(["high", "moderate"]),
  drugs: z.array(z.string()).min(1),
  ruleId: z.string(),
  risk: z.string(),
  acknowledgedAt: z.string().optional(),
  /** Ms from the audio end of the turn that named the drug to when the warning was first derived (Req 13.1). */
  caughtAfterMs: z.number().min(0).optional(),
});

export const WarningSummarySchema = WarningSchema.pick({
  id: true,
  kind: true,
  severity: true,
  drugs: true,
  ruleId: true,
  risk: true,
  acknowledgedAt: true,
  caughtAfterMs: true,
}).extend({ stillOnPlan: z.boolean().optional() });

export const NoteSourceSchema = z.union([
  z.object({ turnId: z.string() }),
  z.object({ recordField: z.string() }),
]);

export const NoteStatementSchema = z.object({
  text: z.string(),
  sources: z.array(NoteSourceSchema),
  evidence: z.string().optional(),
});

export const NoteSchema = z.object({
  subjective: z.array(NoteStatementSchema),
  objective: z.array(NoteStatementSchema),
  assessment: z.array(NoteStatementSchema),
  plan: z.array(NoteStatementSchema),
  warnings: z.array(WarningSummarySchema),
  signedAt: z.string().optional(),
  addenda: z.array(z.object({ at: z.string(), text: z.string() })),
});

export const VisitSchema = z.object({
  id: z.string(),
  state: z.enum(["idle", "listening", "ended", "signed"]),
  demo: z.string().optional(),
  record: PatientRecordSchema.optional(),
  turns: z.array(TurnSchema),
  chart: ChartSchema,
  acknowledgements: z.record(z.string(), z.string()),
  warningsShown: z.array(WarningSchema),
  note: NoteSchema.optional(),
});

export type Speaker = z.infer<typeof SpeakerSchema>;
export type Turn = z.infer<typeof TurnSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type MedItem = z.infer<typeof MedItemSchema>;
export type SymptomItem = z.infer<typeof SymptomItemSchema>;
export type VitalItem = z.infer<typeof VitalItemSchema>;
export type Chart = z.infer<typeof ChartSchema>;
export type ChartPatch = z.infer<typeof ChartPatchSchema>;
export type PatientRecord = z.infer<typeof PatientRecordSchema>;
export type Warning = z.infer<typeof WarningSchema>;
export type WarningSummary = z.infer<typeof WarningSummarySchema>;
export type NoteStatement = z.infer<typeof NoteStatementSchema>;
export type Note = z.infer<typeof NoteSchema>;
export type Visit = z.infer<typeof VisitSchema>;
export type IdCard = z.infer<typeof IdCardSchema>;
export type CheckInResult = z.infer<typeof CheckInResultSchema>;
export type CheckInState = z.infer<typeof CheckInStateSchema>;
