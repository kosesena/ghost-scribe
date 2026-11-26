// Writes data/demos/visit-N/visit-N.turns.json from each script (task 10.1, 10.5), or checks that the files are
// current with `--check`. The audio comes from scripts/demo-voices.py; this does not touch it.
//
//   npx tsx scripts/demo-files.ts           write
//   npx tsx scripts/demo-files.ts --check   exit 1 when a file is out of date
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEMOS, parseScript, scriptToTurns } from "../shared/demo";

const dir = path.resolve(import.meta.dirname, "../data/demos");
const check = process.argv.includes("--check");
let stale = false;

for (const demo of DEMOS) {
  const base = path.join(dir, demo.id, demo.id);
  const turns = scriptToTurns(parseScript(readFileSync(`${base}.script.md`, "utf8")));
  const next = `${JSON.stringify(turns, null, 2)}\n`;
  let current = "";
  try {
    current = readFileSync(`${base}.turns.json`, "utf8");
  } catch {
    /* not written yet */
  }
  if (current === next) continue;
  if (check) {
    stale = true;
    console.error(`${demo.id}.turns.json is out of date`);
  } else {
    writeFileSync(`${base}.turns.json`, next);
    console.log(`wrote ${demo.id}.turns.json (${turns.length} turns)`);
  }
}
process.exit(stale ? 1 : 0);
