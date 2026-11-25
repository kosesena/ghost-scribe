import { readFileSync } from "node:fs";
// Live end-to-end check (Claude Code, 25 Nov): real LLM Gateway extraction -> filterPatch -> mergeChart -> rule table.
// Reads ASSEMBLYAI_API_KEY from .env.local and never prints it. usage: npx tsx scripts/live-e2e.mts
import { fileURLToPath } from "node:url";
const R = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const { createGateway } = await import(`${R}/server/llm.ts`);
const { buildExtractionMessages, extractionJsonSchema, EXTRACTION_SCHEMA_NAME } = await import(`${R}/server/prompts.ts`);
const { filterPatch, mergeChart, normaliseMedications, EMPTY_CHART } = await import(`${R}/shared/chart.ts`);
const { medicationsToCheck } = await import(`${R}/shared/visit.ts`);
const { checkMedications } = await import(`${R}/shared/check.ts`);
const { ChartPatchSchema } = await import(`${R}/shared/schema.ts`);
const line = readFileSync(`${R}/.env.local`, "utf8").split("\n").find((l) => l.startsWith("ASSEMBLYAI_API_KEY="))!;
const key = line.slice(19).trim().replace(/^["']|["']$/g, "");
const turns = [
  { id: "t1", order: 1, speaker: "doctor", rawSpeakerLabel: "A", text: "What brings you in today?", startMs: 0, extraction: "done" },
  { id: "t2", order: 2, speaker: "patient", rawSpeakerLabel: "B", text: "My right knee has ached for about a week. I was thinking of taking ibuprofen for it. I take warfarin, five milligrams a day.", startMs: 2000, extraction: "pending" },
];
for (const model of ["gpt-6-luna", "qwen3.5-4b-32k-fast"]) {
  const gw = createGateway({ apiKey: key, model });
  const t0 = Date.now();
  try {
    const raw = await gw.chat({ messages: buildExtractionMessages({ turnId: "t2", turns: turns.map(({ id, order, speaker, text }) => ({ id, order, speaker, text })), chart: EMPTY_CHART }), schemaName: EXTRACTION_SCHEMA_NAME, schema: extractionJsonSchema });
    const parsed = ChartPatchSchema.safeParse(raw);
    if (!parsed.success) { console.log(model, "schema mismatch:", JSON.stringify(raw).slice(0, 300)); continue; }
    const { patch, dropped } = filterPatch(normaliseMedications(parsed.data), turns as never);
    const chart = mergeChart(EMPTY_CHART, patch);
    const warnings = checkMedications(medicationsToCheck(chart));
    console.log(`${model} (${Date.now() - t0} ms): meds=${chart.medications.map((m: any) => `${m.canonical ?? m.name}/${m.status}`).join(", ")}; symptoms=${chart.symptoms.map((s: any) => s.name).join(", ")}; dropped=${dropped.length}; WARNINGS=${warnings.map((w: any) => `${w.ruleId} ${w.severity} ${w.drugs.join("+")}`).join("; ") || "none"}`);
  } catch (e) { console.log(model, "ERROR", String((e as Error).message).replaceAll(key, "[key]")); }
}
