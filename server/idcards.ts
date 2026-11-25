import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { IdCardSchema, type IdCard } from "../shared/schema";

/** An ID card file that cannot be used; names the file and the field (Req 12.4, 12.9). */
export class IdCardLoadError extends Error {
  constructor(
    public readonly file: string,
    public readonly field: string | undefined,
    detail: string,
  ) {
    super(`ID card ${file}${field ? `, field "${field}"` : ""}: ${detail}`);
    this.name = "IdCardLoadError";
  }
}

export async function loadIdCard(file: string): Promise<IdCard> {
  const name = path.basename(file);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new IdCardLoadError(name, undefined, "file is missing or unreadable");
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new IdCardLoadError(name, undefined, "not valid JSON");
  }
  const parsed = IdCardSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new IdCardLoadError(name, issue.path.join(".") || undefined, issue.message);
  }
  return parsed.data;
}

export async function loadAllIdCards(dir: string): Promise<IdCard[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  } catch {
    throw new IdCardLoadError(path.basename(dir), undefined, "directory is missing or unreadable");
  }
  return Promise.all(names.map((n) => loadIdCard(path.join(dir, n))));
}
