import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PatientRecordSchema, type PatientRecord } from "../shared/schema";

export class RecordLoadError extends Error {
  constructor(
    public readonly file: string,
    public readonly field: string | undefined,
    detail: string,
  ) {
    super(`Record ${file}${field ? `, field "${field}"` : ""}: ${detail}`);
    this.name = "RecordLoadError";
  }
}

export async function loadRecord(file: string): Promise<PatientRecord> {
  const name = path.basename(file);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new RecordLoadError(name, undefined, "file is missing or unreadable");
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new RecordLoadError(name, undefined, "not valid JSON");
  }
  const parsed = PatientRecordSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new RecordLoadError(name, issue.path.join(".") || undefined, issue.message);
  }
  return parsed.data;
}

export async function loadAllRecords(dir: string): Promise<PatientRecord[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  } catch {
    throw new RecordLoadError(path.basename(dir), undefined, "directory is missing or unreadable");
  }
  return Promise.all(names.map((n) => loadRecord(path.join(dir, n))));
}
