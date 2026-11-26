// Rule table (design section 8, Req 6.1, 6.15, 6.16). Deterministic data; no LLM input anywhere.
// The table is for demonstration, not clinical use. Each rule claims nothing beyond its `source`.
import { DRUGS, INTERACTION_CLASSES, clean, type DrugEntry } from "./drugs";

export type Severity = "high" | "moderate";

export interface Rule {
  id: string;
  /** Side A and side B: a canonical drug name or an interaction class name. */
  a: string;
  b: string;
  severity: Severity;
  /** One line shown to the doctor. States the risk only (Req 6.14). */
  risk: string;
  /** Public reference: FDA drug label or standard interaction reference (Req 6.15). */
  source: string;
  /** Internal note, never shown. */
  note?: string;
}

export interface AllergyClass {
  id: string;
  label: string;
  /** Words the record or the doctor may use for the class. */
  aliases: string[];
  /** Canonical drug names. */
  members: string[];
  source: string;
}

export interface Tables {
  drugs: DrugEntry[];
  /** Declared interaction classes. */
  classes: string[];
  rules: Rule[];
  allergyClasses: AllergyClass[];
}

const r = (
  id: string,
  a: string,
  b: string,
  severity: Severity,
  risk: string,
  source: string,
  note?: string,
): Rule => ({ id, a, b, severity, risk, source, ...(note ? { note } : {}) });

export const RULES: Rule[] = [
  r("R01", "warfarin", "nsaid", "high", "Higher risk of bleeding",
    "FDA label: Coumadin (warfarin sodium) tablets, Drug Interactions (NSAIDs, antiplatelet effect)"),
  r("R02", "warfarin", "aspirin", "high", "Higher risk of bleeding",
    "FDA label: Coumadin (warfarin sodium) tablets, Drug Interactions (aspirin and other antiplatelet drugs)"),
  r("R03", "warfarin", "metronidazole", "high", "Raises INR, higher risk of bleeding",
    "FDA label: Flagyl (metronidazole) tablets, Drug Interactions (warfarin, prolonged prothrombin time)"),
  r("R04", "warfarin", "amiodarone", "high", "Raises INR, higher risk of bleeding",
    "FDA label: Pacerone (amiodarone HCl) tablets, Drug Interactions (warfarin, prothrombin time increase)"),
  r("R05", "ssri", "nsaid", "moderate", "Higher risk of gastrointestinal bleeding",
    "FDA label: Zoloft (sertraline) tablets, Warnings and Precautions: Abnormal Bleeding (NSAIDs, aspirin)"),
  r("R06", "ssri", "tramadol", "high", "Risk of serotonin syndrome",
    "FDA label: Ultram (tramadol HCl) tablets, Drug Interactions: Serotonergic drugs including SSRIs"),
  r("R07", "ssri", "maoi", "high", "Risk of serotonin syndrome",
    "FDA label: Zoloft (sertraline) tablets, Contraindications: MAOIs"),
  r("R08", "ace_inhibitor", "nsaid", "moderate", "Reduced blood pressure effect and risk of kidney injury",
    "FDA label: Zestril (lisinopril) tablets, Drug Interactions: Non-steroidal anti-inflammatory agents"),
  r("R09", "ace_inhibitor", "spironolactone", "high", "Risk of high potassium",
    "FDA label: Zestril (lisinopril) tablets, Drug Interactions: Agents increasing serum potassium (potassium-sparing diuretics)"),
  r("R10", "ace_inhibitor", "potassium", "moderate", "Risk of high potassium",
    "FDA label: Zestril (lisinopril) tablets, Drug Interactions: Potassium supplements"),
  r("R11", "simvastatin", "clarithromycin", "high", "Risk of muscle damage",
    "FDA label: Zocor (simvastatin) tablets, Contraindications: strong CYP3A4 inhibitors including clarithromycin"),
  r("R12", "sildenafil", "nitrate", "high", "Risk of severe low blood pressure",
    "FDA label: Viagra (sildenafil citrate) tablets, Contraindications: organic nitrates"),
  r("R13", "digoxin", "amiodarone", "high", "Risk of digoxin toxicity",
    "FDA label: Lanoxin (digoxin) tablets, Drug Interactions (amiodarone raises serum digoxin concentration)"),
  r("R14", "digoxin", "verapamil", "moderate", "Risk of digoxin toxicity and slow heart rate",
    "FDA label: Lanoxin (digoxin) injection, Drug Interactions 7.2 (verapamil increases digoxin AUC) and 7.3 (calcium channel blockers: additive AV node effects, bradycardia)"),
  r("R15", "lithium", "nsaid", "high", "Risk of lithium toxicity",
    "FDA label: Lithium carbonate tablets and capsules, Warnings and Precautions / Drug Interactions (NSAIDs raise lithium levels)"),
  r("R16", "lithium", "ace_inhibitor", "moderate", "Risk of lithium toxicity",
    "FDA label: Zestril (lisinopril) tablets, Drug Interactions 7.5 Lithium (lithium toxicity reported with ACE inhibitors)"),
  r("R17", "methotrexate", "sulfamethoxazole", "high", "Risk of bone marrow suppression",
    "FDA label: Trexall (methotrexate) tablets, Drug Interactions: trimethoprim/sulfamethoxazole",
    "Sulfamethoxazole stands for the co-trimoxazole combination."),
  r("R18", "clopidogrel", "omeprazole", "moderate", "May reduce the effect of clopidogrel",
    "FDA label: Plavix (clopidogrel) tablets, Warnings and Precautions: Diminished effectiveness with CYP2C19 inhibitors such as omeprazole"),
  r("R19", "opioid", "benzodiazepine", "high", "Risk of slowed breathing and sedation",
    "FDA Drug Safety Communication, 31 Aug 2016, and boxed warning in opioid analgesic labels: concomitant use with benzodiazepines"),
  r("R20", "beta_blocker", "verapamil", "high", "Risk of slow heart rate and heart block",
    "FDA label: Verapamil hydrochloride extended-release capsules (Mylan Institutional), Drug Interactions: Beta-Blockers (excess bradycardia and AV block reported)"),
];

export const ALLERGY_CLASSES: AllergyClass[] = [
  {
    id: "penicillins",
    label: "penicillins",
    aliases: ["penicillin", "penicillin class", "penicillin antibiotics", "pcn"],
    members: ["penicillin", "amoxicillin", "ampicillin", "amoxicillin-clavulanate", "piperacillin", "flucloxacillin"],
    source: "FDA label: Amoxil (amoxicillin), Contraindications: hypersensitivity to penicillins",
  },
  {
    id: "sulfonamides",
    label: "sulfonamides",
    aliases: ["sulfa", "sulfa drugs", "sulpha", "sulfonamide", "sulfonamide antibiotics"],
    members: ["sulfamethoxazole", "sulfadiazine", "sulfasalazine"],
    source: "FDA label: Bactrim (sulfamethoxazole and trimethoprim), Contraindications: sulfonamide hypersensitivity",
  },
  {
    id: "nsaids",
    label: "NSAIDs",
    aliases: ["nsaid", "nsaids", "non steroidal anti inflammatory drugs", "anti inflammatories"],
    members: ["ibuprofen", "naproxen", "diclofenac", "ketorolac", "meloxicam", "celecoxib", "indomethacin", "aspirin"],
    source: "FDA label: Motrin (ibuprofen) tablets, Contraindications: hypersensitivity to NSAIDs, including aspirin-sensitive reactions",
  },
];

export const DEFAULT_TABLES: Tables = {
  drugs: DRUGS,
  classes: INTERACTION_CLASSES,
  rules: RULES,
  allergyClasses: ALLERGY_CLASSES,
};

/**
 * Check the tables at load time (Req 6.15, 6.16). Returns a list of problems; empty means well-formed.
 * Problems: duplicate rule id or rule, unknown side, empty class, missing source or risk, bad severity,
 * a name claimed by two drugs, a drug naming an undeclared class.
 */
export function validateRules(tables: Tables = DEFAULT_TABLES): string[] {
  const problems: string[] = [];
  const canon = new Set<string>();
  const seenKeys = new Map<string, string>();
  for (const drug of tables.drugs) {
    if (canon.has(drug.canonical)) problems.push(`duplicate drug: ${drug.canonical}`);
    canon.add(drug.canonical);
    for (const key of [drug.canonical, ...drug.aliases]) {
      const k = clean(key);
      if (k === "") problems.push(`empty name for drug: ${drug.canonical}`);
      const owner = seenKeys.get(k);
      if (owner !== undefined && owner !== drug.canonical) {
        problems.push(`name "${k}" maps to both ${owner} and ${drug.canonical}`);
      }
      seenKeys.set(k, drug.canonical);
    }
  }
  const declared = new Set(tables.classes);
  if (declared.size !== tables.classes.length) problems.push("duplicate class declaration");
  for (const c of declared) {
    if (canon.has(c)) problems.push(`class name is also a drug name: ${c}`);
    if (!tables.drugs.some((x) => x.classes.includes(c))) problems.push(`empty class: ${c}`);
  }
  for (const drug of tables.drugs) {
    for (const c of drug.classes) {
      if (!declared.has(c)) problems.push(`drug ${drug.canonical} names undeclared class: ${c}`);
    }
  }

  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const rule of tables.rules) {
    if (ids.has(rule.id)) problems.push(`duplicate rule id: ${rule.id}`);
    ids.add(rule.id);
    for (const side of [rule.a, rule.b]) {
      if (!canon.has(side) && !declared.has(side)) problems.push(`rule ${rule.id} names unknown drug or class: ${side}`);
    }
    if (rule.a === rule.b) problems.push(`rule ${rule.id} pairs a side with itself: ${rule.a}`);
    const pairKey = [rule.a, rule.b].sort().join("|");
    if (pairs.has(pairKey)) problems.push(`duplicate rule for ${pairKey}`);
    pairs.add(pairKey);
    if (rule.source.trim() === "") problems.push(`rule ${rule.id} has no source`);
    if (rule.risk.trim() === "") problems.push(`rule ${rule.id} has no risk text`);
    if (rule.severity !== "high" && rule.severity !== "moderate") problems.push(`rule ${rule.id} has bad severity`);
  }

  const classIds = new Set<string>();
  for (const ac of tables.allergyClasses) {
    if (classIds.has(ac.id)) problems.push(`duplicate allergy class: ${ac.id}`);
    classIds.add(ac.id);
    if (ac.members.length === 0) problems.push(`empty allergy class: ${ac.id}`);
    for (const m of ac.members) {
      if (!canon.has(m)) problems.push(`allergy class ${ac.id} names unknown drug: ${m}`);
    }
    if (ac.source.trim() === "") problems.push(`allergy class ${ac.id} has no source`);
  }
  return problems;
}
