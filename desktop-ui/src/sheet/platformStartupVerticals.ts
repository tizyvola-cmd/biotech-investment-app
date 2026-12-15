/**
 * Start-up / Patents desk — three independent axes:
 *   1) Indications: disease areas, OR `platform` when the tech is cross-indication
 *      (reusable / plug-and-play). A named therapeutic product for one or more
 *      indications stays under that disease area — never under platform.
 *   2) Modality (start-ups) = treatment modality from Gemini/site:
 *      small molecule, peptide, antibody, ADC, cell/gene/RNA, PROTAC, degraders/glues,
 *      plus ``platform`` when enabling tech has no disease cue.
 *      Patents desk still uses composition-of-matter (oligo / protein / small_mol)
 *      with the same platform fallback.
 *   3) Technologies = delivery families (conjugate, linker, payload, …).
 */
import {
  type PlatformCompany,
  type PlatformFamilyId,
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_SHORT,
} from "./modalityPlatformPatentScreen";

/** Patent-cliff therapeutic areas. Vivid slices first, then the other identified areas. */
export type StartupAreaId =
  | "oncology"
  | "cardio_renal"
  | "immuno_derm"
  | "diabetes_obesity"
  | "neuroscience"
  | "alzheimer"
  | "infectious"
  | "respiratory"
  | "rare"
  | "gastro"
  | "vaccines"
  | "ophthalmology"
  | "womens_health";

/** Top 5 LOE + Alzheimer. These slices keep the vivid colors. */
export const STARTUP_AREA_VIVID: readonly StartupAreaId[] = [
  "oncology",
  "cardio_renal",
  "immuno_derm",
  "diabetes_obesity",
  "neuroscience",
  "alzheimer",
] as const;

/** Other therapeutic areas identified on the desk, after the vivid set. */
export const STARTUP_AREA_EXTENDED: readonly StartupAreaId[] = [
  "infectious",
  "respiratory",
  "rare",
  "gastro",
  "vaccines",
  "ophthalmology",
  "womens_health",
] as const;

export const STARTUP_AREA_ORDER: readonly StartupAreaId[] = [
  ...STARTUP_AREA_VIVID,
  ...STARTUP_AREA_EXTENDED,
] as const;

export const STARTUP_AREA_LABEL: Record<StartupAreaId, { en: string; it: string }> = {
  oncology: { en: "Oncology & haem-onc", it: "Oncologia & emato-onc" },
  cardio_renal: { en: "Cardiovascular & renal", it: "Cardiovascolare & renale" },
  immuno_derm: { en: "Immunology & dermatology", it: "Immunologia & dermatologia" },
  diabetes_obesity: { en: "Diabetes & obesity", it: "Diabete & obesità" },
  neuroscience: { en: "Neuroscience & psychiatry", it: "Neuroscienze & psichiatria" },
  alzheimer: { en: "Alzheimer & neurodegeneration", it: "Alzheimer & neurodegenerazione" },
  infectious: { en: "Infectious diseases", it: "Malattie infettive" },
  respiratory: { en: "Respiratory", it: "Respiratorio" },
  rare: { en: "Rare diseases", it: "Malattie rare" },
  gastro: { en: "Gastroenterology", it: "Gastroenterologia" },
  vaccines: { en: "Vaccines", it: "Vaccini" },
  ophthalmology: { en: "Ophthalmology", it: "Oftalmologia" },
  womens_health: { en: "Women's health", it: "Salute della donna" },
};

export const STARTUP_AREA_COLOR: Record<StartupAreaId, string> = {
  oncology: "#2a78d6",
  cardio_renal: "#eb6834",
  immuno_derm: "#1baf7a",
  diabetes_obesity: "#c98a0b",
  neuroscience: "#7c3aed",
  alzheimer: "#0e7490",
  infectious: "#5c6b7a",
  respiratory: "#6d7f72",
  rare: "#8a7355",
  gastro: "#8d6b5c",
  vaccines: "#5f6e66",
  ophthalmology: "#6a7388",
  womens_health: "#8a6d78",
};

/**
 * Treatment modality for start-ups (Gemini-first).
 * ``platform`` is also a modality slice: enabling tech with no disease cue
 * (same rows as the indication-pie “Platform technology” bucket).
 */
export type StartupModalityId =
  | "small_mol"
  | "peptide"
  | "antibody"
  | "adc"
  | "bispecific"
  | "cell_therapy"
  | "gene_therapy"
  | "rna"
  | "protac"
  | "degrader"
  | "radioligand"
  | "vaccine"
  | "digital_health"
  | "platform";

/** Composition / product modalities (excludes platform). */
export const STARTUP_TREATMENT_MODALITY_ORDER: readonly Exclude<StartupModalityId, "platform">[] = [
  "small_mol",
  "peptide",
  "antibody",
  "adc",
  "bispecific",
  "cell_therapy",
  "gene_therapy",
  "rna",
  "protac",
  "degrader",
  "radioligand",
  "vaccine",
  "digital_health",
] as const;

export const STARTUP_MODALITY_ORDER: readonly StartupModalityId[] = [
  ...STARTUP_TREATMENT_MODALITY_ORDER,
  "platform",
] as const;

export const STARTUP_MODALITY_LABEL: Record<StartupModalityId, { en: string; it: string }> = {
  small_mol: { en: "Small molecules", it: "Small molecules" },
  peptide: { en: "Peptides", it: "Peptidi" },
  antibody: { en: "Antibody", it: "Anticorpo" },
  adc: { en: "ADC", it: "ADC" },
  bispecific: { en: "Bispecific", it: "Bispecific" },
  cell_therapy: { en: "Cell therapy", it: "Cell therapy" },
  gene_therapy: { en: "Gene therapy", it: "Gene therapy" },
  rna: { en: "RNA therapeutics", it: "RNA therapeutics" },
  protac: { en: "PROTAC", it: "PROTAC" },
  degrader: { en: "Degraders & molecular glues", it: "Degraders & molecular glues" },
  radioligand: { en: "Radioligand", it: "Radioligand" },
  vaccine: { en: "Vaccine", it: "Vaccino" },
  digital_health: { en: "Digital Health / AI", it: "Digital Health / AI" },
  platform: { en: "Platform", it: "Platform" },
};

export const STARTUP_MODALITY_COLOR: Record<StartupModalityId, string> = {
  small_mol: "#c98a0b",
  peptide: "#0d9488",
  antibody: "#2a78d6",
  adc: "#7c3aed",
  bispecific: "#1baf7a",
  cell_therapy: "#db2777",
  gene_therapy: "#059669",
  rna: "#0f6e8c",
  protac: "#ea580c",
  degrader: "#b45309",
  radioligand: "#9333ea",
  vaccine: "#0891b2",
  digital_health: "#6366f1",
  platform: "#475569",
};

const STARTUP_MODALITY_IDS = new Set<string>(STARTUP_MODALITY_ORDER);

/** Normalize Gemini / stored labels → desk modality ids. */
export function normalizeStartupModalityId(raw: string | null | undefined): StartupModalityId | null {
  const t = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  if (!t) return null;
  if (STARTUP_MODALITY_IDS.has(t.replace(/ /g, "_"))) {
    return t.replace(/ /g, "_") as StartupModalityId;
  }
  if (/\bplatform(\s+technolog|\s+designation)?\b/.test(t)) return "platform";
  if (/\badc\b|antibody[\s-]?drug|immunoconjugat/.test(t)) return "adc";
  // Before generic antibody — BsAb / BiTE / TCE / cell engagers are their own vertical.
  if (BISPECIFIC_RE.test(t)) return "bispecific";
  if (/\bradioligan|\bradiopharm|\blutetium|\bactini/.test(t)) return "radioligand";
  if (/\bvaccine|\bimmunogen/.test(t)) return "vaccine";
  if (DIGITAL_HEALTH_RE.test(t)) return "digital_health";
  if (/\bprotac\b/.test(t)) return "protac";
  if (/\bmolecular\s*glue|\bdegrader|\blytac|\bautac|\bgli?tac\b/.test(t)) return "degrader";
  if (/\bcell\s*therap|\bcar[\s-]?t\b|\btil\b|\bnk\s*cell|\bstem\s*cell\s*therap/.test(t)) {
    return "cell_therapy";
  }
  if (/\bgene\s*therap|\baav\b|\blentivir|\bcrispr\s*therap|\bgene\s*edit/.test(t)) {
    return "gene_therapy";
  }
  if (
    /\brna\s*therap|\bsirna\b|\baso\b|\bmrna\b|\bantisense|\boligonucleotide|\bnucleic\s*acid/.test(t)
  ) {
    return "rna";
  }
  if (/\bpeptide|\bpeptidomimetic/.test(t)) return "peptide";
  if (/\bantibod|\bmab\b|\bnanobod|\bvhh\b|\bbiologic/.test(t)) return "antibody";
  if (
    /\bsmall\s*mol|\binhibitor|\bactivator|\bagonist|\bantagonist|\bion\s*channel|\bkv\d/.test(t)
  ) {
    return "small_mol";
  }
  // Legacy composition ids from older desk rows / patent heuristics.
  if (t === "oligo") return "rna";
  if (t === "protein") return "antibody";
  return null;
}

/**
 * Digital Health / AI — DTx, SaMD, health apps (word-boundary ``app``, not
 * ``application``), AI drug/clinic tools, health-tech / bioinformatics software.
 * Shared by Start-ups + University (patents/papers) desks.
 */
export const DIGITAL_HEALTH_RE = new RegExp(
  [
    String.raw`\bdigital[\s/-]*health\b`,
    String.raw`\bdigital[\s/-]*therapeut`,
    String.raw`\bdtx\b`,
    String.raw`\bsa[\s/-]*md\b`,
    String.raw`\bsoftware\s+as\s+(?:a\s+)?medical\s+device\b`,
    String.raw`\bm[\s-]?health\b`,
    String.raw`\be[\s-]?health\b`,
    String.raw`\btelemedic`,
    String.raw`\btelehealth\b`,
    String.raw`\bhealth[\s-]?tech\b`,
    String.raw`\bdigital[\s/-]*biomarker\b`,
    String.raw`\bremote[\s/-]*(?:patient[\s/-]*)?monitor`,
    String.raw`\bclinical[\s/-]*decision[\s/-]*support\b`,
    String.raw`\bartificial\s+intelligence\b`,
    String.raw`\bintelligenza\s+artificiale\b`,
    String.raw`\b(?:machine|deep)\s+learning\b`,
    String.raw`\bgenerative\s+ai\b`,
    // "AI health", "AI-driven drug", "AI platform" — not bare Italian "hai"/"mai"
    String.raw`\bai[\s/-]+(?:driven|based|powered|enabled|first)\b`,
    String.raw`\bai[\s/-]+(?:drug|diagnos|clinic|health|medic|therap|pharma|bio|platform|lab|tech|discovery)\b`,
    String.raw`(?:^|[\s·\-_/])ai(?=[\s\-_/]*(?:ltd|limited|lab|labs|inc|corp)\b)`,
    String.raw`\.ai\b`,
    String.raw`\bin\s+silico\b`,
    String.raw`\bcomputational\s+(?:biology|chemistry|drug)\b`,
    String.raw`\bcheminformatics\b`,
    String.raw`\bbioinformatics\b`,
    String.raw`\b(?:mobile|smartphone|web|health|patient|medical|wellness)\s+apps?\b`,
    String.raw`\bapps?\b`,
  ].join("|"),
  "i",
);

/**
 * Bispecific / BiTE / TCE / multi-specific engagers.
 * Standalone ``BiTE``/``bite`` must not match hyphenated brands (LYME-BITE).
 */
export const BISPECIFIC_RE = new RegExp(
  [
    String.raw`\bbi[\s-]?specifics?\b`,
    String.raw`\btrispecifics?\b`,
    String.raw`\bmulti[\s-]?specifics?\b`,
    String.raw`\bdual[\s-]?specifics?\b`,
    String.raw`\bbsab\b`,
    String.raw`\bbi[\s-]tes?\b`, // Bi-TE / Bi TE (separator required)
    // Standalone BiTE — not LYME-BITE / GOOD BITES
    String.raw`(?<![a-z0-9-])bite(?![a-z0-9s])`,
    String.raw`\btce\b`,
    String.raw`\bt[\s-]?cell\s+engag\w*`,
    String.raw`\bcd3[\s/-]?engag\w*`,
    String.raw`\bcd3[\s/-]?x[\s/-]?\w+`,
    String.raw`\bimmune\s+cell\s+engag\w*`,
    String.raw`\bcell\s+engag\w*`,
    String.raw`\bnk\s+cell\s+engag\w*`,
  ].join("|"),
  "i",
);

const TREATMENT_MODALITY_KEYWORDS: Record<
  Exclude<StartupModalityId, "platform" | "digital_health" | "bispecific">,
  string[]
> = {
  adc: ["adc", "antibody-drug", "antibody–drug", "immunoconjugate", "drug conjugate"],
  radioligand: ["radioligand", "radiopharm", "lutetium", "actinium"],
  vaccine: ["vaccine", "immunogen"],
  protac: ["protac"],
  degrader: ["molecular glue", "degrader", "lytac", "autac"],
  cell_therapy: ["cell therapy", "car-t", "car t", "til therapy", "nk cell", "stem cell therapy"],
  gene_therapy: ["gene therapy", "aav", "lentiviral", "gene editing", "crispr therapy"],
  rna: [
    "rna therap",
    "sirna",
    "aso",
    "mrna",
    "antisense",
    "oligonucleotide",
    "nucleic acid",
    "aptamer",
  ],
  peptide: ["peptide", "peptidomimetic"],
  antibody: ["antibody", "antibodies", "mab", "nanobody", "vhh", "monoclonal"],
  small_mol: [
    "small molecule",
    "small-molecule",
    "inhibitor",
    "activator",
    "agonist",
    "antagonist",
    "ion channel",
    "kv7",
    "kinase inhibitor",
    "modulator",
  ],
};

/**
 * Title/head cues for a cellular product (CAR-T, NK, TIL…).
 * Used to demote incidental antibody/inhibitor keywords from claim enumerations.
 */
export const CELL_PRODUCT_TITLE_RE =
  /\b(?:nk\s*cells?|car[\s-]?t\b|tils?\b|cell\s*therap|engineered\s+(?:t|nk)\s*cells?|enhanced\s+nk)\b/i;

/** Text → treatment modality ids (incl. Digital Health when ``app`` / AI health cues). */
export function modalitiesFromTextHeuristic(blob: string): StartupModalityId[] {
  const raw = String(blob || "");
  const text = raw.toLowerCase();
  if (!text.trim()) return [];
  const hits: StartupModalityId[] = [];
  for (const id of STARTUP_TREATMENT_MODALITY_ORDER) {
    if (id === "digital_health") {
      if (DIGITAL_HEALTH_RE.test(text)) hits.push(id);
      continue;
    }
    if (id === "bispecific") {
      if (BISPECIFIC_RE.test(text)) hits.push(id);
      continue;
    }
    if (TREATMENT_MODALITY_KEYWORDS[id].some((phrase) => text.includes(phrase))) {
      hits.push(id);
    }
  }
  // Bispecific antibody / BiTE beats bare antibody as primary when both fire.
  if (hits.includes("bispecific") && hits.includes("antibody")) {
    return [
      "bispecific",
      ...hits.filter((id) => id !== "bispecific" && id !== "antibody"),
      "antibody",
    ];
  }
  // ADC is its own product class — do not also tag bare antibody (carrier) or
  // small_mol (payload / warhead / cytotoxic language inside an ADC abstract).
  // Example: "The clinical landscape of antibody-drug conjugates…".
  if (hits.includes("adc")) {
    return [
      "adc",
      ...hits.filter(
        (id) => id !== "adc" && id !== "antibody" && id !== "small_mol",
      ),
    ];
  }
  // Title-led NK / CAR-T / TIL products: drop claim-list antibody + inhibitor noise.
  // Example: "Enhanced nk cells…" whose claim dump lists “antibody that inactivates C/EBP”.
  const head = raw.slice(0, 220);
  if (hits.includes("cell_therapy") && CELL_PRODUCT_TITLE_RE.test(head)) {
    return hits.filter(
      (id) => id === "cell_therapy" || id === "gene_therapy" || id === "digital_health",
    );
  }
  if (hits.includes("cell_therapy") && hits.includes("antibody")) {
    return hits.filter((id) => id !== "antibody");
  }
  return hits;
}

/** Append Digital Health when text cues match (University patents/papers CoM path). */
export function withDigitalHealthModality(
  modalities: readonly string[],
  blob: string,
): string[] {
  const out = [...modalities];
  if (!DIGITAL_HEALTH_RE.test(String(blob || ""))) return out;
  if (!out.includes("digital_health")) out.push("digital_health");
  return out;
}

/** True when stored vertical / area id already marks the row as platform tech. */
export function companyStoredAsPlatform(row: PlatformCompany): boolean {
  // Gate 1: only trust an explicit platform cue (or verticalSource=platform_cue).
  // A bare stored ``platform`` without cues is legacy dirty fallback → not platform.
  if (String(row.verticalSource || "") === "platform_cue") return true;
  if (String(row.therapeuticArea || "") === "platform" && companyHasPlatformTechnology(row)) {
    return true;
  }
  return String(row.vertical || "") === "platform" && companyHasPlatformTechnology(row);
}

/**
 * Delivery platform with no single disease area. It sits on the indication pie
 * because the same technology can apply across therapeutic areas.
 */
export const STARTUP_PLATFORM_SLICE = "platform" as const;

/** Pie catch-all when there is neither a disease area nor a platform cue. */
export const STARTUP_UNCATEGORIZED = "uncategorized" as const;
export type StartupUncategorizedId = typeof STARTUP_UNCATEGORIZED;

export type StartupAreaPieId = StartupAreaId | typeof STARTUP_PLATFORM_SLICE | StartupUncategorizedId;
export type StartupModalityPieId = StartupModalityId | StartupUncategorizedId;

export const STARTUP_AREA_PIE_ORDER: readonly StartupAreaPieId[] = [
  ...STARTUP_AREA_ORDER,
  STARTUP_PLATFORM_SLICE,
  STARTUP_UNCATEGORIZED,
] as const;

export const STARTUP_AREA_PIE_LABEL: Record<StartupAreaPieId, { en: string; it: string }> = {
  ...STARTUP_AREA_LABEL,
  platform: { en: "Platform technology", it: "Platform technology" },
  uncategorized: { en: "Not yet enriched", it: "Not yet enriched" },
};

export const STARTUP_AREA_PIE_COLOR: Record<StartupAreaPieId, string> = {
  ...STARTUP_AREA_COLOR,
  platform: "#475569",
  uncategorized: "#94a3b8",
};

/**
 * Disease area always wins. Platform slice only when there is no disease cue
 * and the text (or family tags) look like reusable enabling technology.
 */
export function indicationAreaBucket(
  disease: StartupAreaId | null,
  platform: boolean,
): StartupAreaId | typeof STARTUP_PLATFORM_SLICE | null {
  if (disease) return disease;
  if (platform) return STARTUP_PLATFORM_SLICE;
  return null;
}

/**
 * True when text is reusable / plug-and-play platform tech (FDA-style strong cues).
 * Component words alone (ADC, linker, LNP, payload…) do NOT put a row in the
 * platform slice — those are delivery tags; without a disease cue the row stays
 * uncategorized (still on the desk), and with a disease cue it stays in that area.
 */
/** Desk enrichment stub when the filing has no disease named in abstract/claims. */
const NO_DISEASE_PLATFORM_RE =
  /no named disease|platform\s*\/\s*composition filing|composition[- ]of[- ]matter(?:\s+filing)?(?:\s+without|\s*;|\s*—|\s+-)?/i;

export function isPlatformTechnologyText(text: string): boolean {
  const t = String(text || "");
  if (!t.trim()) return false;
  if (areaFromText(t)) return false;
  // Explicit enricher note: filing is enabling tech / CoM without an indication.
  if (NO_DISEASE_PLATFORM_RE.test(t)) return true;
  if (THERAPEUTIC_PRODUCT_CLAIM_RE.test(t) && !PLATFORM_STRONG_RE.test(t)) return false;
  return PLATFORM_STRONG_RE.test(t);
}

/** Product-claim language that should leave the platform slice even with ADC/LNP cues. */
export function isTherapeuticProductClaimText(text: string): boolean {
  return THERAPEUTIC_PRODUCT_CLAIM_RE.test(String(text || ""));
}

export const STARTUP_MODALITY_PIE_ORDER: readonly StartupModalityPieId[] = [
  ...STARTUP_MODALITY_ORDER,
  STARTUP_UNCATEGORIZED,
] as const;

export const STARTUP_MODALITY_PIE_LABEL: Record<StartupModalityPieId, { en: string; it: string }> = {
  ...STARTUP_MODALITY_LABEL,
  uncategorized: { en: "No modality", it: "Senza modality" },
};

export const STARTUP_MODALITY_PIE_COLOR: Record<StartupModalityPieId, string> = {
  ...STARTUP_MODALITY_COLOR,
  uncategorized: "#94a3b8",
};

/** True when ``incorporatedOn`` (ISO) is within the last ``days`` calendar days. */
export function incorporatedWithinDays(iso: string | undefined | null, days: number): boolean {
  const s = String(iso || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return false;
  const t = Date.parse(s.slice(0, 10));
  if (!Number.isFinite(t)) return false;
  const cutoff = Date.now() - days * 86_400_000;
  return t >= cutoff;
}

/** KPI window (last 4 weeks). The opening list uses {@link STARTUP_FORTNIGHT_DAYS}. */
export const STARTUP_RECENT_DAYS = 28;

/** Opening list on Start-ups and Patents: last 2 weeks. */
export const STARTUP_FORTNIGHT_DAYS = 14;

const AREA_RE: Record<StartupAreaId, RegExp> = {
  alzheimer:
    /\b(alzheimer|neurodegener|amyloid|tau|p-?tau|synuclein|parkinson|lewy|huntington|als\b|mnd\b|motor neuron|sma\b|neuromuscular|duchenne|myotonic|fshd|dementia|mci\b|trem2|apoe|lecanemab|donanemab|brainshuttle|ftld|ftd\b|psp\b)\b/i,
  oncology:
    /\b(cancer|oncolog|tumou?rs?|neoplasm|haem(?:ato)?[\s-]?onc|heme|myeloma|leukemia|lymphoma|melanoma|car-?t|immuno-?onc|solid\s+tumou?rs?|abnormal\s+cell\s+growth|kras|lag-?3|pd-?1|pd-?l1|ctla-?4|checkpoint\s+inhibit|oncogene)\b/i,
  cardio_renal:
    /\b(cardio|heart|renal|kidney|ckd|vascular|atrial|thrombo|pah|cholesterol|sglt|hypertension|athero|pcsk9|hyperlipid)\b/i,
  immuno_derm:
    /\b(immun\w*|derm\w*|inflam\w*|lupus|psoria\w*|atopic|asthma|copd|allergy|autoimmun\w*|rheum\w*|cytokine|tnf|il-\d|actinic|keratosis|\bak\b|senescent|senolytic|senotherap|age[\s-]?related|i\s*&\s*i\b)\b/i,
  diabetes_obesity:
    // obesit\w* matches obesity / obesità (a trailing \b after "obesit" would miss "obesity")
    /\b(diabetes|obesit\w*|glp(?:-?1)?|incretin|metabolic|endocrin|insulin|glycaem|glycemic|weight\s*loss|nash|masld|mash)\b/i,
  neuroscience:
    /\b(neuro\w*|psychiatr\w*|ms\b|multiple sclerosis|depression|schizophren\w*|bipolar|cns|epilep\w*|stroke|seizure|cognitive\s+disorder|cognition|gaba\s*a)\b/i,
  infectious:
    /\b(hiv|aids|hcv|hbv|hepatitis|influenza|covid|sars-cov|anti[- ]?vir\w*|antivir\w*|antibiotic|antimicrobial|antibacterial|tuberculosis|\btb\b|malaria|sepsis|infectious\s+disease|viral\s+infection|bacterial\s+infection|intestinal\s+infection)\b/i,
  respiratory:
    /\b(respiratory|cystic\s+fibrosis|pulmonary\s+fibrosis|\bipf\b|bronchiectasis|lung\s+disease)\b/i,
  rare:
    /\b(rare\s+disease|orphan\s+drug|haemophilia|hemophilia|fabry|gaucher|pompe|lysosomal|mucopolysacchar|angioedema)\b/i,
  gastro:
    /\b(gastro(?:enterolog\w*|intestinal)?|ibd|crohn|colitis|celiac|coeliac|cirrhosis|microbiome|hepatic|intestinal)\b/i,
  vaccines: /\b(vaccin\w*|immunis\w*|immuniz\w*)\b/i,
  ophthalmology:
    /\b(ophthalm\w*|glaucoma|macular|retina|retinal|ocular|uveitis|dry\s+eye)\b/i,
  womens_health:
    /\b(endometriosis|fertility|infertility|\bivf\b|menopause|contracepti\w*|preterm|obstetric|women'?s\s+health|polycystic\s+ovary|\bpcos\b|gender\s+medicine)\b/i,
};

/**
 * Platform vs product — aligned with FDA FD&C Act §506K(h)(1) and industry usage:
 * a platform is reproducible tech adapted into *more than one* drug sharing
 * structural elements (LNP, conjugation chemistry, vector, modular linker-payload…).
 *
 * Strong cues → platform even without disease absence (disease still wins in bucket).
 * Component cues → platform only when not a therapeutic product claim.
 * Product-claim cues → keep under therapeutic area / uncategorized, not platform.
 *
 * Deliberately excludes bare biotech|pharma|therapeutics.
 *
 * @see PLATFORM_*_KEYWORDS — same lists for patent Google/OPS queries.
 */

/** FDA / industry: reusable across multiple products (“plug and play”). */
export const PLATFORM_STRONG_KEYWORDS: readonly string[] = [
  "platform technology",
  "platform designation",
  "delivery platform",
  "delivery system",
  "nanoparticle delivery",
  "conjugation platform",
  "formulation platform",
  "linker platform",
  "linker-payload platform",
  "payload platform",
  "mrna platform",
  "gene therapy platform",
  "vector platform",
  "extracellular vesicle",
  "engineered extracellular",
  "plug and play",
  "plug-and-play",
  "modular platform",
  "modular linker",
  "modular scaffold",
  "reusable scaffold",
  "reusable linker",
  "toolbox",
  "toolkit",
  "site-specific conjugation platform",
  "across multiple drugs",
  "across multiple products",
  "more than one drug",
  "multiple candidates",
  "generate multiple",
  "portfolio of adc",
  "platform manufacturing",
  "standardized production",
  "common structural elements",
  "master file",
];

/** Explicit positive platform cues used by classify (Gate 1 audit list). */
export const PLATFORM_POSITIVE_CUES: readonly string[] = PLATFORM_STRONG_KEYWORDS;

/**
 * Enabling / delivery components. Alone they are weak: an ADC *for treating X*
 * is a product; an ADC linker chemistry without indication is a platform.
 */
export const PLATFORM_COMPONENT_KEYWORDS: readonly string[] = [
  "antibody-drug conjugate",
  "antibody drug conjugate",
  "immunoconjugate",
  "adc",
  "conjugate",
  "conjugation",
  "site-specific conjugation",
  "drug-to-antibody ratio",
  "dar",
  "linker",
  "cleavable linker",
  "non-cleavable linker",
  "payload",
  "cytotoxic payload",
  "linker-payload",
  "lipid nanoparticle",
  "lnp",
  "liposome",
  "exosome",
  "nanoparticle",
  "micelle",
  "galnac",
  "nanobody",
  "pegylation",
  "pegylated",
  "protac",
  "molecular glue",
  "degrader",
  "drug delivery",
  "gene delivery",
  "rna delivery",
  "targeted delivery",
  "transcytosis",
  "brainshuttle",
  "fcrn",
  "half-life extension",
  "half life extension",
  "aav vector",
  "viral vector",
  "capsid engineering",
  "lipid formulation",
];

/** Claims that mark a therapeutic *product* for one or more indications. */
export const THERAPEUTIC_PRODUCT_CLAIM_KEYWORDS: readonly string[] = [
  "method of treating",
  "method of treatment",
  "methods of treating",
  "treating a patient",
  "treating a subject",
  "treating a human",
  "treatment of a patient",
  "composition for the treatment",
  "composition for treatment",
  "composition for use in the treatment",
  "use in the treatment",
  "use for the treatment",
  "medicament for the treatment",
  "pharmaceutically acceptable composition for",
  "therapeutic composition for",
  "indicated for the treatment",
  "for the treatment of",
];

function keywordsToAlternation(words: readonly string[]): string {
  return words
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"))
    .join("|");
}

const PLATFORM_STRONG_RE = new RegExp(`\\b(?:${keywordsToAlternation(PLATFORM_STRONG_KEYWORDS)})\\b`, "i");
const PLATFORM_COMPONENT_RE = new RegExp(
  `\\b(?:${keywordsToAlternation(PLATFORM_COMPONENT_KEYWORDS)}|conjugat\\w*|pegylat\\w*|cleavab\\w*|half[\\s-]?life)\\b`,
  "i",
);
const THERAPEUTIC_PRODUCT_CLAIM_RE = new RegExp(
  `\\b(?:${keywordsToAlternation(THERAPEUTIC_PRODUCT_CLAIM_KEYWORDS)})\\b`,
  "i",
);

/** Union used only for therapeutics activity scoring (not platform slice). */
const PLATFORM_TECH_RE = new RegExp(
  `${PLATFORM_STRONG_RE.source}|${PLATFORM_COMPONENT_RE.source}`,
  "i",
);

const DELIVERY_FAMILIES = new Set<string>([
  "conjugate",
  "linker",
  "payload",
  "carrier",
  "barrier",
  "half_life",
]);

const AREA_IDS = new Set<string>(STARTUP_AREA_ORDER);

function companyBlob(row: PlatformCompany): string {
  return [
    row.name,
    ...(row.techHints || []),
    ...(row.families || []),
    ...(row.patentTitles || []),
    ...(row.indications || []),
    ...(row.modalities || []),
    row.indication?.en || "",
    row.indication?.it || "",
    row.therapeuticArea || "",
    row.vertical || "",
    row.technology?.en || "",
    row.technology?.it || "",
    row.valueProposition?.en || "",
    row.valueProposition?.it || "",
    row.pipeline?.en || "",
    row.pipeline?.it || "",
    row.ipSummary?.en || "",
    row.ipSummary?.it || "",
    row.leadCandidate || "",
    row.webSnippet || "",
    row.website || "",
    ...(row.patentNumbers || []),
    ...(row.sicCodes || []),
  ].join(" · ");
}

/** True when name / site / profile cues Digital Health or AI software. */
export function companyLooksDigitalHealth(row: PlatformCompany): boolean {
  const stored = (row.modalities || [])
    .map((id) => normalizeStartupModalityId(String(id)))
    .filter(Boolean);
  if (stored.includes("digital_health")) return true;
  return DIGITAL_HEALTH_RE.test(companyBlob(row));
}

/**
 * Activity kind — separates drug developers from diagnostics / lab tools.
 * Used by the Start-ups desk filter (default: therapeutics).
 */
export type StartupActivityKind =
  | "therapeutics"
  | "diagnostics"
  | "medical_device"
  | "lab_tools"
  | "other";

export const STARTUP_ACTIVITY_ORDER: readonly StartupActivityKind[] = [
  "therapeutics",
  "diagnostics",
  "medical_device",
  "lab_tools",
  "other",
] as const;

export const STARTUP_ACTIVITY_LABEL: Record<StartupActivityKind, { en: string; it: string }> = {
  therapeutics: { en: "Therapeutics", it: "Terapeutici" },
  diagnostics: { en: "Diagnostics", it: "Diagnostici" },
  medical_device: { en: "Medical devices", it: "Dispositivi medici" },
  lab_tools: { en: "Lab tools", it: "Lab tools" },
  other: { en: "Other / unclear", it: "Altro / non chiaro" },
};

export function emptyActivityCounts(): Record<StartupActivityKind, number> {
  return {
    therapeutics: 0,
    diagnostics: 0,
    medical_device: 0,
    lab_tools: 0,
    other: 0,
  };
}

const THERAPEUTIC_RE =
  /\b(therapeut|pharma(?:ceutic)?|biopharm|drug|medicin|vaccine|vaccin|antibody|\bmab\b|\badc\b|pipeline|clinical[- ]stage|preclinical|\bind\b|\bcta\b|small\s*molecule|oligonucleotide|gene\s*therap|cell\s*therap|car-?t|immuno-?onc|agonist|inhibitor|activator|kv\d|ion\s*channel|protac|degrader|treatment\s+of|patients?\s+with)\b/i;

const DIAGNOSTIC_RE =
  /\b(diagnostic|\bdx\b|diagnos|assay|biomarker|companion\s+diagnostic|\bcdx\b|screening\s+test|liquid\s+biopsy|imaging\s+(?:agent|device)|in\s+vitro\s+diagnostic|\bivd\b|patholog|detect(?:ion|or)?\s+of|point[- ]of[- ]care|\bpoc\b)\b/i;

const LAB_TOOL_RE =
  /\b(laboratory|lab\s*tool|lab\s*equip|research\s+tool|reagent|consumable|instrument(?:ation)?|analyser|analyzer|spectromet|sequenc(?:er|ing)\s+kit|kit\s+for|microfluid|organ[- ]on[- ]chip|culture\s+media|labware|bench(?:top)?\s+device|sensor\s+platform|metrolog|measuring\s+instrument)\b/i;

const MEDICAL_DEVICE_RE =
  /\b(medical\s+devices?|dispositiv[oi]\s+medic[oi]|med[\s-]?tech|implant\w*|stent|catheter|catetere|prosthes\w*|protes[ie]\w*|orthopae?dic|ortopedic\w*|pacemaker|defibrillator|hearing\s+aid|apparecchio\s+acustico|surgical|chirurgic\w*|strumento\s+chirurgico|wound\s+(?:dress|care)|dispositiv[oi]\s+impiantabil\w*|endoscop\w*|neurostim\w*)\b/i;

/** UK SIC / IT ATECO that lean diagnostic, device, or lab tools rather than drug R&D. */
const SIC_DIAGNOSTIC = new Set(["26511", "71200"]);
const SIC_LAB_TOOL = new Set(["26511"]);
const SIC_THERAPEUTIC_MFG = new Set(["21100", "21200"]);

function sicDigits(code: string): string {
  return String(code).replace(/\D/g, "");
}

/** UK 32500 / 26600 and IT ATECO 32.50.xx / 26.60.xx (medical instruments, electromedical). */
function isMedicalDeviceSic(code: string): boolean {
  const c = sicDigits(code);
  return c.startsWith("3250") || c.startsWith("2660");
}

function scoreActivityKind(text: string, sic: string[]): Record<StartupActivityKind, number> {
  const scores: Record<StartupActivityKind, number> = {
    therapeutics: 0,
    diagnostics: 0,
    medical_device: 0,
    lab_tools: 0,
    other: 0,
  };
  if (THERAPEUTIC_RE.test(text)) scores.therapeutics += 3;
  if (DIAGNOSTIC_RE.test(text)) scores.diagnostics += 3;
  if (MEDICAL_DEVICE_RE.test(text)) scores.medical_device += 3;
  if (LAB_TOOL_RE.test(text)) scores.lab_tools += 3;
  // Name-only strong cues
  if (/\btherapeutics?\b/i.test(text)) scores.therapeutics += 2;
  if (/\bdiagnostics?\b/i.test(text)) scores.diagnostics += 2;
  if (/\b(pharma|biopharma)\b/i.test(text)) scores.therapeutics += 2;
  if (/\b(consultan|services?|holding|property|farm)\b/i.test(text) && scores.therapeutics < 3) {
    scores.other += 1;
  }
  for (const code of sic) {
    const c = sicDigits(code);
    if (SIC_THERAPEUTIC_MFG.has(c) || c === "72110" || c === "721010") scores.therapeutics += 1;
    if (SIC_DIAGNOSTIC.has(c)) scores.diagnostics += 2;
    if (isMedicalDeviceSic(c)) scores.medical_device += 4;
    if (SIC_LAB_TOOL.has(c)) scores.lab_tools += 2;
  }
  return scores;
}

function pickActivity(scores: Record<StartupActivityKind, number>): StartupActivityKind {
  const ranked = (Object.entries(scores) as [StartupActivityKind, number][])
    .filter(([k]) => k !== "other")
    .sort((a, b) => b[1] - a[1]);
  const best = ranked[0];
  if (!best || best[1] <= 0) return "other";
  if (best[1] < 2) return "other";
  const second = ranked[1]?.[1] ?? 0;
  if (best[1] === second && best[0] !== "therapeutics") {
    if (scores.therapeutics === best[1]) return "therapeutics";
  }
  return best[0];
}

/** Classify free text (patent, paper, or company blob) into an activity. */
export function classifyActivityFromText(text: string): StartupActivityKind {
  const scores = scoreActivityKind(text, []);
  if (classifyAreaFromText(text)) scores.therapeutics += 4;
  if (PLATFORM_TECH_RE.test(text) && scores.diagnostics < 3 && scores.lab_tools < 3) {
    scores.therapeutics += 2;
  }
  return pickActivity(scores);
}

function companyText(...parts: Array<string | null | undefined>): string {
  return parts.filter(Boolean).join("\n");
}

/**
 * A contract research organisation sells studies to other companies.
 * Disease words in that description are the clients' programs, not its own therapeutics.
 */
export function companyIsContractResearch(row: PlatformCompany): boolean {
  const about = companyText(
    row.name,
    row.leadCandidate,
    row.valueProposition?.en,
    row.valueProposition?.it,
    row.technology?.en,
    row.technology?.it,
    row.pipeline?.en,
    row.pipeline?.it,
    row.webSnippet,
  );
  const offersResearch =
    /\b(?:is|are)\s+(?:a\s+|an\s+)?(?:preclinical\s+|full[- ]service\s+)?contract\s+research(?:\s+organi[sz]ation)?\b/i.test(
      about,
    ) ||
    /\bpreclinical\s+contract\s+research\b/i.test(
      companyText(row.name, row.valueProposition?.en, row.valueProposition?.it),
    ) ||
    /\bN\/A\s*\(\s*CRO\s*\)/i.test(about);
  if (offersResearch) return true;
  const noOwnPipeline =
    /\b(?:does not have|has no|without)\s+an?\s+internal\s+(?:therapeutic\s+)?pipeline\b/i.test(about);
  const namesCro = /\b(?:contract\s+research|\bcro\b)/i.test(about);
  return noOwnPipeline && namesCro;
}

/** Classify company as therapeutics / diagnostics / lab tools / other. */
export function classifyStartupActivityKind(row: PlatformCompany): StartupActivityKind {
  if (companyIsContractResearch(row)) return "other";
  const stored = String((row as { activityKind?: string }).activityKind || "").trim();
  if (
    stored === "therapeutics" ||
    stored === "diagnostics" ||
    stored === "medical_device" ||
    stored === "lab_tools" ||
    stored === "other"
  ) {
    return stored;
  }

  // DTx / health apps / AI discovery sit with therapeutics on the Start-ups filter
  // so they are not buried under Other while the modality pie is on.
  if (companyLooksDigitalHealth(row)) return "therapeutics";

  const text = companyBlob(row);
  const sic = (row.sicCodes || []).map((s) => String(s));
  const scores = scoreActivityKind(text, sic);

  const vert = String(row.therapeuticArea || row.vertical || "").trim();
  if (AREA_IDS.has(vert)) scores.therapeutics += 4;

  if (
    (row.families || []).some((f) => DELIVERY_FAMILIES.has(f)) ||
    PLATFORM_TECH_RE.test(text)
  ) {
    if (scores.diagnostics < 3 && scores.lab_tools < 3) scores.therapeutics += 2;
  }

  const picked = pickActivity(scores);
  if (picked !== "other") return picked;
  // Form D / register screens are already biotech-keyword gated.
  const source = String(row.source || "").toLowerCase();
  if (
    source.includes("form_d") ||
    source.includes("us_sec") ||
    source.includes("eu_us") ||
    source.includes("register")
  ) {
    return "therapeutics";
  }
  return "other";
}

/** Therapeutic area from free text, or null when there is no disease cue. */
export function classifyAreaFromText(text: string): StartupAreaId | null {
  return areaFromText(text);
}

function areaFromText(text: string): StartupAreaId | null {
  if (AREA_RE.alzheimer.test(text)) return "alzheimer";
  for (const id of STARTUP_AREA_VIVID) {
    if (id === "alzheimer") continue;
    if (AREA_RE[id].test(text)) return id;
  }
  for (const id of STARTUP_AREA_EXTENDED) {
    if (AREA_RE[id].test(text)) return id;
  }
  return null;
}

/**
 * Lead-product / clinical-primary text — preferred over noisy Gemini indication lists
 * (e.g. Rubedo: RLS-1496 Actinic Keratosis / I&I, not a stale ``oncology`` tag).
 */
export function leadProductIndicationText(row: PlatformCompany): string {
  const primary = row.clinicalPrimary;
  const parts = [
    primary?.indication,
    ...(primary?.conditions || []),
    primary?.briefTitle,
    ...(primary?.interventions || []),
    row.leadCandidate,
    typeof row.indication === "object" ? row.indication?.en || row.indication?.it || "" : row.indication,
  ];
  return parts
    .map((x) => String(x || "").trim())
    .filter(Boolean)
    .join(" · ");
}

/** Therapeutic area or null when there is no disease cue. */
export function classifyStartupArea(row: PlatformCompany): StartupAreaId | null {
  // 1) Lead clinical program wins (CT.gov primary / lead candidate).
  const lead = leadProductIndicationText(row);
  const fromLead = lead ? areaFromText(lead) : null;
  if (fromLead) return fromLead;

  // 2) Stored Gate-1 vertical only when it matches a desk area id.
  const stored = String(row.vertical || "").trim();
  if (stored && AREA_IDS.has(stored)) return stored as StartupAreaId;

  // 3) Broader company blob — skip a lone dirty therapeuticArea when the
  //    indication list is a multi-disease grab-bag that would flip the primary.
  return areaFromText(companyBlob(row));
}

/**
 * True when company text looks like enabling platform tech.
 * Delivery family tags alone are not enough (same rule as Patents desk).
 */
export function companyHasPlatformTechnology(row: PlatformCompany): boolean {
  return isPlatformTechnologyText(companyBlob(row));
}

/**
 * Primary treatment modality, or null when none match.
 * Prefers Gemini-stored ``modalities``; falls back to website/text heuristics;
 * then ``platform`` when the company is enabling tech with no disease cue.
 */
export function classifyStartupModality(row: PlatformCompany): StartupModalityId | null {
  const modalities = startupModalities(row);
  return modalities[0] ?? null;
}

/**
 * Treatment-modality hits. When none match but the company is platform
 * technology (indication-pie platform slice), returns ``["platform"]``.
 */
export function startupModalities(row: PlatformCompany): StartupModalityId[] {
  const stored = (row.modalities || [])
    .map((id) => normalizeStartupModalityId(String(id)))
    .filter((id): id is StartupModalityId => Boolean(id));
  // Prefer concrete treatment modalities over a bare platform tag.
  const treatment = stored.filter((id) => id !== "platform");
  if (treatment.length) return [...new Set(treatment)];
  const hits = modalitiesFromTextHeuristic(companyBlob(row));
  const drugHits = hits.filter((id) => id !== "digital_health");
  // Screen No modality: Digital Health / AI alone, or with weak non-drug-only text noise.
  if (hits.includes("digital_health") && !drugHits.length) return ["digital_health"];
  if (drugHits.length) return hits.includes("digital_health") ? ["digital_health", ...drugHits] : drugHits;
  if (companyLooksDigitalHealth(row)) return ["digital_health"];
  if (stored.includes("platform") || companyHasPlatformTechnology(row) || companyStoredAsPlatform(row)) {
    return ["platform"];
  }
  return [];
}

/**
 * If modalities are empty and the indication bucket is platform technology,
 * promote to the Platform modality (shared by Start-ups + Patents desks).
 */
export function modalitiesWithPlatformFallback(
  modalities: readonly string[],
  area: StartupAreaId | typeof STARTUP_PLATFORM_SLICE | null,
): string[] {
  const normalized = modalities
    .map((id) => normalizeStartupModalityId(String(id)) || String(id).trim())
    .filter(Boolean);
  const treatment = normalized.filter((id) => id !== "platform");
  if (treatment.length) return [...new Set(treatment)];
  if (normalized.includes("platform") || area === STARTUP_PLATFORM_SLICE) return ["platform"];
  return [];
}

/**
 * Patents/papers indication-table modalities: prefer treatment heuristic over
 * composition-of-matter ids (protein → antibody legacy map).
 */
export function deskTreatmentModalitiesFromActivity(
  activityText: string,
  compositionIds: readonly string[],
  area: StartupAreaId | typeof STARTUP_PLATFORM_SLICE | null,
): string[] {
  const treatment = modalitiesFromTextHeuristic(activityText).filter(
    (id) => id !== "digital_health",
  );
  if (treatment.length) {
    return modalitiesWithPlatformFallback(treatment, area);
  }
  return modalitiesWithPlatformFallback(compositionIds, area);
}

/**
 * Gate 1 classification outcome. ``platform`` requires a positive enabling-tech
 * cue (see PLATFORM_STRONG_KEYWORDS / PLATFORM_POSITIVE_CUES). Otherwise
 * ``unknown`` — never a silent platform fallback.
 */
export type StartupVerticalId = StartupAreaId | "platform" | "unknown";
export type VerticalSource = "disease_cue" | "platform_cue" | "ateco" | "none";

export const STARTUP_VERTICAL_ORDER = STARTUP_AREA_ORDER;
export const STARTUP_VERTICAL_LABEL = STARTUP_AREA_LABEL;
export const STARTUP_VERTICAL_COLOR = STARTUP_AREA_COLOR;

export function classifyStartupVerticalDecision(row: PlatformCompany): {
  vertical: StartupVerticalId;
  verticalSource: VerticalSource;
} {
  const stored = String(row.vertical || "").trim();
  if (stored && AREA_IDS.has(stored)) {
    return { vertical: stored as StartupAreaId, verticalSource: "disease_cue" };
  }
  const disease = areaFromText(companyBlob(row));
  if (disease) return { vertical: disease, verticalSource: "disease_cue" };

  if (companyHasPlatformTechnology(row)) {
    return { vertical: "platform", verticalSource: "platform_cue" };
  }
  // ATECO/SIC out-of-scope is a sectorFlag, not a vertical — recorded separately.
  if (String(row.sectorFlag || "") === "out_of_scope") {
    return { vertical: "unknown", verticalSource: "ateco" };
  }
  return { vertical: "unknown", verticalSource: "none" };
}

/** @deprecated prefer classifyStartupVerticalDecision — no silent platform fallback. */
export function classifyStartupVertical(row: PlatformCompany): StartupVerticalId {
  return classifyStartupVerticalDecision(row).vertical;
}

/**
 * Desk country codes for Start-ups / Traction filters.
 * Core registers: UK/IT/US + FR/DE/DK/NL; extra hubs via OpenCorporates.
 */
export type StartupDeskCountry =
  | "it"
  | "uk"
  | "us"
  | "fr"
  | "de"
  | "dk"
  | "nl"
  | "se"
  | "ch"
  | "be"
  | "ie"
  | "es"
  | "il"
  | "ca"
  | "au"
  | "sg"
  | "jp"
  | "kr"
  | "cn";

/** Preferred chip order on Start-ups / Path country filters. */
export const STARTUP_DESK_COUNTRY_ORDER: readonly StartupDeskCountry[] = [
  "uk",
  "us",
  "de",
  "fr",
  "nl",
  "dk",
  "se",
  "ch",
  "ie",
  "be",
  "es",
  "it",
  "il",
  "ca",
  "au",
  "sg",
  "jp",
  "kr",
  "cn",
] as const;

export const STARTUP_DESK_COUNTRY_LABEL: Record<StartupDeskCountry, { en: string; it: string }> = {
  uk: { en: "UK", it: "UK" },
  us: { en: "US", it: "US" },
  de: { en: "Germany", it: "Germania" },
  fr: { en: "France", it: "Francia" },
  nl: { en: "Netherlands", it: "Olanda" },
  dk: { en: "Denmark", it: "Danimarca" },
  se: { en: "Sweden", it: "Svezia" },
  ch: { en: "Switzerland", it: "Svizzera" },
  ie: { en: "Ireland", it: "Irlanda" },
  be: { en: "Belgium", it: "Belgio" },
  es: { en: "Spain", it: "Spagna" },
  it: { en: "Italy", it: "Italia" },
  il: { en: "Israel", it: "Israele" },
  ca: { en: "Canada", it: "Canada" },
  au: { en: "Australia", it: "Australia" },
  sg: { en: "Singapore", it: "Singapore" },
  jp: { en: "Japan", it: "Giappone" },
  kr: { en: "Korea", it: "Corea" },
  cn: { en: "China", it: "Cina" },
};

const STARTUP_DESK_COUNTRY_SET = new Set<string>(STARTUP_DESK_COUNTRY_ORDER);

/** Normalize register / Form D country onto the Start-ups filter codes. */
export function normalizeStartupDeskCountry(
  raw: string | null | undefined,
): StartupDeskCountry | null {
  const c = String(raw || "")
    .trim()
    .toLowerCase();
  if (!c) return null;
  if (c === "it" || c === "italy" || c === "italia") return "it";
  if (c === "uk" || c === "gb" || c === "united kingdom" || c === "great britain") return "uk";
  if (c === "us" || c === "usa" || c === "united states" || c === "united states of america") {
    return "us";
  }
  if (c === "fr" || c === "france") return "fr";
  if (c === "de" || c === "germany" || c === "deutschland") return "de";
  if (c === "dk" || c === "denmark" || c === "danmark") return "dk";
  if (c === "nl" || c === "netherlands" || c === "holland") return "nl";
  if (c === "se" || c === "sweden" || c === "sverige") return "se";
  if (c === "ch" || c === "switzerland" || c === "schweiz" || c === "suisse") return "ch";
  if (c === "be" || c === "belgium" || c === "belgie" || c === "belgique") return "be";
  if (c === "ie" || c === "ireland" || c === "eire") return "ie";
  if (c === "es" || c === "spain" || c === "espana" || c === "españa") return "es";
  if (c === "il" || c === "israel") return "il";
  if (c === "ca" || c === "canada") return "ca";
  if (c === "au" || c === "australia") return "au";
  if (c === "sg" || c === "singapore") return "sg";
  if (c === "jp" || c === "japan") return "jp";
  if (c === "kr" || c === "korea" || c === "south korea" || c === "republic of korea") return "kr";
  if (c === "cn" || c === "china" || c === "prc") return "cn";
  if (STARTUP_DESK_COUNTRY_SET.has(c)) return c as StartupDeskCountry;
  return null;
}

function websiteHost(raw: string | null | undefined): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    return new URL(withScheme).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return s
      .replace(/^https?:\/\//i, "")
      .split("/")[0]
      .replace(/^www\./i, "")
      .toLowerCase();
  }
}

/** Best-effort HQ from website / snippet copy (mirrors platform_company_web). */
function inferWebsiteHqCountryFromText(text: string): StartupDeskCountry | null {
  const blob = text || "";
  const rules: Array<{ code: StartupDeskCountry; re: RegExp }> = [
    {
      code: "us",
      re: /\b(united\s+states|usa\b|u\.s\.a\.|cambridge,\s*ma|boston,\s*ma|san\s+francisco|gaithersburg|frederick,\s*md|maryland|massachusetts|ann\s+arbor|michigan)\b/i,
    },
    {
      code: "uk",
      re: /\b(united\s+kingdom|\buk\b|england|scotland|wales|london|cambridge|oxford|edinburgh)\b/i,
    },
    {
      code: "it",
      re: /\b(italy|italia|milan[o]?|rome|roma|turin|torino|bologna|padova|firenze|genova|napoli)\b/i,
    },
    { code: "fr", re: /\b(france|paris|lyon|marseille|toulouse)\b/i },
    { code: "de", re: /\b(germany|deutschland|berlin|munich|m[uü]nchen|hamburg|heidelberg)\b/i },
    { code: "nl", re: /\b(netherlands|holland|amsterdam|leiden|utrecht)\b/i },
    { code: "dk", re: /\b(denmark|danmark|copenhagen|k[oø]benhavn)\b/i },
    { code: "ch", re: /\b(switzerland|schweiz|suisse|zurich|basel|geneva)\b/i },
    { code: "es", re: /\b(spain|españa|barcelona|madrid|valencia)\b/i },
  ];
  const scores = new Map<StartupDeskCountry, number>();
  for (const rule of rules) {
    const hits = blob.match(new RegExp(rule.re.source, "gi"));
    if (hits?.length) scores.set(rule.code, (scores.get(rule.code) || 0) + hits.length);
  }
  if (!scores.size) return null;
  return [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

const NAME_STOP = new Set([
  "ltd",
  "limited",
  "llc",
  "inc",
  "corp",
  "corporation",
  "plc",
  "gmbh",
  "srl",
  "spa",
  "sas",
  "bv",
  "the",
  "and",
  "for",
  "group",
  "company",
  "co",
  "societa",
  "società",
  "responsabilita",
  "responsabilità",
  "limitata",
  "italy",
  "italia",
  "uk",
  "usa",
  "institute",
  "research",
  "therapeutics",
  "biologics",
  "biosciences",
  "biotech",
  "pharma",
  "pharmaceuticals",
  "sciences",
  "life",
  "health",
  "home",
  "about",
  "contact",
  "menu",
  "news",
]);

function significantNameTokens(raw: string): Set<string> {
  const out = new Set<string>();
  for (const tok of String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)) {
    if (tok.length < 3 || NAME_STOP.has(tok)) continue;
    out.add(tok);
  }
  return out;
}

/**
 * Brand shown on the attached website (host stem or first branded phrase in the snippet).
 * Used when an Italian SRL row sucked in a US clinical site (Nano Research → BlueWillow).
 */
export function startupWebsiteBrand(row: PlatformCompany): string | null {
  const host = websiteHost(row.website);
  if (!host) return null;
  const snippet = String(row.webSnippet || "");
  // "Home – BlueWillow Biologics" / "BlueWillow Biologics’ NanoVax"
  const titled = snippet.match(
    /(?:home\s*[–—\-|:]\s*|about\s+)?([A-Z][A-Za-z0-9&.''’\-]+(?:\s+[A-Z][A-Za-z0-9&.''’\-]+){0,4})\s*(?:biologics|therapeutics|biosciences|pharma|inc\.?|corp\.?)?/i,
  );
  if (titled?.[1]) {
    const brand = titled[1]
      .replace(/\b(home|menu|company|about|contact|news)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (brand.length >= 3 && !/^(www|http)/i.test(brand)) {
      const withSuffix = snippet.match(
        new RegExp(
          `${brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s+(?:Biologics|Therapeutics|Biosciences|Pharma|Inc\\.?|Corp\\.?))?`,
          "i",
        ),
      );
      return (withSuffix?.[0] || brand).trim();
    }
  }
  const stem = host.split(".")[0] || "";
  if (stem.length >= 3 && stem !== "www") {
    return stem.charAt(0).toUpperCase() + stem.slice(1);
  }
  return null;
}

/** True when registry legal name and website brand share almost no significant tokens. */
export function startupWebsiteBrandMismatch(row: PlatformCompany): boolean {
  const brand = startupWebsiteBrand(row);
  if (!brand) return false;
  const registry = significantNameTokens(String(row.name || ""));
  const site = significantNameTokens(`${brand} ${websiteHost(row.website)}`);
  if (!registry.size || !site.size) return false;
  for (const tok of site) {
    if (registry.has(tok)) return false;
  }
  return true;
}

/**
 * Local SRL/Ltd row that sucked in a foreign ``*.therapeutics.com`` (or similar)
 * clinical brand — show the website HQ, not the registry country badge.
 */
function foreignUsBrandOnLocalRegistry(row: PlatformCompany, blob: string): boolean {
  const host = websiteHost(row.website);
  if (!host) return false;
  if (/\.(it|co\.uk|org\.uk|fr|de|nl|dk|eu)\b/i.test(host)) return false;
  const localForm = /\b(s\.?\s*r\.?\s*l\.?|ltd\.?|limited|gmbh|s\.?\s*a\.?\s*s\.?|b\.?\s*v\.?)\b/i.test(
    String(row.name || ""),
  );
  if (!localForm) return false;
  if (/\b(therapeutics|pharma|biosciences|biotech|life|biologics)\.com\b/i.test(host)) return true;
  const sponsorUs = /\binc\.?\b|\bcorp\.?\b/i.test(String(row.clinicalPrimary?.leadSponsor || ""));
  if (sponsorUs && /\.com\b/i.test(host)) return true;
  // Nano Research Institute S.R.L. + bluewillow.com clinical US brand
  if (
    /\.com\b/i.test(host) &&
    startupWebsiteBrandMismatch(row) &&
    (/\bclinical[-\s]?stage\b/i.test(blob) ||
      /phase\s*[i1-3]/i.test(blob) ||
      Number(row.clinicalCount || 0) > 0 ||
      Boolean(row.clinicalPrimary?.nctId) ||
      /^(clinical|phase[123]|ph[123]|approved)$/i.test(
        String(row.developmentStage || "")
          .trim()
          .replace(/\s+/g, ""),
      ))
  ) {
    return true;
  }
  return (
    /\.com\b/i.test(host) &&
    /\bclinical[-\s]?stage\b/i.test(blob) &&
    /\b(therapeutics|pharmaceuticals|biologics|biotech|inc\.?|corp\.?)\b/i.test(blob)
  );
}

/**
 * Country badge / chrome for Start-ups cards.
 * Nasdaq ticker or a foreign website brand on an IT/UK registry row → website HQ
 * (so CARTESIAN S.R.L. + cartesiantherapeutics.com shows US, not IT).
 */
export function startupDisplayCountry(row: PlatformCompany): StartupDeskCountry | null {
  const registry = normalizeStartupDeskCountry(row.country);
  if (String(row.nasdaqTicker || "").trim()) return "us";

  const blob = [
    row.website,
    row.webSnippet,
    typeof row.technology === "object" ? row.technology?.en || "" : "",
    typeof row.valueProposition === "object" ? row.valueProposition?.en || "" : "",
    typeof row.pipeline === "object" ? row.pipeline?.en || "" : "",
    row.clinicalPrimary?.leadSponsor || "",
  ]
    .filter(Boolean)
    .join("\n");

  const hq = inferWebsiteHqCountryFromText(blob);
  if (hq && registry && hq !== registry) {
    // UK page mentioning a US office stays UK (same as website_matches_desk_country).
    if (!(hq === "us" && registry === "uk")) return hq;
  }
  if ((registry === "it" || registry === "uk") && foreignUsBrandOnLocalRegistry(row, blob)) {
    return "us";
  }
  return registry;
}

/**
 * Startups tab visibility: exclude unknown vertical, non-active status,
 * and out_of_scope sector.
 * SEC Form D / EU–US register hits are already keyword-screened for biotech —
 * keep them visible while vertical enrich is still pending.
 */
export function startupVisibleOnTab(row: PlatformCompany): boolean {
  const status = String(row.status || "").trim().toLowerCase();
  if (status !== "active") return false;
  // Software ATECO/SIC often marks Digital Health / AI (and clinical US brands on
  // local SRL rows) as out_of_scope — still show them.
  const digital = companyLooksDigitalHealth(row);
  // Lazy import avoided: clinical stage checked via stage / CT.gov fields on the row.
  const clinical =
    Number(row.clinicalCount || 0) > 0 ||
    Boolean(row.clinicalPrimary?.nctId) ||
    /^(clinical|phase[123]|ph[123]|approved)$/i.test(
      String(row.developmentStage || "")
        .trim()
        .replace(/\s+/g, ""),
    );
  if (String(row.sectorFlag || "") === "out_of_scope" && !digital && !clinical) return false;
  const { vertical } = classifyStartupVerticalDecision(row);
  if (vertical !== "unknown") return true;
  if (digital || clinical) return true;
  const source = String(row.source || "").toLowerCase();
  if (
    source.includes("form_d") ||
    source.includes("us_sec") ||
    source.includes("eu_us") ||
    source.includes("register")
  ) {
    return true;
  }
  return false;
}

/** Map Companies House locality → pin city used by UK/IT coverage maps. */
const UK_CITY_ALIAS: Array<{ re: RegExp; city: string }> = [
  { re: /\b(london|westminster|camden|islington|hackney|southwark|lambeth|wandsworth|hammersmith|kensington|chelsea|city of london|slough|reading|maidenhead|windsor|uxbridge|heathrow|watford|st\s*albans|guildford|woking)\b/i, city: "London" },
  { re: /\b(oxford|abingdon|didcot|harwell|kidlington|headington)\b/i, city: "Oxford" },
  { re: /\b(cambridge|hinxton|babraham|sawston|histon|milton)\b/i, city: "Cambridge" },
  { re: /\b(edinburgh|midlothian|livingston)\b/i, city: "Edinburgh" },
  { re: /\b(manchester|salford|stockport|trafford|oldham|rochdale|bolton|altrincham|wilmslow)\b/i, city: "Manchester" },
  { re: /\bbury\b(?!\s*st)/i, city: "Manchester" },
  { re: /\bbury\s*st/i, city: "Cambridge" },
  { re: /\b(birmingham|solihull|coventry|wolverhampton|walsall)\b/i, city: "Birmingham" },
  { re: /\b(glasgow|paisley|clydebank)\b/i, city: "Glasgow" },
  { re: /\b(leeds|bradford|wakefield|huddersfield|halifax)\b/i, city: "Leeds" },
  { re: /\b(liverpool|wirral|birkenhead|st\s*helens)\b/i, city: "Liverpool" },
  { re: /\b(bristol|bath|somerset)\b/i, city: "Bristol" },
  { re: /\b(newcastle|gateshead|sunderland|durham)\b/i, city: "Newcastle" },
  { re: /\b(sheffield|rotherham|doncaster|barnsley)\b/i, city: "Sheffield" },
  { re: /\b(nottingham|derby|leicester)\b/i, city: "Nottingham" },
  { re: /\b(cardiff|swansea|newport)\b/i, city: "Cardiff" },
  { re: /\b(belfast)\b/i, city: "Belfast" },
  { re: /\b(exeter|plymouth|cornwall)\b/i, city: "Exeter" },
];

const IT_CITY_ALIAS: Array<{ re: RegExp; city: string }> = [
  { re: /\b(milano|milan|monza|bergamo|como)\b/i, city: "Milano" },
  { re: /\b(roma|rome)\b/i, city: "Roma" },
  { re: /\b(torino|turin)\b/i, city: "Torino" },
  { re: /\b(napoli|naples)\b/i, city: "Napoli" },
  { re: /\b(bologna)\b/i, city: "Bologna" },
  { re: /\b(padova|padua)\b/i, city: "Padova" },
  { re: /\b(firenze|florence)\b/i, city: "Firenze" },
  { re: /\b(genova|genoa)\b/i, city: "Genova" },
  { re: /\b(siena)\b/i, city: "Siena" },
  { re: /\b(pavia)\b/i, city: "Pavia" },
  { re: /\b(trieste)\b/i, city: "Trieste" },
  { re: /\b(chieti)\b/i, city: "Chieti" },
  { re: /\b(catanzaro)\b/i, city: "Catanzaro" },
  { re: /\b(aquila)\b/i, city: "L’Aquila" },
  { re: /\b(bari)\b/i, city: "Bari" },
  { re: /\b(palermo)\b/i, city: "Palermo" },
  { re: /\b(catania)\b/i, city: "Catania" },
  { re: /\b(novara|san\s+nazzaro\s+sesia)\b/i, city: "Novara" },
  { re: /\b(biella)\b/i, city: "Biella" },
  { re: /\b(arona)\b/i, city: "Arona" },
  { re: /\b(vercelli)\b/i, city: "Vercelli" },
  { re: /\b(verbania|intra)\b/i, city: "Verbania" },
];

export function mapCityForStartup(
  locality: string | undefined | null,
  country: string | undefined | null,
): string | null {
  const raw = (locality || "").trim();
  if (!raw) return null;
  const c = (country || "uk").toLowerCase() === "it" ? "it" : "uk";
  const rules = c === "it" ? IT_CITY_ALIAS : UK_CITY_ALIAS;
  for (const rule of rules) {
    if (rule.re.test(raw)) return rule.city;
  }
  return raw.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function startupCity(row: PlatformCompany): string {
  return (
    row.mapCity ||
    mapCityForStartup(row.city, row.country) ||
    row.city ||
    (row.country === "it" ? "Italia" : "United Kingdom")
  );
}

/** Re-export family shorts for optional UI chips. */
export { PLATFORM_FAMILY_COLOR, PLATFORM_FAMILY_SHORT };
export type { PlatformFamilyId };
