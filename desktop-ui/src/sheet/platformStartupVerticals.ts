/**
 * Start-up desk — two independent axes (same idea as Patents):
 *   1) Therapeutic area = Top 5 LOE + Alzheimer (no platform dump).
 *   2) Modality = oligo / protein / small_mol + platform technology
 *      (platform only when delivery / platform keywords match).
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

/** Patent-cliff therapeutic areas only — never a catch-all bucket. */
export type StartupAreaId =
  | "oncology"
  | "cardio_renal"
  | "immuno_derm"
  | "diabetes_obesity"
  | "neuroscience"
  | "alzheimer";

export const STARTUP_AREA_ORDER: readonly StartupAreaId[] = [
  "oncology",
  "cardio_renal",
  "immuno_derm",
  "diabetes_obesity",
  "neuroscience",
  "alzheimer",
] as const;

export const STARTUP_AREA_LABEL: Record<StartupAreaId, { en: string; it: string }> = {
  oncology: { en: "Oncology & haem-onc", it: "Oncologia & emato-onc" },
  cardio_renal: { en: "Cardiovascular & renal", it: "Cardiovascolare & renale" },
  immuno_derm: { en: "Immunology & dermatology", it: "Immunologia & dermatologia" },
  diabetes_obesity: { en: "Diabetes & obesity", it: "Diabete & obesità" },
  neuroscience: { en: "Neuroscience & psychiatry", it: "Neuroscienze & psichiatria" },
  alzheimer: { en: "Alzheimer & neurodegeneration", it: "Alzheimer & neurodegenerazione" },
};

export const STARTUP_AREA_COLOR: Record<StartupAreaId, string> = {
  oncology: "#2a78d6",
  cardio_renal: "#eb6834",
  immuno_derm: "#1baf7a",
  diabetes_obesity: "#c98a0b",
  neuroscience: "#7c3aed",
  alzheimer: "#0e7490",
};

/**
 * Modality pie slices: composition-of-matter modalities + platform technology
 * (delivery families) when keywords hit.
 */
export type StartupModalityId = PlatformModalityId | "platform";

export const STARTUP_MODALITY_ORDER: readonly StartupModalityId[] = [
  "oligo",
  "protein",
  "small_mol",
  "platform",
] as const;

export const STARTUP_MODALITY_LABEL: Record<StartupModalityId, { en: string; it: string }> = {
  oligo: PLATFORM_MODALITY_SHORT.oligo,
  protein: PLATFORM_MODALITY_SHORT.protein,
  small_mol: PLATFORM_MODALITY_SHORT.small_mol,
  platform: { en: "Platform technology", it: "Platform technology" },
};

export const STARTUP_MODALITY_COLOR: Record<StartupModalityId, string> = {
  oligo: PLATFORM_MODALITY_COLOR.oligo,
  protein: PLATFORM_MODALITY_COLOR.protein,
  small_mol: PLATFORM_MODALITY_COLOR.small_mol,
  platform: "#475569",
};

/** Pie catch-all for companies with no area / modality keyword hit. */
export const STARTUP_UNCATEGORIZED = "uncategorized" as const;
export type StartupUncategorizedId = typeof STARTUP_UNCATEGORIZED;

export type StartupAreaPieId = StartupAreaId | StartupUncategorizedId;
export type StartupModalityPieId = StartupModalityId | StartupUncategorizedId;

export const STARTUP_AREA_PIE_ORDER: readonly StartupAreaPieId[] = [
  ...STARTUP_AREA_ORDER,
  STARTUP_UNCATEGORIZED,
] as const;

export const STARTUP_AREA_PIE_LABEL: Record<StartupAreaPieId, { en: string; it: string }> = {
  ...STARTUP_AREA_LABEL,
  uncategorized: { en: "Not yet enriched", it: "Non ancora arricchite" },
};

export const STARTUP_AREA_PIE_COLOR: Record<StartupAreaPieId, string> = {
  ...STARTUP_AREA_COLOR,
  uncategorized: "#94a3b8",
};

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

/** Recent-newco window shown in the Start-ups roster (biweekly job still uses 14d lookback). */
export const STARTUP_RECENT_DAYS = 28;

const AREA_RE: Record<StartupAreaId, RegExp> = {
  alzheimer:
    /\b(alzheimer|neurodegener|amyloid|tau|p-?tau|synuclein|parkinson|lewy|huntington|als\b|mnd\b|motor neuron|sma\b|neuromuscular|duchenne|myotonic|fshd|dementia|mci\b|trem2|apoe|lecanemab|donanemab|brainshuttle|ftld|ftd\b|psp\b)\b/i,
  oncology:
    /\b(cancer|oncolog|tumou?r|haem|heme|myeloma|leukemia|lymphoma|melanoma|car-?t|immuno-?onc|solid tumou?r)\b/i,
  cardio_renal:
    /\b(cardio|heart|renal|kidney|ckd|vascular|atrial|thrombo|pah|cholesterol|sglt|hypertension|athero)\b/i,
  immuno_derm:
    /\b(immun\w*|derm\w*|inflam\w*|lupus|psoria\w*|atopic|asthma|copd|allergy|autoimmun\w*|rheum\w*|cytokine|tnf|il-\d)\b/i,
  diabetes_obesity:
    /\b(diabetes|obesit|glp|incretin|metabolic|endocrin|insulin|glycaem|glycemic|weight\s*loss|nash|masld|mash)\b/i,
  neuroscience:
    /\b(neuro\w*|psychiatr\w*|ms\b|multiple sclerosis|depression|schizophren\w*|bipolar|cns|epilep\w*|stroke)\b/i,
};

/**
 * Delivery / platform-technology keywords (Patents desk families).
 * Deliberately excludes generic biotech|pharma|therapeutics — those alone
 * must NOT inflate the platform slice.
 */
const PLATFORM_TECH_RE =
  /\b(conjugat|\badc\b|antibody.?drug|immunoconjugate|nanobody|galnac|lipid\s*nano|\blnp\b|liposom|exosome|nanoparticle|micelle|pegylat|linker|cleavab|payload|protac|degrader|drug\s*delivery|gene\s*delivery|rna\s*delivery|targeted\s*delivery|transcytosis|brainshuttle|fcrn|half[\s-]?life|platform\s*technolog|formulation\s*platform|delivery\s*platform)\b/i;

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
export type StartupActivityKind = "therapeutics" | "diagnostics" | "lab_tools" | "other";

export const STARTUP_ACTIVITY_ORDER: readonly StartupActivityKind[] = [
  "therapeutics",
  "diagnostics",
  "lab_tools",
  "other",
] as const;

export const STARTUP_ACTIVITY_LABEL: Record<StartupActivityKind, { en: string; it: string }> = {
  therapeutics: { en: "Therapeutics", it: "Terapeutici" },
  diagnostics: { en: "Diagnostics", it: "Diagnostici" },
  lab_tools: { en: "Lab tools", it: "Lab tools" },
  other: { en: "Other / unclear", it: "Altro / non chiaro" },
};

const THERAPEUTIC_RE =
  /\b(therapeut|pharma(?:ceutic)?|biopharm|drug|medicin|vaccine|vaccin|antibody|\bmab\b|\badc\b|pipeline|clinical[- ]stage|preclinical|\bind\b|\bcta\b|small\s*molecule|oligonucleotide|gene\s*therap|cell\s*therap|car-?t|immuno-?onc|agonist|inhibitor|activator|kv\d|ion\s*channel|protac|degrader|treatment\s+of|patients?\s+with)\b/i;

const DIAGNOSTIC_RE =
  /\b(diagnostic|\bdx\b|diagnos|assay|biomarker|companion\s+diagnostic|\bcdx\b|screening\s+test|liquid\s+biopsy|imaging\s+(?:agent|device)|in\s+vitro\s+diagnostic|\bivd\b|patholog|detect(?:ion|or)?\s+of|point[- ]of[- ]care|\bpoc\b)\b/i;

const LAB_TOOL_RE =
  /\b(laboratory|lab\s*tool|lab\s*equip|research\s+tool|reagent|consumable|instrument(?:ation)?|analyser|analyzer|spectromet|sequenc(?:er|ing)\s+kit|kit\s+for|microfluid|organ[- ]on[- ]chip|culture\s+media|labware|bench(?:top)?\s+device|sensor\s+platform|metrolog|measuring\s+instrument)\b/i;

/** UK SIC / IT ATECO that lean diagnostic or instruments rather than drug R&D. */
const SIC_DIAGNOSTIC = new Set(["26511", "26600", "71200"]);
const SIC_LAB_TOOL = new Set(["32500", "26511", "26600"]);
const SIC_THERAPEUTIC_MFG = new Set(["21100", "21200"]);

function scoreActivityKind(text: string, sic: string[]): Record<StartupActivityKind, number> {
  const scores: Record<StartupActivityKind, number> = {
    therapeutics: 0,
    diagnostics: 0,
    lab_tools: 0,
    other: 0,
  };
  if (THERAPEUTIC_RE.test(text)) scores.therapeutics += 3;
  if (DIAGNOSTIC_RE.test(text)) scores.diagnostics += 3;
  if (LAB_TOOL_RE.test(text)) scores.lab_tools += 3;
  // Name-only strong cues
  if (/\btherapeutics?\b/i.test(text)) scores.therapeutics += 2;
  if (/\bdiagnostics?\b/i.test(text)) scores.diagnostics += 2;
  if (/\b(pharma|biopharma)\b/i.test(text)) scores.therapeutics += 2;
  if (/\b(consultan|services?|holding|property|farm)\b/i.test(text) && scores.therapeutics < 3) {
    scores.other += 1;
  }
  for (const code of sic) {
    const c = String(code).replace(/\D/g, "");
    if (SIC_THERAPEUTIC_MFG.has(c) || c === "72110" || c === "721010") scores.therapeutics += 1;
    if (SIC_DIAGNOSTIC.has(c)) scores.diagnostics += 2;
    if (SIC_LAB_TOOL.has(c)) scores.lab_tools += 2;
  }
  return scores;
}

/** Classify company as therapeutics / diagnostics / lab tools / other. */
export function classifyStartupActivityKind(row: PlatformCompany): StartupActivityKind {
  const stored = String((row as { activityKind?: string }).activityKind || "").trim();
  if (
    stored === "therapeutics" ||
    stored === "diagnostics" ||
    stored === "lab_tools" ||
    stored === "other"
  ) {
    return stored;
  }

  const text = companyBlob(row);
  const sic = (row.sicCodes || []).map((s) => String(s));
  const scores = scoreActivityKind(text, sic);

  // Known disease vertical → therapeutics
  const vert = String(row.therapeuticArea || row.vertical || "").trim();
  if (AREA_IDS.has(vert)) scores.therapeutics += 4;

  // Platform delivery families without diagnostic cues → therapeutics-adjacent
  if (
    (row.families || []).some((f) => DELIVERY_FAMILIES.has(f)) ||
    PLATFORM_TECH_RE.test(text)
  ) {
    if (scores.diagnostics < 3 && scores.lab_tools < 3) scores.therapeutics += 2;
  }

  const ranked = (Object.entries(scores) as [StartupActivityKind, number][])
    .filter(([k]) => k !== "other")
    .sort((a, b) => b[1] - a[1]);
  const best = ranked[0];
  if (!best || best[1] <= 0) return "other";
  // Require a clear winner over the runner-up when both are weak
  if (best[1] < 2) return "other";
  const second = ranked[1]?.[1] ?? 0;
  if (best[1] === second && best[0] !== "therapeutics") {
    // Prefer therapeutics on ties only if it also scored
    if (scores.therapeutics === best[1]) return "therapeutics";
  }
  return best[0];
}

function areaFromText(text: string): StartupAreaId | null {
  if (AREA_RE.alzheimer.test(text)) return "alzheimer";
  for (const id of [
    "oncology",
    "cardio_renal",
    "immuno_derm",
    "diabetes_obesity",
    "neuroscience",
  ] as const) {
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

function hasPlatformTechKeywords(row: PlatformCompany, text: string): boolean {
  if ((row.families || []).some((f) => DELIVERY_FAMILIES.has(f))) return true;
  if ((row.techHints || []).some((h) => DELIVERY_FAMILIES.has(h))) return true;
  return PLATFORM_TECH_RE.test(text);
}

/**
 * Primary modality slice for the pie, or null when neither composition-of-matter
 * nor platform-technology keywords match.
 */
export function classifyStartupModality(row: PlatformCompany): StartupModalityId | null {
  const text = companyBlob(row);
  const modalities = modalitiesOfText(text);
  if (modalities.length) return modalities[0];
  if (hasPlatformTechKeywords(row, text)) return "platform";
  return null;
}

/** All modality hits (a newco can be protein + platform). */
export function startupModalities(row: PlatformCompany): StartupModalityId[] {
  const text = companyBlob(row);
  const out: StartupModalityId[] = [...modalitiesOfText(text)];
  if (hasPlatformTechKeywords(row, text) && !out.includes("platform")) out.push("platform");
  return out;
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
