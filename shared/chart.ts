// Chart core: pure functions, no LLM call, no I/O (design sections 5 and 7.1).
import { clean, lookup, normalise } from "./drugs";
import type { Chart, ChartPatch, Evidence, MedItem, Turn } from "./schema";

export const EMPTY_CHART: Chart = { symptoms: [], vitals: [], medications: [], removed: [] };

/** Case and whitespace normalisation used to compare evidence with turn text (Req 4.8). */
export function normaliseText(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- filterPatch (3.1)

export type DroppedReason = "unknown-turn" | "unsupported-evidence" | "no-source";

export interface DroppedItem {
  section: "chiefComplaint" | "symptoms" | "vitals" | "medications";
  item: Evidence;
  reason: DroppedReason;
}

export interface FilterResult {
  patch: ChartPatch;
  dropped: DroppedItem[];
}

function judge(item: Evidence, byId: Map<string, string>): DroppedReason | undefined {
  if (item.sourceTurnIds.length === 0) return "no-source";
  const texts: string[] = [];
  for (const id of item.sourceTurnIds) {
    const text = byId.get(id);
    if (text === undefined) return "unknown-turn"; // Req 4.7
    texts.push(text);
  }
  const quote = normaliseText(item.evidence);
  if (quote === "" || !texts.some((t) => t.includes(quote))) return "unsupported-evidence"; // Req 4.8
  return undefined;
}

/** Keep only items whose turn ids exist and whose evidence is a normalised substring of a cited turn. */
export function filterPatch(patch: ChartPatch, turns: readonly Turn[]): FilterResult {
  const byId = new Map(turns.map((t) => [t.id, normaliseText(t.text)]));
  const dropped: DroppedItem[] = [];

  function keepList<T extends Evidence>(section: DroppedItem["section"], list: T[] | undefined): T[] | undefined {
    if (list === undefined) return undefined;
    return list.filter((item) => {
      const reason = judge(item, byId);
      if (reason) dropped.push({ section, item, reason });
      return reason === undefined;
    });
  }

  const out: ChartPatch = {};
  if (patch.chiefComplaint) {
    const reason = judge(patch.chiefComplaint, byId);
    if (reason) dropped.push({ section: "chiefComplaint", item: patch.chiefComplaint, reason });
    else out.chiefComplaint = patch.chiefComplaint;
  }
  const symptoms = keepList("symptoms", patch.symptoms);
  if (symptoms) out.symptoms = symptoms;
  const vitals = keepList("vitals", patch.vitals);
  if (vitals) out.vitals = vitals;
  const medications = keepList("medications", patch.medications);
  if (medications) out.medications = medications;
  return { patch: out, dropped };
}

// ---------------------------------------------------------------- keys and merge (3.3)

export const CHIEF_COMPLAINT_KEY = "chiefComplaint";

/** Medication key: canonical name, or the cleaned lowercase raw name when unknown (design section 5). */
export function medicationKey(m: Pick<MedItem, "name" | "canonical">): string {
  return `medication:${normalise(m.canonical ?? m.name)}`;
}
export function symptomKey(s: { name: string }): string {
  return `symptom:${clean(s.name)}`;
}
export function vitalKey(v: { kind: string }): string {
  return `vital:${v.kind}`;
}

function union(a: readonly string[], b: readonly string[]): string[] {
  return [...new Set([...a, ...b])];
}

function defined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Latest value wins; earlier source turns are kept (Req 5.5). */
function combine<T extends Evidence>(old: T, next: T): T {
  return { ...old, ...defined(next), sourceTurnIds: union(old.sourceTurnIds, next.sourceTurnIds) };
}

function mergeList<T extends Evidence>(
  list: readonly T[],
  incoming: readonly T[] | undefined,
  keyOf: (item: T) => string,
  removed: ReadonlySet<string>,
): T[] {
  const out = new Map<string, T>();
  for (const item of list) out.set(keyOf(item), item);
  for (const item of incoming ?? []) {
    if (item.sourceTurnIds.length === 0) continue; // Req 5.7
    const key = keyOf(item);
    if (removed.has(key)) continue; // Req 4.16
    const old = out.get(key);
    out.set(key, old ? combine(old, item) : { ...item, sourceTurnIds: union([], item.sourceTurnIds) });
  }
  return [...out.values()];
}

/**
 * Pure, keyed, idempotent merge (Req 5.1 to 5.7). Patches only add or update. A medication the doctor stops
 * stays in the list with status "dropped" and keeps its source turns (Req 5.6).
 */
export function mergeChart(chart: Chart, patch: ChartPatch): Chart {
  const removed = new Set(chart.removed);
  const next: Chart = {
    symptoms: mergeList(chart.symptoms, patch.symptoms, symptomKey, removed),
    vitals: mergeList(chart.vitals, patch.vitals, vitalKey, removed),
    medications: mergeList(chart.medications, patch.medications, medicationKey, removed),
    removed: [...chart.removed],
  };
  const cc = patch.chiefComplaint;
  const usable = cc && cc.sourceTurnIds.length > 0 && !removed.has(CHIEF_COMPLAINT_KEY) ? cc : undefined;
  if (chart.chiefComplaint && usable) next.chiefComplaint = combine(chart.chiefComplaint, usable);
  else if (chart.chiefComplaint) next.chiefComplaint = chart.chiefComplaint;
  else if (usable) next.chiefComplaint = { ...usable, sourceTurnIds: union([], usable.sourceTurnIds) };
  return next;
}

/** Doctor action (Req 4.16): remove an item by key and remember the key so a patch cannot re-add it. */
export function removeItem(chart: Chart, key: string): Chart {
  return {
    chiefComplaint: key === CHIEF_COMPLAINT_KEY ? undefined : chart.chiefComplaint,
    symptoms: chart.symptoms.filter((s) => symptomKey(s) !== key),
    vitals: chart.vitals.filter((v) => vitalKey(v) !== key),
    medications: chart.medications.filter((m) => medicationKey(m) !== key),
    removed: union(chart.removed, [key]),
  };
}

// ---------------------------------------------------------------- medication normalisation (3.6)

/** Canonical name from the dictionary; unknown drugs stay as written and are marked unchecked (Req 4.9, 4.10). */
export function normaliseMedications(patch: ChartPatch): ChartPatch {
  if (!patch.medications) return patch;
  return {
    ...patch,
    medications: patch.medications.map((m) => {
      const canonical = lookup(m.name);
      return canonical
        ? { ...m, canonical, unchecked: false }
        : { ...m, canonical: undefined, unchecked: true };
    }),
  };
}

// ---------------------------------------------------------------- ordered queue (3.7)

/**
 * Ordered patch application (Req 4.11). Responses may arrive in any order; a patch is merged only when every
 * earlier turn has been settled. `null` settles a turn that produced no patch (failed or empty).
 */
export class PatchQueue {
  private pending = new Map<number, ChartPatch | null>();
  private next: number;
  chart: Chart;

  constructor(initial: Chart = EMPTY_CHART, firstOrder = 0) {
    this.chart = initial;
    this.next = firstOrder;
  }

  settle(order: number, patch: ChartPatch | null): Chart {
    if (order < this.next || this.pending.has(order)) return this.chart; // duplicate delivery
    this.pending.set(order, patch);
    while (this.pending.has(this.next)) {
      const p = this.pending.get(this.next)!;
      this.pending.delete(this.next);
      if (p) this.chart = mergeChart(this.chart, p);
      this.next += 1;
    }
    return this.chart;
  }
}
