// Drug dictionary (Req 6.12): canonical generics, brand names, spoken variants, class membership.
// Pure data and pure functions. Nothing here reads LLM output.

export interface DrugEntry {
  /** Canonical generic name. */
  canonical: string;
  /** Brand names and common spoken variants that map to the canonical name. */
  aliases: string[];
  /** Interaction classes this drug belongs to (names listed in `INTERACTION_CLASSES`). */
  classes: string[];
}

/** Interaction classes that rule sides may name. Allergy classes are separate (see rules.ts). */
export const INTERACTION_CLASSES: string[] = [
  "nsaid",
  "ssri",
  "maoi",
  "ace_inhibitor",
  "nitrate",
  "opioid",
  "benzodiazepine",
  "beta_blocker",
];

const d = (canonical: string, aliases: string[] = [], classes: string[] = []): DrugEntry => ({
  canonical,
  aliases,
  classes,
});

export const DRUGS: DrugEntry[] = [
  d("warfarin", ["coumadin", "jantoven"]),
  d("aspirin", ["acetylsalicylic acid", "asa", "baby aspirin", "bayer"]),
  d("metronidazole", ["flagyl"]),
  d("amiodarone", ["pacerone", "cordarone"]),
  d("ibuprofen", ["advil", "motrin", "brufen"], ["nsaid"]),
  d("naproxen", ["aleve", "naprosyn"], ["nsaid"]),
  d("diclofenac", ["voltaren"], ["nsaid"]),
  d("ketorolac", ["toradol"], ["nsaid"]),
  d("meloxicam", ["mobic"], ["nsaid"]),
  d("celecoxib", ["celebrex"], ["nsaid"]),
  d("indomethacin", ["indocin"], ["nsaid"]),
  d("sertraline", ["zoloft"], ["ssri"]),
  d("fluoxetine", ["prozac"], ["ssri"]),
  d("citalopram", ["celexa"], ["ssri"]),
  d("escitalopram", ["lexapro"], ["ssri"]),
  d("paroxetine", ["paxil"], ["ssri"]),
  d("fluvoxamine", ["luvox"], ["ssri"]),
  d("tramadol", ["ultram"], ["opioid"]),
  d("phenelzine", ["nardil"], ["maoi"]),
  d("tranylcypromine", ["parnate"], ["maoi"]),
  d("isocarboxazid", ["marplan"], ["maoi"]),
  d("lisinopril", ["zestril", "prinivil"], ["ace_inhibitor"]),
  d("enalapril", ["vasotec"], ["ace_inhibitor"]),
  d("ramipril", ["altace"], ["ace_inhibitor"]),
  d("captopril", ["capoten"], ["ace_inhibitor"]),
  d("benazepril", ["lotensin"], ["ace_inhibitor"]),
  d("spironolactone", ["aldactone"]),
  d("potassium", ["potassium chloride", "klor-con", "k-dur", "kcl"]),
  d("simvastatin", ["zocor"]),
  d("clarithromycin", ["biaxin"]),
  d("sildenafil", ["viagra", "revatio"]),
  d("nitroglycerin", ["nitrostat", "nitro", "glyceryl trinitrate"], ["nitrate"]),
  d("isosorbide mononitrate", ["imdur", "ismo"], ["nitrate"]),
  d("isosorbide dinitrate", ["isordil"], ["nitrate"]),
  d("digoxin", ["lanoxin", "digitalis"]),
  d("verapamil", ["calan", "isoptin"]),
  d("lithium", ["lithobid", "lithium carbonate"]),
  d("methotrexate", ["trexall", "rheumatrex"]),
  d("sulfamethoxazole", [
    "bactrim",
    "septra",
    "co-trimoxazole",
    "cotrimoxazole",
    "sulfamethoxazole-trimethoprim",
    "trimethoprim-sulfamethoxazole",
    "tmp-smx",
  ]),
  d("clopidogrel", ["plavix"]),
  d("omeprazole", ["prilosec"]),
  d("oxycodone", ["oxycontin", "roxicodone"], ["opioid"]),
  d("hydrocodone", ["vicodin", "norco"], ["opioid"]),
  d("morphine", ["ms contin"], ["opioid"]),
  d("codeine", [], ["opioid"]),
  d("fentanyl", ["duragesic"], ["opioid"]),
  d("hydromorphone", ["dilaudid"], ["opioid"]),
  d("alprazolam", ["xanax"], ["benzodiazepine"]),
  d("lorazepam", ["ativan"], ["benzodiazepine"]),
  d("diazepam", ["valium"], ["benzodiazepine"]),
  d("clonazepam", ["klonopin"], ["benzodiazepine"]),
  d("metoprolol", ["lopressor", "toprol-xl", "toprol"], ["beta_blocker"]),
  d("atenolol", ["tenormin"], ["beta_blocker"]),
  d("propranolol", ["inderal"], ["beta_blocker"]),
  d("carvedilol", ["coreg"], ["beta_blocker"]),
  d("bisoprolol", ["zebeta"], ["beta_blocker"]),
  d("penicillin", ["penicillin v", "penicillin vk", "pen-vk", "pcn"]),
  d("amoxicillin", ["amoxil"]),
  d("ampicillin", []),
  d("amoxicillin-clavulanate", ["augmentin", "amoxicillin clavulanate", "co-amoxiclav"]),
  d("piperacillin", []),
  d("flucloxacillin", ["floxapen"]),
  d("sulfadiazine", []),
  d("sulfasalazine", ["azulfidine"]),
  // Known to the dictionary, in no rule. Listed so they are "checked", not "unchecked".
  d("albuterol", ["ventolin", "proair", "salbutamol"]),
  d("loratadine", ["claritin"]),
];

/** Lowercase, trim, and collapse punctuation runs to a single space. Idempotent. */
export function clean(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export type DrugIndex = Map<string, string>;

/** Map from cleaned name or alias to canonical name. First entry wins on collision (validator reports it). */
export function buildIndex(drugs: readonly DrugEntry[]): DrugIndex {
  const index: DrugIndex = new Map();
  for (const drug of drugs) {
    for (const key of [drug.canonical, ...drug.aliases]) {
      const k = clean(key);
      if (k !== "" && !index.has(k)) index.set(k, drug.canonical);
    }
  }
  return index;
}

export const DEFAULT_INDEX: DrugIndex = buildIndex(DRUGS);

/** Canonical generic name, or undefined when the drug is not in the dictionary (Req 6.13). */
export function lookup(name: string, index: DrugIndex = DEFAULT_INDEX): string | undefined {
  return index.get(clean(name));
}

/**
 * Canonical name for a known drug, otherwise the cleaned input. Idempotent and case-insensitive (Req 6.12).
 * A cleaned unknown name never collides with the index, so a second pass returns it unchanged.
 */
export function normalise(name: string, index: DrugIndex = DEFAULT_INDEX): string {
  return lookup(name, index) ?? clean(name);
}

export function isKnownDrug(name: string, index: DrugIndex = DEFAULT_INDEX): boolean {
  return lookup(name, index) !== undefined;
}

/** Interaction classes of a canonical drug name. */
export function classesOf(canonical: string, drugs: readonly DrugEntry[] = DRUGS): string[] {
  return drugs.find((x) => x.canonical === canonical)?.classes ?? [];
}
