// Records and signed notes as JSON files. Every write goes to a temporary file first and is then renamed,
// so a crash never leaves a half-written file (Req 9.8). No audio is ever stored (Req 9.11).
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { addToPastNotes } from "../shared/note";
import { NoteSchema, PatientRecordSchema, TurnSchema } from "../shared/schema";
import type { Note, PatientRecord, Turn } from "../shared/schema";

/** The file operations the store needs; tests replace them to simulate a failing disk. */
export interface FileOps {
  writeFile: (file: string, data: string) => Promise<void>;
  rename: (from: string, to: string) => Promise<void>;
  rm: (file: string) => Promise<void>;
}

export const realFileOps: FileOps = {
  writeFile: (file, data) => writeFile(file, data, "utf8"),
  rename,
  rm: (file) => rm(file, { force: true }),
};

/** Ids become file names, so they may hold only these characters (no path separators, no dots). */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;

export class StoreError extends Error {
  constructor(
    public readonly kind: "not-found" | "conflict" | "write-failed",
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}

let counter = 0;

/** Write temp file, then rename over the target. A failure removes the temp file and leaves the target as it was. */
export async function writeJsonAtomic(file: string, data: unknown, ops: FileOps = realFileOps): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${counter++}.tmp`;
  try {
    await ops.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`);
    await ops.rename(tmp, file);
  } catch (err) {
    await ops.rm(tmp).catch(() => undefined);
    throw err;
  }
}

/** What is stored for a signed note: the note and the full transcript of the visit (Req 9.11). */
export const StoredNoteSchema = z.object({
  patientId: z.string(),
  visitId: z.string(),
  note: NoteSchema,
  transcript: z.array(TurnSchema),
});
export type StoredNote = z.infer<typeof StoredNoteSchema>;

export const SignedNoteBodySchema = z.object({
  patientId: z.string().regex(SAFE_ID, "must be letters, digits, - or _"),
  visitId: z.string().regex(SAFE_ID, "must be letters, digits, - or _"),
  note: NoteSchema.refine((n) => typeof n.signedAt === "string" && n.signedAt.length > 0, {
    message: "a signed note needs signedAt",
    path: ["signedAt"],
  }),
  turns: z.array(TurnSchema),
});
export type SignedNoteBody = z.infer<typeof SignedNoteBodySchema>;

export interface Store {
  readRecord(id: string): Promise<PatientRecord>;
  saveSignedNote(body: SignedNoteBody): Promise<{ path: string }>;
}

export function createStore(dataDir: string, ops: FileOps = realFileOps): Store {
  const recordFile = (id: string) => path.join(dataDir, "patients", `${id}.json`);
  const noteFile = (patientId: string, visitId: string) => path.join(dataDir, "notes", patientId, `${visitId}.json`);

  async function readRecord(id: string): Promise<PatientRecord> {
    if (!SAFE_ID.test(id)) throw new StoreError("not-found", "no such patient");
    let raw: string;
    try {
      raw = await readFile(recordFile(id), "utf8");
    } catch {
      throw new StoreError("not-found", "no such patient");
    }
    const parsed = PatientRecordSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new StoreError("write-failed", `patient file ${id}.json is invalid`);
    return parsed.data;
  }

  async function existingNote(file: string): Promise<Note | undefined> {
    let raw: string;
    try {
      raw = await readFile(file, "utf8");
    } catch {
      return undefined;
    }
    const parsed = StoredNoteSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.note : undefined;
  }

  return {
    readRecord,

    /**
     * Store the signed note with its transcript, then add it to the patient's past notes (Req 7.16). Resolves
     * only when both files are written (Req 7.18). A second signature with a different time never replaces the
     * original; the same note with an addendum does (Req 7.15).
     */
    async saveSignedNote(body) {
      const record = await readRecord(body.patientId);
      const file = noteFile(body.patientId, body.visitId);
      const before = await existingNote(file);
      if (before && before.signedAt !== body.note.signedAt) {
        throw new StoreError("conflict", "this visit already has a signed note");
      }
      const stored: StoredNote = { patientId: body.patientId, visitId: body.visitId, note: body.note, transcript: body.turns as Turn[] };
      try {
        await writeJsonAtomic(file, stored, ops);
        await writeJsonAtomic(recordFile(body.patientId), addToPastNotes(record, body.note), ops);
      } catch {
        if (!before) await ops.rm(file).catch(() => undefined);
        throw new StoreError("write-failed", "the signed note could not be saved");
      }
      return { path: path.relative(dataDir, file) };
    },
  };
}
