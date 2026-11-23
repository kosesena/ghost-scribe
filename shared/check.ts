// checkMedications (design section 8, Req 6.2 to 6.8, 6.13, 6.14).
// Pure and deterministic. Inputs are drug names and allergy substances; the only data used besides
// them is the rule table. No LLM output can create, change or suppress a warning.
import type { Warning } from "./schema";
import { DEFAULT_INDEX, buildIndex, clean, lookup, type DrugIndex } from "./drugs";
import { DEFAULT_TABLES, type AllergyClass, type Rule, type Tables } from "./rules";

export type AllergyInput = string | { substance: string };

const indexCache = new WeakMap<Tables["drugs"], DrugIndex>();
function indexFor(tables: Tables): DrugIndex {
  if (tables === DEFAULT_TABLES) return DEFAULT_INDEX;
  let idx = indexCache.get(tables.drugs);
  if (!idx) {
    idx = buildIndex(tables.drugs);
    indexCache.set(tables.drugs, idx);
  }
  return idx;
}

/** True when a canonical drug is the side name itself or belongs to the side's class. */
function onSide(tables: Tables, drug: string, side: string): boolean {
  if (drug === side) return true;
  return tables.drugs.find((x) => x.canonical === drug)?.classes.includes(side) ?? false;
}

function ruleFires(tables: Tables, rule: Rule, x: string, y: string): boolean {
  return (onSide(tables, x, rule.a) && onSide(tables, y, rule.b)) || (onSide(tables, y, rule.a) && onSide(tables, x, rule.b));
}

/** Allergy classes a record substance refers to: by class id, label, alias or member drug. */
function classesForAllergy(tables: Tables, index: DrugIndex, substance: string): AllergyClass[] {
  const key = clean(substance);
  const canonical = lookup(substance, index);
  return tables.allergyClasses.filter(
    (c) =>
      clean(c.id) === key ||
      clean(c.label) === key ||
      c.aliases.some((a) => clean(a) === key) ||
      (canonical !== undefined && c.members.includes(canonical)),
  );
}

const SEVERITY_ORDER = { high: 0, moderate: 1 } as const;

function compareWarnings(a: Warning, b: Warning): number {
  return (
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    cmp(a.ruleId, b.ruleId) ||
    cmp(a.drugs.join("|"), b.drugs.join("|"))
  );
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Warnings for a medication list and a list of recorded allergies.
 * Unknown drugs are skipped here; callers show them as "unchecked" and never as safe (Req 6.13).
 */
export function checkMedications(
  meds: readonly string[],
  allergies: readonly AllergyInput[] = [],
  tables: Tables = DEFAULT_TABLES,
): Warning[] {
  const index = indexFor(tables);
  const known = [...new Set(meds.map((m) => lookup(m, index)).filter((m): m is string => m !== undefined))].sort(cmp);
  const out = new Map<string, Warning>();

  for (let i = 0; i < known.length; i++) {
    for (let j = i + 1; j < known.length; j++) {
      const x = known[i]!;
      const y = known[j]!;
      for (const rule of tables.rules) {
        if (!ruleFires(tables, rule, x, y)) continue;
        const id = `${rule.id}:${x}+${y}`;
        out.set(id, {
          id,
          kind: "interaction",
          severity: rule.severity,
          drugs: [x, y],
          ruleId: rule.id,
          risk: rule.risk,
        });
      }
    }
  }

  const substances = [
    ...new Set(allergies.map((a) => clean(typeof a === "string" ? a : a.substance)).filter((s) => s !== "")),
  ].sort(cmp);
  for (const substance of substances) {
    const classes = classesForAllergy(tables, index, substance);
    const single = lookup(substance, index);
    for (const med of known) {
      const hit = classes.find((c) => c.members.includes(med));
      // An allergy to a single drug outside every class matches that drug only.
      const matchesSingle = classes.length === 0 && single === med;
      if (!hit && !matchesSingle) continue;
      const ruleId = `ALLERGY:${hit ? hit.id : med}`;
      const id = `${ruleId}:${med}`;
      if (out.has(id)) continue; // substances are sorted, so the first one named is stable
      out.set(id, {
        id,
        kind: "allergy",
        severity: "high",
        drugs: [med, substance],
        ruleId,
        risk: `Risk of an allergic reaction (recorded allergy: ${substance})`,
      });
    }
  }

  return [...out.values()].sort(compareWarnings);
}
