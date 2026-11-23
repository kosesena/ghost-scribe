// Fails when a requirement marked [PBT] is not cited by a *.property.test.ts file (design section 11).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Ids of criteria in requirements.md whose text (including continuation lines) contains **[PBT]**. */
export function pbtRequirementIds(requirements: string): string[] {
  const ids: string[] = [];
  let current: { id: string; text: string } | null = null;
  const flush = () => {
    if (current && current.text.includes("**[PBT]**")) ids.push(current.id);
    current = null;
  };
  for (const line of requirements.split("\n")) {
    const m = /^(\d+\.\d+)\s/.exec(line);
    if (m) {
      flush();
      current = { id: m[1]!, text: line };
    } else if (current && line.trim() !== "" && !line.startsWith("#")) {
      current.text += "\n" + line;
    } else {
      flush();
    }
  }
  flush();
  return ids;
}

/** Requirement ids cited in the leading comment block of a test file. */
export function citedIds(source: string): string[] {
  const m = /^\s*(?:(?:\/\/[^\n]*\n\s*)+|\/\*[\s\S]*?\*\/)/.exec(source);
  return m ? [...m[0].matchAll(/\b\d+\.\d+\b/g)].map((x) => x[0]) : [];
}

export function missingIds(requirements: string, testSources: string[]): string[] {
  const cited = new Set(testSources.flatMap(citedIds));
  return pbtRequirementIds(requirements).filter((id) => !cited.has(id));
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}

function main(): void {
  const root = join(fileURLToPath(import.meta.url), "..", "..");
  const reqs = readFileSync(join(root, ".kiro/specs/ghost-scribe/requirements.md"), "utf8");
  const sources = listFiles(join(root, "tests"))
    .filter((f) => f.endsWith(".property.test.ts"))
    .map((f) => readFileSync(f, "utf8"));
  const missing = missingIds(reqs, sources);
  if (missing.length > 0) {
    console.error(`[PBT] requirements not cited by any *.property.test.ts: ${missing.join(", ")}`);
    process.exit(1);
  }
  console.log("All [PBT] requirements are cited.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
