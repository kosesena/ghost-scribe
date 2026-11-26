// Writes data/demos/visit-N/visit-N.turns.json from each script and its WAV (task 10.1, 10.5, 13.1), or checks
// that the files are current with `--check`. Text, ids and speakers come from the script; start and end times are
// measured from the WAV (Req 15.5). A demo with no WAV keeps the estimated times. The audio comes from
// scripts/demo-voices.py; this does not touch it.
//
//   npx tsx scripts/demo-files.ts           write
//   npx tsx scripts/demo-files.ts --check   exit 1 when a file is out of date
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEMOS, measureSpeech, parseScript, scriptToTurns, withMeasuredTimes } from "../shared/demo";
import { readWav } from "../client/audio/wav";

const dir = path.resolve(import.meta.dirname, "../data/demos");
const check = process.argv.includes("--check");
let stale = false;

for (const demo of DEMOS) {
  const base = path.join(dir, demo.id, demo.id);
  let turns = scriptToTurns(parseScript(readFileSync(`${base}.script.md`, "utf8")));
  try {
    turns = withMeasuredTimes(turns, measureSpeech(readWav(readFileSync(`${base}.wav`))));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; // no audio yet: estimated times
  }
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
