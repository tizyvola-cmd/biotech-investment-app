/**
 * Start-up / Patents desk — three independent axes:
 *   1) Indications: disease areas, OR `platform` when the tech is cross-indication
 *      (reusable / plug-and-play). A named therapeutic product for one or more
 *      indications stays under that disease area — never under platform.
 *   2) Modality = composition of matter only: oligo / protein / small_mol.
 *      Platform is NOT a modality (a linker/payload platform can still be small_mol).
 *   3) Technologies = delivery families (conjugate, linker, payload, …).
 */
import {
  modalitiesOfText,
  type PlatformCompany,
  type PlatformFamilyId,
  type PlatformModalityId,
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_SHORT,
  PLATFORM_MODALITY_COLOR,
  PLATFORM_MODALITY_SHORT,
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
 * Modality = composition of matter only. Platform technology is an indication-pie
 * slice (and/or delivery-family bars), never a modality bar.
 */
export type StartupModalityId = PlatformModalityId;

export const STARTUP_MODALITY_ORDER: readonly StartupModalityId[] = [
  "oligo",
  "protein",
  "small_mol",
] as const;

export const STARTUP_MODALITY_LABEL: Record<StartupModalityId, { en: string; it: string }> = {
  oligo: PLATFORM_MODALITY_SHORT.oligo,
  protein: PLATFORM_MODALITY_SHORT.protein,
  small_mol: PLATFORM_MODALITY_SHORT.small_mol,
};

export const STARTUP_MODALITY_COLOR: Record<StartupModalityId, string> = {
  oligo: PLATFORM_MODALITY_COLOR.oligo,
  protein: PLATFORM_MODALITY_COLOR.protein,
  small_mol: PLATFORM_MODALITY_COLOR.small_mol,
};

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
  uncategorized: { en: "Not yet enriched", it: "Non ancora arricchite" },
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
    /\b(cancer|oncolog|tumou?r|neoplasm|haem|heme|myeloma|leukemia|lymphoma|melanoma|car-?t|immuno-?onc|solid tumou?r|abnormal\s+cell\s+growth|kras|lag-?3|pd-?1|pd-?l1|ctla-?4|checkpoint\s+inhibit|oncogene)\b/i,
  cardio_renal:
    /\b(cardio|heart|renal|kidney|ckd|vascular|atrial|thrombo|pah|cholesterol|sglt|hypertension|athero|pcsk9|hyperlipid)\b/i,
  immuno_derm:
    /\b(immun\w*|derm\w*|inflam\w*|lupus|psoria\w*|atopic|asthma|copd|allergy|autoimmun\w*|rheum\w*|cytokine|tnf|il-\d)\b/i,
  diabetes_obesity:
    /\b(diabetes|obesit|glp|incretin|metabolic|endocrin|insulin|glycaem|glycemic|weight\s*loss|nash|masld|mash)\b/i,
  neuroscience:
    /\b(neuro\w*|psychiatr\w*|ms\b|multiple sclerosis|depression|schizophren\w*|bipolar|cns|epilep\w*|stroke|seizure|cognitive\s+disorder|cognition|gaba\s*a)\b/i,
  infectious:
    /\b(hiv|aids|hcv|hbv|hepatitis|influenza|covid|sars-cov|anti[- ]?vir\w*|antivir\w*|antibiotic|antimicrobial|antibacterial|tuberculosis|\btb\b|malaria|sepsis|infectious\s+disease|viral\s+infection|bacterial\s+infection|intestinal\s+infection)\b/i,
  respiratory:
    /\b(respiratory|cystic\s+fibrosis|pulmonary\s+fibrosis|\bipf\b|bronchiectasis|lung\s+disease)\b/i,
  rare:
    /\b(rare\s+disease|orphan\s+drug|haemophilia|hemophilia|fabry|gaucher|pompe|lysosomal|mucopolysacchar|angioedema)\b/i,
  gastro:
    /\b(gastro|ibd|crohn|colitis|celiac|coeliac|cirrhosis|microbiome|hepatic|intestinal)\b/i,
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
    row.indication?.en || "",
    row.indication?.it || "",
    row.therapeuticArea || "",
    row.technology?.en || "",
    row.valueProposition?.en || "",
    row.ipSummary?.en || "",
    row.webSnippet || "",
    ...(row.patentNumbers || []),
    ...(row.sicCodes || []),
  ].join(" · ");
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

  return pickActivity(scores);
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

/** Therapeutic area or null when there is no disease cue. */
export function classifyStartupArea(row: PlatformCompany): StartupAreaId | null {
  const stored = String(row.vertical || "").trim();
  if (stored && AREA_IDS.has(stored)) return stored as StartupAreaId;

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
 * Primary composition-of-matter modality, or null when none match.
 * Platform is never returned here — use {@link companyHasPlatformTechnology}.
 */
export function classifyStartupModality(row: PlatformCompany): StartupModalityId | null {
  const modalities = modalitiesOfText(companyBlob(row));
  return modalities[0] ?? null;
}

/** All composition-of-matter modality hits (never includes platform). */
export function startupModalities(row: PlatformCompany): StartupModalityId[] {
  return [...modalitiesOfText(companyBlob(row))];
}

/** @deprecated kept for any leftover imports — prefer classifyStartupArea. */
export type StartupVerticalId = StartupAreaId | "platform";
export const STARTUP_VERTICAL_ORDER = STARTUP_AREA_ORDER;
export const STARTUP_VERTICAL_LABEL = STARTUP_AREA_LABEL;
export const STARTUP_VERTICAL_COLOR = STARTUP_AREA_COLOR;
export function classifyStartupVertical(row: PlatformCompany): StartupVerticalId {
  return classifyStartupArea(row) || "platform";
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
