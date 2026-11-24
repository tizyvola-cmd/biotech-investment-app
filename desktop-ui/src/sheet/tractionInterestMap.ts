/**
 * Traction interest map — which modalities / therapeutic areas / tech themes
 * are prolonged vs recently gaining interest in the focus year (default: current),
 * then score desk start-ups (and optionally sim rows) against those themes.
 *
 * A technology phrase that is just a modality or area name (small mol,
 * radioligand, gastroenterology) is folded into that modality or area.
 * The same deal is counted once.
 */
import type { VcTractionDeal } from "../api/supernova";
import {
  companyLastFundingLabel,
  companyTotalRaisedLabel,
  isClinicalStageCompany,
  type PlatformCompany,
} from "./modalityPlatformPatentScreen";
import {
  BISPECIFIC_RE,
  DIGITAL_HEALTH_RE,
  STARTUP_AREA_LABEL,
  STARTUP_AREA_ORDER,
  classifyAreaFromText,
  classifyStartupArea,
  normalizeStartupModalityId,
  startupModalities,
  type StartupAreaId,
  type StartupModalityId,
} from "./platformStartupVerticals";
import { listPatentCliffIndications } from "./sessionCliffRisk";

const PINNED_DISEASE_AREAS = new Set<string>(STARTUP_AREA_ORDER);

/** Desk already assigned a disease area — do not soft-match other areas. */
function pinnedDiseaseArea(area: string | null | undefined): string | null {
  const key = String(area || "")
    .trim()
    .toLowerCase();
  return key && PINNED_DISEASE_AREAS.has(key) ? key : null;
}

export type InterestTag = "enduring" | "surging" | "emerging";
export type InterestAxis = "modality" | "area" | "technology";

export type InterestTheme = {
  axis: InterestAxis;
  key: string;
  label: string;
  tag: InterestTag;
  focusDeals: number;
  priorDeals: number;
  focusValueUsd: number;
  priorValueUsd: number;
  /** focusDeals / max(priorAvgPerYear, 0.5) */
  lift: number;
  /** Top acceleration in the focus year (flame in the UI). */
  hotToday: boolean;
  sampleDealIds: string[];
  /** Theme comes from the patent-cliff indications block. */
  fromCliff?: boolean;
  /** LOE revenue at risk on the cliff dataset (USD). */
  cliffRiskUsd?: number;
  /**
   * False for synthetic cliff chips (e.g. Alzheimer) that are not a patent-list TA —
   * UI paints those blue instead of rose.
   */
  cliffOnPatentList?: boolean;
};

/** Max themes flagged as hottest in the focus year. */
export const HOT_TODAY_LIMIT = 5;

/** Rank score for “hot today”: surge first, then lift, then focus deal count. */
export function hotTodayScore(theme: Pick<InterestTheme, "tag" | "lift" | "focusDeals">): number {
  const tagBoost = theme.tag === "surging" ? 1_000 : theme.tag === "emerging" ? 400 : 100;
  return tagBoost + theme.lift * 20 + theme.focusDeals * 5;
}

export type TractionInterestMap = {
  focusYear: number;
  priorYears: number[];
  themes: InterestTheme[];
  enduring: InterestTheme[];
  surging: InterestTheme[];
  emerging: InterestTheme[];
  /** Patent-cliff LOE indications — same click → Path mechanism as prolonged/recent. */
  cliffAreas: InterestTheme[];
};

/** Deduped Path chip bands — each theme identity appears in exactly one list. */
export type UniqueInterestBands = {
  enduring: InterestTheme[];
  surging: InterestTheme[];
  emerging: InterestTheme[];
};

/**
 * Fold deal-flow + cliff chips into Enduring / Surging / Emerging with no
 * duplicates. Prefer the deal-flow tag when both exist; copy LOE from cliff.
 */
export function uniqueInterestBands(map: TractionInterestMap): UniqueInterestBands {
  const byId = new Map<string, InterestTheme>();

  for (const t of [...map.enduring, ...map.surging, ...map.emerging]) {
    byId.set(themeIdentity(t), { ...t });
  }

  for (const cliff of map.cliffAreas) {
    const id = themeIdentity(cliff);
    const prev = byId.get(id);
    if (prev) {
      byId.set(id, {
        ...prev,
        fromCliff: true,
        cliffRiskUsd: Math.max(prev.cliffRiskUsd || 0, cliff.cliffRiskUsd || 0) || undefined,
        cliffOnPatentList: cliff.cliffOnPatentList ?? prev.cliffOnPatentList,
      });
      continue;
    }
    byId.set(id, { ...cliff });
  }

  const enduring: InterestTheme[] = [];
  const surging: InterestTheme[] = [];
  const emerging: InterestTheme[] = [];
  for (const t of byId.values()) {
    if (t.tag === "enduring") enduring.push(t);
    else if (t.tag === "surging") surging.push(t);
    else emerging.push(t);
  }

  const rank = (a: InterestTheme, b: InterestTheme) =>
    (b.cliffRiskUsd || 0) - (a.cliffRiskUsd || 0) ||
    b.focusDeals - a.focusDeals ||
    b.lift - a.lift ||
    a.label.localeCompare(b.label);

  enduring.sort(rank);
  surging.sort(rank);
  emerging.sort(rank);
  return { enduring, surging, emerging };
}

export type MatchedOpportunity = {
  kind: "startup" | "simulation" | "patent" | "paper";
  id: string;
  name: string;
  score: number;
  tags: InterestTag[];
  matchedThemes: Array<{ axis: InterestAxis; key: string; tag: InterestTag; label: string }>;
  modalities: string[];
  area: string | null;
  /** ISO country when known (it / uk / …). */
  country?: string | null;
  detail?: string | null;
  /** External or desk href for the project / company sheet. */
  href?: string | null;
  /** Linked patent numbers on the Platforms desk (start-ups → Patents deep dive). */
  relatedPatentNumbers?: string[];
  /**
   * Key date for the card: incorporation (start-up), publication/grant year (patent),
   * or publishedDate/year (paper). ISO YYYY-MM-DD or YYYY when only year is known.
   */
  eventDate?: string | null;
  /** Clinical-stage start-up — Traction cards use rose chrome instead of country green. */
  clinical?: boolean;
  /** Last disclosed funding round (series · amount · date), start-ups only. */
  lastFundingRound?: string | null;
  /** Total capital raised (private) — closest desk proxy for “market cap”. */
  totalRaised?: string | null;
};

const MODALITY_LABEL: Record<string, string> = {
  small_mol: "Small molecule",
  peptide: "Peptide",
  antibody: "Antibody",
  adc: "ADC",
  bispecific: "Bispecific",
  cell_therapy: "Cell therapy",
  gene_therapy: "Gene therapy",
  rna: "RNA",
  protac: "PROTAC",
  degrader: "Degrader",
  radioligand: "Radioligand",
  vaccine: "Vaccine",
  digital_health: "Digital Health / AI",
  platform: "Platform",
  other: "Other",
};

const TAG_WEIGHT: Record<InterestTag, number> = {
  surging: 3,
  enduring: 2,
  emerging: 1,
};

/** One momentum tag per card: surging > enduring > emerging. */
export function primaryInterestTags(
  tags: Iterable<InterestTag>,
): InterestTag[] {
  const ranked = [...new Set(tags)].sort(
    (a, b) => TAG_WEIGHT[b] - TAG_WEIGHT[a],
  );
  return ranked.length ? [ranked[0]] : [];
}

/**
 * Umbrella therapeutic spaces → concrete indication / disease search terms.
 * Used as an intermediate step before matching desk patents, papers and start-ups
 * (broad chips like "solid tumors" rarely appear verbatim in titles).
 */
export const UMBRELLA_INDICATION_TERMS: Record<string, readonly string[]> = {
  oncology: [
    "solid tumor",
    "solid tumours",
    "solid tumors",
    "breast cancer",
    "lung cancer",
    "nsclc",
    "sclc",
    "colorectal",
    "crc",
    "gastric cancer",
    "pancreatic cancer",
    "ovarian cancer",
    "prostate cancer",
    "renal cell",
    "rcc",
    "hepatocellular",
    "hcc",
    "bladder cancer",
    "urothelial",
    "head and neck",
    "hnsc",
    "melanoma",
    "glioblastoma",
    "gbm",
    "sarcoma",
    "mesothelioma",
    "esophageal cancer",
    "cervical cancer",
    "endometrial cancer",
    "thyroid cancer",
    "bile duct",
    "cholangiocarcinoma",
    "hematologic",
    "haematologic",
    "hematological malignancy",
    "haemoncology",
    "hemato-oncology",
    "leukemia",
    "leukaemia",
    "aml",
    "acute lymphoblastic",
    "cll",
    "cml",
    "lymphoma",
    "nhl",
    "hodgkin",
    "myeloma",
    "multiple myeloma",
    "mds",
    "myelodysplastic",
    "oncology",
    "cancer",
    "tumor",
    "tumour",
    "neoplasm",
    "metastatic",
    "car-t",
    "immuno-oncology",
  ],
  immuno_derm: [
    "psoriasis",
    "atopic dermatitis",
    "eczema",
    "lupus",
    "sle",
    "rheumatoid arthritis",
    "psoriatic arthritis",
    "ankylosing spondylitis",
    "crohn",
    "ulcerative colitis",
    "ibd",
    "asthma",
    "copd",
    "allergy",
    "urticaria",
    "hidradenitis",
    "vitiligo",
    "scleroderma",
    "sjogren",
    "myasthenia",
    "autoimmune",
    "immunology",
    "dermatology",
    "inflammation",
  ],
  cardio_renal: [
    "heart failure",
    "hfrEF",
    "hfpef",
    "myocardial infarction",
    "atherosclerosis",
    "coronary",
    "hypertension",
    "pulmonary arterial hypertension",
    "pah",
    "atrial fibrillation",
    "thrombosis",
    "stroke",
    "ckd",
    "chronic kidney",
    "dialysis",
    "fsgs",
    "iga nephropathy",
    "hyperlipidemia",
    "pcsk9",
    "cardiology",
    "cardiovascular",
    "circulatory",
    "heart disease",
    "heart diseases",
    "renal",
    "kidney",
    "nephropathy",
    "nephrology",
    "diabetic kidney",
    "diabetic nephropathy",
  ],
  diabetes_obesity: [
    "type 2 diabetes",
    "type 1 diabetes",
    "t2d",
    "t1d",
    "obesity",
    "glp-1",
    "incretin",
    "nash",
    "masld",
    "mash",
    "metabolic syndrome",
    "insulin",
    "glycemia",
    "weight loss",
  ],
  neuroscience: [
    "multiple sclerosis",
    "epilepsy",
    "schizophrenia",
    "bipolar",
    "depression",
    "mdd",
    "parkinson",
    "stroke",
    "als",
    "sma",
    "huntington",
    "migraine",
    "neuropathy",
    "psychiatry",
    "cns",
    "neuroscience",
  ],
  alzheimer: [
    "alzheimer",
    "mci",
    "mild cognitive impairment",
    "amyloid",
    "tau",
    "neurodegeneration",
    "dementia",
    "lecanemab",
    "donanemab",
    "parkinson",
    "lewy",
  ],
  infectious: [
    "hiv",
    "hepatitis b",
    "hepatitis c",
    "hbv",
    "hcv",
    "influenza",
    "covid",
    "sars-cov",
    "rsv",
    "tuberculosis",
    "malaria",
    "sepsis",
    "antibiotic",
    "antiviral",
    "cmv",
    "hsv",
    "hpv",
  ],
  respiratory: [
    "cystic fibrosis",
    "ipf",
    "idiopathic pulmonary fibrosis",
    "copd",
    "asthma",
    "bronchiectasis",
    "pulmonary fibrosis",
    "lung disease",
    "respiratory",
  ],
  rare: [
    "rare disease",
    "orphan drug",
    "haemophilia",
    "hemophilia",
    "fabry",
    "gaucher",
    "pompe",
    "duchenne",
    "sma",
    "angelman",
    "lysosomal",
    "amyloidosis",
  ],
  gastro: [
    "crohn",
    "ulcerative colitis",
    "ibd",
    "celiac",
    "cirrhosis",
    "nash",
    "masld",
    "microbiome",
    "gerd",
    "ibs",
    "gastroenterology",
    "hepatic",
  ],
  vaccines: ["vaccine", "vaccination", "immunization", "immunisation", "adjuvant"],
  ophthalmology: [
    "glaucoma",
    "macular degeneration",
    "amd",
    "dry amd",
    "wet amd",
    "diabetic retinopathy",
    "uveitis",
    "dry eye",
    "retinal",
    "ocular",
    "ophthalmology",
  ],
  womens_health: [
    "endometriosis",
    "pcos",
    "infertility",
    "ivf",
    "menopause",
    "uterine fibroids",
    "preterm",
    "obstetric",
    "contraception",
    "women's health",
  ],
};

/** Tech / free-text umbrella phrases that collapse onto a StartupAreaId. */
const TECH_TO_UMBRELLA_AREA: Array<{ re: RegExp; area: StartupAreaId }> = [
  {
    re: /\b(solid\s+tumou?rs?|haem(?:ato)?[\s-]?onc|hemato[\s-]?onc|hematologic|haematologic|precision\s+oncology|immuno-?oncology)\b/i,
    area: "oncology",
  },
  { re: /\b(autoimmune|immunology|dermatology|inflam)\b/i, area: "immuno_derm" },
  { re: /\b(cardio|renal|kidney|heart\s+failure)\b/i, area: "cardio_renal" },
  { re: /\b(diabet|obesity|glp-?1|nash|masld)\b/i, area: "diabetes_obesity" },
  { re: /\b(alzheimer|neurodegener|amyloid)\b/i, area: "alzheimer" },
  { re: /\b(neuroscience|psychiatr|epilep|multiple\s+sclerosis)\b/i, area: "neuroscience" },
  { re: /\b(infectious|antivir|antibiot|hiv|hepatitis)\b/i, area: "infectious" },
  { re: /\b(respiratory|cystic\s+fibrosis|ipf|copd)\b/i, area: "respiratory" },
  { re: /\b(rare\s+disease|orphan)\b/i, area: "rare" },
  { re: /\b(gastro|ibd|crohn|colitis)\b/i, area: "gastro" },
  { re: /\b(ophthalm|glaucoma|macular|retinal)\b/i, area: "ophthalmology" },
  { re: /\b(endometri|pcos|women'?s\s+health|infertil)\b/i, area: "womens_health" },
  { re: /\bvaccin/i, area: "vaccines" },
];

/** Resolve an interest chip (area or umbrella tech) to a canonical area id. */
export function umbrellaAreaIdForTheme(theme: InterestTheme): StartupAreaId | null {
  if (theme.axis === "area") {
    const k = theme.key.toLowerCase();
    if (k in UMBRELLA_INDICATION_TERMS) return k as StartupAreaId;
  }
  const blob = `${theme.key} ${theme.label}`;
  for (const row of TECH_TO_UMBRELLA_AREA) {
    if (row.re.test(blob)) return row.area;
  }
  return classifyAreaFromText(blob);
}

/**
 * Intermediate search bag: umbrella chip → concrete indication names (+ raw key).
 * Patents / papers / start-ups are matched against any of these terms.
 */
export function themeIndicationSearchTerms(theme: InterestTheme): string[] {
  const out: string[] = [];
  const push = (t: string) => {
    const s = String(t || "")
      .trim()
      .toLowerCase();
    if (s.length >= 3 && !out.includes(s)) out.push(s);
  };
  push(theme.key);
  push(theme.label);
  // Split Traction labels like "Cardiovascular (heart diseases and circulatory diseases)".
  for (const part of String(theme.label || "").split(/[()/|,;]+/)) {
    const cleaned = part.replace(/\b(and|or|of|the|diseases?)\b/gi, " ").trim();
    if (cleaned.length >= 4) push(cleaned);
    for (const tok of cleaned.split(/\s+/)) {
      if (tok.length >= 5) push(tok);
    }
  }
  const area = umbrellaAreaIdForTheme(theme);
  if (area) {
    push(area);
    push(STARTUP_AREA_LABEL[area]?.en || "");
    for (const term of UMBRELLA_INDICATION_TERMS[area] || []) push(term);
  } else if (theme.axis === "area") {
    for (const term of UMBRELLA_INDICATION_TERMS[theme.key] || []) push(term);
  }
  return out;
}

function textMatchesAnyTerm(blob: string, terms: readonly string[]): boolean {
  const hay = blob.toLowerCase();
  if (!hay.trim() || !terms.length) return false;
  for (const term of terms) {
    if (technologyMentionedInText(hay, term)) return true;
  }
  return false;
}

function dealYear(deal: VcTractionDeal): number | null {
  const y = String(deal.date || "").slice(0, 4);
  return /^\d{4}$/.test(y) ? Number(y) : null;
}

function dealValueUsd(deal: VcTractionDeal): number {
  for (const n of [deal.upfrontUsd, deal.valueUsd]) {
    if (typeof n === "number" && Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function normalizeAreaKey(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  const lower = t.toLowerCase().replace(/\s+/g, " ").slice(0, 80);
  // Already a canonical StartupAreaId (e.g. "gastro", "oncology").
  if ((STARTUP_AREA_LABEL as Record<string, unknown>)[lower]) return lower;
  const asId = classifyAreaFromText(t);
  if (asId) return asId;
  // Collapse EN/IT display labels onto the same id ("Gastroenterology" → gastro).
  for (const [id, labels] of Object.entries(STARTUP_AREA_LABEL)) {
    if (labels.en.toLowerCase() === lower || labels.it.toLowerCase() === lower) {
      return id;
    }
  }
  return lower;
}

function areaLabel(key: string, it: boolean): string {
  if ((STARTUP_AREA_LABEL as Record<string, { en: string; it: string }>)[key]) {
    return STARTUP_AREA_LABEL[key as StartupAreaId][it ? "it" : "en"];
  }
  return key;
}

function normalizeTechKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9+/\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
}

/**
 * Technology token that is only a modality name, written another way
 * (`small_mol`, `small molecule`, `CAR-T`). Not a loose cue like "inhibitor".
 */
/**
 * Exact / near-exact modality names. Longer manufacturing / platform phrases
 * (e.g. ``radioligand therapy manufacturing``) are folded via CONTAINS below
 * so they never open an empty Path technology chip.
 */
const MODALITY_ALIAS: Array<{ id: string; re: RegExp }> = [
  { id: "small_mol", re: /^small[\s-]*mol(ecule)?s?$/i },
  { id: "antibody", re: /^antibod(y|ies)$/i },
  { id: "adc", re: /^(adc|antibody[\s-]*drug([\s-]*conjugate)?s?)$/i },
  { id: "bispecific", re: /^bi[\s-]?specifics?$/i },
  { id: "cell_therapy", re: /^(cell[\s-]*therap(y|ies)|car[\s-]*t)$/i },
  { id: "gene_therapy", re: /^gene[\s-]*therap(y|ies)$/i },
  { id: "rna", re: /^(rna|si[\s-]?rna|m[\s-]?rna|aso)$/i },
  { id: "protac", re: /^protacs?$/i },
  { id: "degrader", re: /^degraders?$/i },
  { id: "radioligand", re: /^radioligands?$/i },
  { id: "vaccine", re: /^vaccines?$/i },
  { id: "peptide", re: /^peptides?$/i },
  {
    id: "digital_health",
    re: /^(digital[\s/-]*health|digital[\s/-]*therapeut(ic|ics)?|dtx|sa[\s/-]*md|mhealth|e-?health)$/i,
  },
];

/** Substring fold: tech tokens that clearly belong to a treatment modality. */
const MODALITY_CONTAINS: Array<{ id: string; re: RegExp }> = [
  {
    id: "radioligand",
    re: /\bradioligand|\bradiopharm|\brlt\b|\bactini(?:um)?[\s-]*225|\blutetium\b/i,
  },
  { id: "adc", re: /\badc\b|antibody[\s-]*drug[\s-]*conjugat/i },
  { id: "bispecific", re: /\bbispecific|\bbi[\s-]?te\b|\bt[\s-]?cell\s+engag|\btce\b/i },
  { id: "cell_therapy", re: /\bcell[\s-]*therap|\bcar[\s-]*t\b/i },
  { id: "gene_therapy", re: /\bgene[\s-]*therap|\baav\b|\bcrispr\b/i },
  { id: "protac", re: /\bprotac\b/i },
  { id: "degrader", re: /\bdegrader|\bmolecular\s+glue/i },
  {
    id: "digital_health",
    re: /\bdigital[\s/-]*health|\bdtx\b|\bsa[\s/-]*md\b/i,
  },
];

function modalityIdFromAlias(phrase: string): string | null {
  const t = phrase.trim().toLowerCase();
  if (!t) return null;
  const underscored = t.replace(/[\s-]+/g, "_");
  if (MODALITY_LABEL[underscored] && underscored !== "other" && underscored !== "platform") {
    return underscored;
  }
  for (const row of MODALITY_ALIAS) {
    if (row.re.test(t)) return row.id;
  }
  // ``radioligand therapy manufacturing`` → modality radioligand (not a Path tech chip).
  for (const row of MODALITY_CONTAINS) {
    if (row.re.test(t)) return row.id;
  }
  return null;
}

function dealModalityIds(deal: VcTractionDeal): Set<string> {
  const ids = new Set<string>();
  for (const raw of deal.modality || []) {
    const key = String(raw || "").trim();
    if (key && key !== "other") ids.add(key);
  }
  for (const raw of deal.technologies || []) {
    const phrase = normalizeTechKey(String(raw || ""));
    const id = modalityIdFromAlias(phrase);
    if (id) ids.add(id);
  }
  return ids;
}

function dealAreaKeys(deal: VcTractionDeal): Set<string> {
  const keys = new Set<string>();
  if (deal.therapeuticArea) keys.add(normalizeAreaKey(deal.therapeuticArea));
  for (const ind of deal.indications || []) {
    if (ind) keys.add(normalizeAreaKey(String(ind)));
  }
  for (const area of deal.patentCliff?.areas || []) {
    const raw = area.ta || area.k || "";
    if (raw) keys.add(normalizeAreaKey(raw));
  }
  for (const raw of deal.technologies || []) {
    const phrase = normalizeTechKey(String(raw || ""));
    if (!phrase || modalityIdFromAlias(phrase)) continue;
    const area = classifyAreaFromText(phrase);
    if (area) keys.add(area);
  }
  keys.delete("");
  keys.delete("other");
  return keys;
}

/** Collapse noisy one-off tech phrases; keep meaningful multi-deal themes. */
const TECH_STOP = new Set([
  "other",
  "na",
  "n/a",
  "unknown",
  "platform",
  "technology",
  "therapeutics",
  "drug",
]);

type Acc = {
  axis: InterestAxis;
  key: string;
  label: string;
  focusDeals: number;
  priorDeals: number;
  focusValueUsd: number;
  priorValueUsd: number;
  sampleDealIds: string[];
};

function bump(
  map: Map<string, Acc>,
  axis: InterestAxis,
  key: string,
  label: string,
  deal: VcTractionDeal,
  inFocus: boolean,
) {
  if (!key) return;
  const id = `${axis}:${key}`;
  let row = map.get(id);
  if (!row) {
    row = {
      axis,
      key,
      label,
      focusDeals: 0,
      priorDeals: 0,
      focusValueUsd: 0,
      priorValueUsd: 0,
      sampleDealIds: [],
    };
    map.set(id, row);
  }
  const v = dealValueUsd(deal);
  if (inFocus) {
    row.focusDeals += 1;
    row.focusValueUsd += v;
  } else {
    row.priorDeals += 1;
    row.priorValueUsd += v;
  }
  if (row.sampleDealIds.length < 4 && !row.sampleDealIds.includes(deal.id)) {
    row.sampleDealIds.push(deal.id);
  }
}

function classifyTag(row: Acc, priorYearCount: number): InterestTag | null {
  const priorAvg = row.priorDeals / Math.max(priorYearCount, 1);
  const lift = row.focusDeals / Math.max(priorAvg, 0.5);

  if (row.focusDeals <= 0) return null;

  // Stays preferred: solid prior footprint + still active in focus year.
  // Checked before surge so a hot-but-familiar modality is not mislabeled.
  if (row.priorDeals >= 3 && row.focusDeals >= 2) return "enduring";
  if (row.priorDeals >= 2 && row.focusDeals >= 1 && lift >= 0.75 && lift < 2.5) {
    return "enduring";
  }
  // Cathartic surge: focus year lifts hard vs a thin prior base.
  if (row.focusDeals >= 2 && lift >= 2) return "surging";
  // New or newly visible theme.
  if (row.priorDeals <= 1 && row.focusDeals >= 1) return "emerging";
  return null;
}

export function buildTractionInterestMap(
  deals: VcTractionDeal[],
  opts?: { focusYear?: number; priorYears?: number[]; it?: boolean },
): TractionInterestMap {
  const focusYear = opts?.focusYear ?? new Date().getFullYear();
  const priorYears =
    opts?.priorYears ??
    [focusYear - 3, focusYear - 2, focusYear - 1].filter((y) => y >= 2018);
  const priorSet = new Set(priorYears);
  const it = Boolean(opts?.it);
  const acc = new Map<string, Acc>();

  for (const deal of deals) {
    const y = dealYear(deal);
    if (y == null) continue;
    const inFocus = y === focusYear;
    const inPrior = priorSet.has(y);
    if (!inFocus && !inPrior) continue;

    for (const key of dealModalityIds(deal)) {
      bump(acc, "modality", key, MODALITY_LABEL[key] || key, deal, inFocus);
    }
    for (const key of dealAreaKeys(deal)) {
      bump(acc, "area", key, areaLabel(key, it), deal, inFocus);
    }

    for (const tech of deal.technologies || []) {
      const key = normalizeTechKey(String(tech || ""));
      if (!key || TECH_STOP.has(key) || key.length < 3) continue;
      if (modalityIdFromAlias(key) || classifyAreaFromText(key)) continue;
      bump(acc, "technology", key, key, deal, inFocus);
    }
  }

  const themes: InterestTheme[] = [];
  for (const row of acc.values()) {
    const tag = classifyTag(row, priorYears.length);
    if (!tag) continue;
    // Drop thin technology chips: they open an empty Path (0 papers/patents/start-ups)
    // while the real signal already lives on a modality/area chip.
    if (row.axis === "technology") {
      const total = row.focusDeals + row.priorDeals;
      if (total < 3 && tag !== "surging") continue;
      if (tag === "emerging" && row.focusDeals < 2) continue;
    }
    const priorAvg = row.priorDeals / Math.max(priorYears.length, 1);
    themes.push({
      axis: row.axis,
      key: row.key,
      label: row.label,
      tag,
      focusDeals: row.focusDeals,
      priorDeals: row.priorDeals,
      focusValueUsd: row.focusValueUsd,
      priorValueUsd: row.priorValueUsd,
      lift: Math.round((row.focusDeals / Math.max(priorAvg, 0.5)) * 10) / 10,
      hotToday: false,
      sampleDealIds: row.sampleDealIds,
    });
  }

  const rank = (a: InterestTheme, b: InterestTheme) =>
    TAG_WEIGHT[b.tag] - TAG_WEIGHT[a.tag] ||
    b.focusDeals - a.focusDeals ||
    b.lift - a.lift ||
    a.label.localeCompare(b.label);

  themes.sort(rank);

  // Flame: top HOT_TODAY_LIMIT by hotTodayScore (surging naturally ranks first).
  const hotIds = new Set(
    [...themes]
      .sort(
        (a, b) =>
          hotTodayScore(b) - hotTodayScore(a) || a.label.localeCompare(b.label),
      )
      .slice(0, HOT_TODAY_LIMIT)
      .map((t) => `${t.axis}:${t.key}`),
  );
  for (const t of themes) {
    t.hotToday = hotIds.has(`${t.axis}:${t.key}`);
  }

  const byId = new Map(themes.map((t) => [`${t.axis}:${t.key}`, t]));
  const cliffAreas = buildPatentCliffInterestThemes(deals, {
    focusYear,
    priorYears,
    it,
    byId,
  });

  return {
    focusYear,
    priorYears,
    themes,
    enduring: themes.filter((t) => t.tag === "enduring"),
    surging: themes.filter((t) => t.tag === "surging"),
    emerging: themes.filter((t) => t.tag === "emerging"),
    cliffAreas,
  };
}

/**
 * Third interest-map block: patent-cliff therapeutic areas (indications).
 * Prefer mapped desk area ids so Path census / deal matching stay shared with
 * prolonged/recent chips; unmapped cliffs stay as technology labels.
 */
function buildPatentCliffInterestThemes(
  deals: VcTractionDeal[],
  opts: {
    focusYear: number;
    priorYears: number[];
    it: boolean;
    byId: Map<string, InterestTheme>;
  },
): InterestTheme[] {
  const priorSet = new Set(opts.priorYears);
  const out: InterestTheme[] = [];

  for (const cliff of listPatentCliffIndications()) {
    const axis: InterestAxis = cliff.areaId ? "area" : "technology";
    const key = cliff.areaId || normalizeTechKey(cliff.label);
    if (!key) continue;
    const id = `${axis}:${key}`;
    const existing = opts.byId.get(id);

    let focusDeals = existing?.focusDeals ?? 0;
    let priorDeals = existing?.priorDeals ?? 0;
    let focusValueUsd = existing?.focusValueUsd ?? 0;
    let priorValueUsd = existing?.priorValueUsd ?? 0;
    const sampleDealIds = existing?.sampleDealIds ? [...existing.sampleDealIds] : [];

    // Unmapped cliff TAs (e.g. Plasma-derived) have no prolonged/recent twin — count deals
    // via patentCliff.areas / therapeuticArea label overlap.
    if (!cliff.areaId) {
      focusDeals = 0;
      priorDeals = 0;
      focusValueUsd = 0;
      priorValueUsd = 0;
      sampleDealIds.length = 0;
      for (const deal of deals) {
        const y = dealYear(deal);
        if (y == null) continue;
        const inFocus = y === opts.focusYear;
        const inPrior = priorSet.has(y);
        if (!inFocus && !inPrior) continue;
        if (!dealMatchesCliffLabel(deal, cliff.label)) continue;
        const usd = headlineDealUsd(deal);
        if (inFocus) {
          focusDeals += 1;
          focusValueUsd += usd;
        } else {
          priorDeals += 1;
          priorValueUsd += usd;
        }
        if (sampleDealIds.length < 6 && deal.id) sampleDealIds.push(String(deal.id));
      }
    }

    const priorAvg = priorDeals / Math.max(opts.priorYears.length, 1);
    const tag =
      classifyTag(
        {
          axis,
          key,
          label: cliff.label,
          focusDeals,
          priorDeals,
          focusValueUsd,
          priorValueUsd,
          sampleDealIds,
        },
        opts.priorYears.length,
      ) || (focusDeals + priorDeals > 0 ? "enduring" : "emerging");

    out.push({
      axis,
      key,
      // Prefer desk label for Alzheimer so IT/EN Path chips match Start-ups.
      label:
        cliff.areaId === "alzheimer"
          ? STARTUP_AREA_LABEL.alzheimer[opts.it ? "it" : "en"]
          : cliff.label,
      tag,
      focusDeals,
      priorDeals,
      focusValueUsd,
      priorValueUsd,
      lift: Math.round((focusDeals / Math.max(priorAvg, 0.5)) * 10) / 10,
      hotToday: false,
      sampleDealIds,
      fromCliff: true,
      cliffRiskUsd: cliff.riskMn > 0 ? cliff.riskMn * 1e6 : 0,
      cliffOnPatentList: cliff.onPatentList !== false,
    });
  }

  return out;
}

function dealMatchesCliffLabel(deal: VcTractionDeal, label: string): boolean {
  const want = label.trim().toLowerCase();
  if (!want) return false;
  for (const area of deal.patentCliff?.areas || []) {
    const k = String(area.k || area.ta || "")
      .trim()
      .toLowerCase();
    if (k && (k === want || k.includes(want) || want.includes(k))) return true;
  }
  const ta = String(deal.therapeuticArea || "")
    .trim()
    .toLowerCase();
  return Boolean(ta && (ta === want || ta.includes(want) || want.includes(ta)));
}

function themeIndex(map: TractionInterestMap): Map<string, InterestTheme> {
  const out = new Map<string, InterestTheme>();
  for (const t of map.themes) out.set(`${t.axis}:${t.key}`, t);
  return out;
}

export function matchStartupsToInterest(
  companies: PlatformCompany[],
  interest: TractionInterestMap,
  opts?: { limit?: number },
): MatchedOpportunity[] {
  const index = themeIndex(interest);
  const limit = opts?.limit ?? 40;
  const out: MatchedOpportunity[] = [];

  for (const row of companies) {
    const name = String(row.name || "").trim();
    if (!name) continue;
    const mods = startupModalities(row) as StartupModalityId[];
    const area = classifyStartupArea(row);
    const blob = [
      name,
      ...(row.techHints || []),
      ...(row.families || []),
      ...(row.indications || []),
      row.indication?.en || "",
      row.technology?.en || "",
      row.valueProposition?.en || "",
      row.pipeline?.en || "",
      row.leadCandidate || "",
      row.webSnippet || "",
      ...(row.modalities || []),
      ...(row.clinicalPrimary?.interventions || []),
      row.clinicalPrimary?.briefTitle || "",
    ]
      .join(" ")
      .toLowerCase();

    const matched: MatchedOpportunity["matchedThemes"] = [];
    const tagSet = new Set<InterestTag>();
    let score = 0;

    for (const m of mods) {
      const th = index.get(`modality:${m}`);
      if (th) {
        matched.push({ axis: "modality", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        score += TAG_WEIGHT[th.tag];
      }
    }
    if (area) {
      const th = index.get(`area:${area}`);
      if (th) {
        matched.push({ axis: "area", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        score += TAG_WEIGHT[th.tag] + 1;
      }
    }
    const primaryArea = pinnedDiseaseArea(area);
    for (const th of interest.themes) {
      if (th.axis === "modality") {
        // Soft-match Path modality chips (e.g. Bispecific / BiTE) when Gemini
        // left modalities empty but the website / pipeline names the modality.
        if (matched.some((m) => m.axis === "modality" && m.key === th.key)) continue;
        if (
          modalityMentionedInText(blob, th.key) ||
          (th.key === "bispecific" && BISPECIFIC_RE.test(blob)) ||
          textMatchesAnyTerm(blob, themeIndicationSearchTerms(th))
        ) {
          matched.push({ axis: "modality", key: th.key, tag: th.tag, label: th.label });
          tagSet.add(th.tag);
          score += TAG_WEIGHT[th.tag];
        }
        continue;
      }
      if (th.axis === "area") {
        if (matched.some((m) => m.axis === "area" && m.key === th.key)) continue;
        // Primary vertical wins: an oncology co with a diabetes side-line must
        // not soft-match into Diabetes & obesity (Continuity Biosciences case).
        if (primaryArea && primaryArea !== th.key.toLowerCase()) continue;
        if (textMatchesAnyTerm(blob, themeIndicationSearchTerms(th))) {
          matched.push({ axis: "area", key: th.key, tag: th.tag, label: th.label });
          tagSet.add(th.tag);
          score += TAG_WEIGHT[th.tag] + 1;
        }
        continue;
      }
      if (th.axis !== "technology") continue;
      if (
        technologyMentionedInText(blob, th.key) ||
        textMatchesAnyTerm(blob, themeIndicationSearchTerms(th))
      ) {
        matched.push({ axis: "technology", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        score += TAG_WEIGHT[th.tag];
      }
    }

    if (!matched.length || score <= 0) continue;
    // Prefer multi-axis overlap.
    const axes = new Set(matched.map((m) => m.axis));
    if (axes.size >= 2) score += 2;

    const patentNums = (row.patentNumbers || [])
      .map((n) => String(n || "").trim())
      .filter(Boolean)
      .slice(0, 8);

    const incorp = String(row.incorporatedOn || "").trim() || null;
    const lastRound = companyLastFundingLabel(row);
    const raised = companyTotalRaisedLabel(row);
    out.push({
      kind: "startup",
      id: String(row.id || row.companyNumber || name),
      name,
      score,
      tags: primaryInterestTags(tagSet),
      matchedThemes: dedupeMatched(matched),
      modalities: mods,
      area,
      country: row.country ? String(row.country).toLowerCase() : null,
      detail: row.nasdaqTicker
        ? `Nasdaq ${row.nasdaqTicker}`
        : row.city || row.mapCity || null,
      href: row.website || row.href || null,
      relatedPatentNumbers: patentNums.length ? patentNums : undefined,
      eventDate: incorp,
      clinical: isClinicalStageCompany(row),
      lastFundingRound: lastRound !== "na" ? lastRound : null,
      totalRaised: raised !== "na" ? raised : null,
    });
  }

  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

export type DeskPatentLite = {
  id?: string;
  number?: string;
  title?: string;
  short?: { en?: string; it?: string } | null;
  href?: string | null;
  families?: string[];
  modalities?: string[];
  indication?: { en?: string; it?: string } | string | null;
  technology?: { en?: string; it?: string } | string | null;
  valueProposition?: { en?: string; it?: string } | string | null;
  note?: { en?: string; it?: string } | string | null;
  claims?: string | null;
  owners?: string[];
  country?: string | null;
  /** Publication / grant year on the desk. */
  year?: number | null;
  /** Earliest filing / priority year when known. */
  filingYear?: number | null;
};

/** Infer UK/IT from assignee / owner text when the desk row has no country. */
export function inferUkItCountryFromOwners(
  owners: string[] | null | undefined,
): "uk" | "it" | null {
  const blob = (owners || []).map(String).join(" ").toLowerCase();
  if (!blob.trim()) return null;
  if (
    /\b(universit[aà]|universita'|univ\.?\s+degli|politecnico|istituto|consiglio nazionale|san raffaele|humanitas|telethon|magna graecia|sapienza|bocconi|fondazione|catanzaro)\b/i.test(
      blob,
    )
  ) {
    return "it";
  }
  if (
    /\b(university of|oxford|cambridge|exeter|imperial|ucl\b|king'?s college|edinburgh|manchester|birmingham|bristol|glasgow|leeds|sheffield|nottingham|southampton|queen mary|innovation limited|college london|francis crick|wellcome|babraham)\b/i.test(
      blob,
    )
  ) {
    return "uk";
  }
  return null;
}

export type DeskPaperLite = {
  id?: string;
  title?: string;
  href?: string | null;
  note?: { en?: string; it?: string } | null;
  abstract?: string | null;
  venue?: string | null;
  country?: string | null;
  /** ISO publication date when known. */
  publishedDate?: string | null;
  year?: number | null;
};

/** Prefer YYYY-MM-DD; fall back to year-only. */
function coerceEventDate(
  isoOrEmpty: string | null | undefined,
  year: number | null | undefined,
): string | null {
  const raw = String(isoOrEmpty || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  if (/^\d{4}$/.test(raw)) return raw;
  if (typeof year === "number" && Number.isFinite(year) && year >= 1900 && year <= 2100) {
    return String(Math.trunc(year));
  }
  return null;
}

/** Desk patent family → modality cue used on the interest map. */
const FAMILY_TO_MODALITY: Record<string, string> = {
  conjugate: "adc",
  linker: "adc",
  payload: "adc",
  carrier: "platform",
  barrier: "platform",
  half_life: "platform",
};

/**
 * Detect treatment modalities from patent/paper free text + delivery families.
 * Stronger than bare substring on "ADC" — titles usually say "antibody-drug conjugate".
 */
function detectModalitiesFromPatentish(
  text: string,
  families: readonly string[] = [],
): string[] {
  const blob = String(text || "").toLowerCase();
  const hits = new Set<string>();
  const primary = normalizeStartupModalityId(blob);
  if (primary) hits.add(primary);
  // Extra cues normalizeStartupModalityId may miss when buried in long claims.
  if (BISPECIFIC_RE.test(blob)) hits.add("bispecific");
  if (/\badc\b|antibody[\s-]?drug|immunoconjugat|drug\s*conjugat/.test(blob)) hits.add("adc");
  if (/\bantibod|\bmab\b|\bnanobod|\bvhh\b/.test(blob)) hits.add("antibody");
  if (/\bsmall\s*mol|\binhibitor|\bagonist|\bantagonist/.test(blob)) hits.add("small_mol");
  if (/\bpeptide|\bpeptidomimetic/.test(blob)) hits.add("peptide");
  if (/\bsirna\b|\baso\b|\bmrna\b|\bantisense|\boligonucleotide/.test(blob)) hits.add("rna");
  if (/\bprotac\b/.test(blob)) hits.add("protac");
  if (/\bdegrader|\bmolecular\s*glue/.test(blob)) hits.add("degrader");
  if (/\bcell\s*therap|\bcar[\s-]?t\b/.test(blob)) hits.add("cell_therapy");
  if (/\bgene\s*therap|\baav\b|\blentivir/.test(blob)) hits.add("gene_therapy");
  if (/\bradioligan|\bradiopharm|\blutetium|\bactini/.test(blob)) hits.add("radioligand");
  if (/\bvaccine|\bimmunogen/.test(blob)) hits.add("vaccine");
  if (DIGITAL_HEALTH_RE.test(blob)) hits.add("digital_health");
  if (/\bplatform\s+technolog|delivery\s+platform|modular\s+platform/.test(blob)) {
    hits.add("platform");
  }
  for (const f of families) {
    const mapped = FAMILY_TO_MODALITY[String(f || "").toLowerCase()];
    if (mapped) hits.add(mapped);
  }
  return [...hits];
}

function langField(val: { en?: string; it?: string } | string | null | undefined): string {
  if (!val) return "";
  if (typeof val === "string") return val;
  return String(val.en || val.it || "");
}

/** Word-boundary modality mention — never bare `includes("adc")` (hits "advancing"). */
function modalityMentionedInText(blob: string, modalityKey: string): boolean {
  const key = String(modalityKey || "")
    .trim()
    .toLowerCase();
  if (!key) return false;
  const label = (MODALITY_LABEL[key] || "").toLowerCase();
  const alt = key.replace(/_/g, "[\\s_-]+");
  const needles = [key, alt, label].filter(Boolean);
  for (const n of needles) {
    if (!n) continue;
    try {
      if (new RegExp(`(?:^|[^a-z0-9])(?:${n})(?:[^a-z0-9]|$)`, "i").test(blob)) return true;
    } catch {
      if (blob.includes(n.replace(/\[\\s_-\]\+/g, " "))) return true;
    }
  }
  // Strong lexical cues already covered by detectModalitiesFromPatentish for common ids.
  return false;
}

function technologyMentionedInText(blob: string, techKey: string): boolean {
  const key = String(techKey || "")
    .trim()
    .toLowerCase();
  if (key.length < 3) return false;
  try {
    return new RegExp(
      `(?:^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[^a-z0-9]|$)`,
      "i",
    ).test(blob);
  } catch {
    return blob.includes(key);
  }
}

function scoreTextAgainstInterest(
  text: string,
  interest: TractionInterestMap,
  index: Map<string, InterestTheme>,
  opts?: { families?: readonly string[] },
): {
  score: number;
  tags: InterestTag[];
  matched: MatchedOpportunity["matchedThemes"];
  area: string | null;
  modalities: string[];
} {
  const blob = text.toLowerCase();
  const area = classifyAreaFromText(text);
  const matched: MatchedOpportunity["matchedThemes"] = [];
  const tagSet = new Set<InterestTag>();
  const mods: string[] = [];
  let score = 0;

  if (area) {
    const th = index.get(`area:${area}`);
    if (th) {
      matched.push({ axis: "area", key: th.key, tag: th.tag, label: th.label });
      tagSet.add(th.tag);
      score += TAG_WEIGHT[th.tag] + 1;
    }
  }

  const detected = detectModalitiesFromPatentish(text, opts?.families || []);
  for (const mid of detected) {
    const th = index.get(`modality:${mid}`);
    if (!th) continue;
    matched.push({ axis: "modality", key: th.key, tag: th.tag, label: th.label });
    tagSet.add(th.tag);
    mods.push(th.key);
    score += TAG_WEIGHT[th.tag];
  }

  for (const th of interest.themes) {
    if (th.axis === "modality") {
      // Fallback when detector missed — word-boundary only (avoid "adc"⊂"advancing").
      if (mods.includes(th.key)) continue;
      if (modalityMentionedInText(blob, th.key)) {
        matched.push({ axis: "modality", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        mods.push(th.key);
        score += TAG_WEIGHT[th.tag];
      }
    } else if (th.axis === "area") {
      if (matched.some((m) => m.axis === "area" && m.key === th.key)) continue;
      if (textMatchesAnyTerm(blob, themeIndicationSearchTerms(th))) {
        matched.push({ axis: "area", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        score += TAG_WEIGHT[th.tag] + 1;
      }
    } else if (
      th.axis === "technology" &&
      (technologyMentionedInText(blob, th.key) ||
        textMatchesAnyTerm(blob, themeIndicationSearchTerms(th)))
    ) {
      matched.push({ axis: "technology", key: th.key, tag: th.tag, label: th.label });
      tagSet.add(th.tag);
      score += TAG_WEIGHT[th.tag];
    }
  }
  const axes = new Set(matched.map((m) => m.axis));
  if (axes.size >= 2) score += 2;
  return {
    score,
    tags: primaryInterestTags(tagSet),
    matched: dedupeMatched(matched),
    area,
    modalities: [...new Set(mods)],
  };
}

/** Match Platforms desk patents against Traction hot themes. */
export function matchPatentsToInterest(
  patents: DeskPatentLite[],
  interest: TractionInterestMap,
  opts?: { limit?: number },
): MatchedOpportunity[] {
  const index = themeIndex(interest);
  const limit = opts?.limit ?? 20;
  const out: MatchedOpportunity[] = [];
  for (const row of patents) {
    const title = String(row.title || langField(row.short) || row.number || "").trim();
    if (!title) continue;
    const families = (row.families || []).map(String);
    const text = [
      title,
      langField(row.short),
      langField(row.indication),
      langField(row.technology),
      langField(row.valueProposition),
      langField(row.note),
      row.claims || "",
      ...families,
      ...(row.modalities || []),
      ...(row.owners || []),
    ].join(" ");
    const scored = scoreTextAgainstInterest(text, interest, index, { families });
    if (!scored.matched.length || scored.score <= 0) continue;
    const rawCountry = row.country ? String(row.country).toLowerCase() : null;
    const country =
      rawCountry === "uk" || rawCountry === "it"
        ? rawCountry
        : inferUkItCountryFromOwners(row.owners);
    out.push({
      kind: "patent",
      id: String(row.number || row.id || title),
      name: title,
      score: scored.score,
      tags: scored.tags,
      matchedThemes: scored.matched,
      modalities: scored.modalities.length
        ? scored.modalities
        : (row.modalities || []).map(String),
      area: scored.area,
      country,
      detail: (row.owners || []).slice(0, 2).join(" · ") || row.number || null,
      href: row.href || null,
      relatedPatentNumbers: row.number ? [String(row.number)] : undefined,
      eventDate: coerceEventDate(null, row.year ?? row.filingYear ?? null),
    });
  }
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

/** Match Platforms desk papers against Traction hot themes. */
export function matchPapersToInterest(
  papers: DeskPaperLite[],
  interest: TractionInterestMap,
  opts?: { limit?: number },
): MatchedOpportunity[] {
  const index = themeIndex(interest);
  const limit = opts?.limit ?? 20;
  const out: MatchedOpportunity[] = [];
  for (const row of papers) {
    const title = String(row.title || "").trim();
    if (!title) continue;
    const text = [title, row.note?.en || "", row.abstract || "", row.venue || ""].join(" ");
    const scored = scoreTextAgainstInterest(text, interest, index);
    if (!scored.matched.length || scored.score <= 0) continue;
    out.push({
      kind: "paper",
      id: String(row.id || row.href || title),
      name: title,
      score: scored.score,
      tags: scored.tags,
      matchedThemes: scored.matched,
      modalities: scored.modalities,
      area: scored.area,
      country: row.country ? String(row.country).toLowerCase() : null,
      detail: row.venue || null,
      href: row.href || null,
      eventDate: coerceEventDate(row.publishedDate, row.year ?? null),
    });
  }
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

function dedupeMatched(
  rows: MatchedOpportunity["matchedThemes"],
): MatchedOpportunity["matchedThemes"] {
  const seen = new Set<string>();
  const out: MatchedOpportunity["matchedThemes"] = [];
  for (const r of rows) {
    const k = `${r.axis}:${r.key}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

export type SimOpportunityLite = {
  ticker: string;
  completionDate?: string | null;
  indication?: string | null;
  drug?: string | null;
  company?: string | null;
};

/** Tag simulation opportunities whose indication/text overlaps hot Traction themes. */
export function matchSimulationToInterest(
  rows: SimOpportunityLite[],
  interest: TractionInterestMap,
  opts?: { limit?: number },
): MatchedOpportunity[] {
  const limit = opts?.limit ?? 30;
  const out: MatchedOpportunity[] = [];
  for (const row of rows) {
    const ticker = String(row.ticker || "").trim().toUpperCase();
    if (!ticker) continue;
    const text = [row.indication, row.drug, row.company, ticker].filter(Boolean).join(" ");
    if (!text.trim()) continue;
    const area = classifyAreaFromText(text);
    const blob = text.toLowerCase();
    const matched: MatchedOpportunity["matchedThemes"] = [];
    const tagSet = new Set<InterestTag>();
    let score = 0;

    if (area) {
      const th = interest.themes.find((t) => t.axis === "area" && t.key === area);
      if (th) {
        matched.push({ axis: "area", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        score += TAG_WEIGHT[th.tag] + 1;
      }
    }
    for (const th of interest.themes) {
      if (th.axis === "modality") {
        if (modalityMentionedInText(blob, th.key)) {
          matched.push({ axis: "modality", key: th.key, tag: th.tag, label: th.label });
          tagSet.add(th.tag);
          score += TAG_WEIGHT[th.tag];
        }
      } else if (th.axis === "technology" && technologyMentionedInText(blob, th.key)) {
        matched.push({ axis: "technology", key: th.key, tag: th.tag, label: th.label });
        tagSet.add(th.tag);
        score += TAG_WEIGHT[th.tag];
      }
    }
    if (!matched.length) continue;
    out.push({
      kind: "simulation",
      id: `${ticker}|${row.completionDate || ""}`,
      name: ticker,
      score,
      tags: primaryInterestTags(tagSet),
      matchedThemes: dedupeMatched(matched),
      modalities: matched.filter((m) => m.axis === "modality").map((m) => m.key),
      area: area,
      country: null,
      detail: [row.drug, row.indication].filter(Boolean).join(" · ") || null,
      href: null,
    });
  }
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

export function interestTagLabel(tag: InterestTag, it: boolean): string {
  if (tag === "surging") return it ? "In forte aumento" : "Surging";
  if (tag === "enduring") return it ? "Interesse persistente" : "Enduring";
  return it ? "Nuova area" : "Emerging";
}

export function themeIdentity(theme: InterestTheme): string {
  return `${theme.axis}:${theme.key}`;
}

/** First calendar year on the space interest chart. */
export const SPACE_SERIES_START_YEAR = 2019;

export type SpaceYearPoint = {
  year: number;
  /** Traction deals in this space (M&A, licensing, partnership, …). */
  deals: number;
  /** Headline deal value in USD (announced total, else upfront + milestones). */
  valueUsd: number;
  /**
   * Papers in this space. Prefer OpenAlex space×year census (2019+);
   * else the thinner desk screen. Null outside the corpus years.
   */
  papers: number | null;
  /**
   * Patents in this space from the keyword census (EPO OPS / BigQuery).
   * Null when census is missing or outside the corpus years — never desk counts.
   */
  patents: number | null;
  /**
   * Desk start-ups in this space by incorporation year.
   * Null outside 2019–today when no incorporation dates are present.
   */
  startups: number | null;
  /**
   * Clinical maturity M = (n₃+n₄)/(n₁+n₂+n₃+n₄) from ClinicalTrials.gov
   * keyword × StartDate year. Null outside the census window.
   */
  clinicalM: number | null;
};

export type ClinicalMaturityCell = {
  n1_4?: number;
  n3_4?: number;
  m?: number;
};

export function clinicalMaturityFromCell(
  cell: ClinicalMaturityCell | number | null | undefined,
): number | null {
  if (typeof cell === "number" && Number.isFinite(cell)) return cell;
  if (!cell || typeof cell !== "object") return null;
  if (typeof cell.m === "number" && Number.isFinite(cell.m)) return cell.m;
  const denom = Number(cell.n1_4);
  const numer = Number(cell.n3_4);
  if (!Number.isFinite(denom) || denom <= 0) return null;
  if (!Number.isFinite(numer) || numer < 0) return null;
  return numer / denom;
}

function headlineDealUsd(deal: VcTractionDeal): number {
  if (typeof deal.valueUsd === "number" && Number.isFinite(deal.valueUsd) && deal.valueUsd > 0) {
    return deal.valueUsd;
  }
  const upfront =
    typeof deal.upfrontUsd === "number" && Number.isFinite(deal.upfrontUsd) && deal.upfrontUsd > 0
      ? deal.upfrontUsd
      : 0;
  const milestones =
    typeof deal.milestonesUsd === "number" &&
    Number.isFinite(deal.milestonesUsd) &&
    deal.milestonesUsd > 0
      ? deal.milestonesUsd
      : 0;
  return upfront + milestones;
}

function calendarYear(raw: number | string | null | undefined): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const n = Math.trunc(raw);
    return n >= 1990 && n <= 2100 ? n : null;
  }
  const y = String(raw || "").trim().slice(0, 4);
  if (!/^\d{4}$/.test(y)) return null;
  const n = Number(y);
  return n >= 1990 && n <= 2100 ? n : null;
}

function paperMatchBlob(row: DeskPaperLite): string {
  return [row.title, row.note?.en || "", row.note?.it || "", row.abstract || "", row.venue || ""]
    .join(" ")
    .trim();
}

/** Same space rules as the interest-map chips, applied to one patent or paper. */
export function deskTextMatchesTheme(
  theme: InterestTheme,
  text: string,
  opts?: { families?: readonly string[]; modalities?: readonly string[] },
): boolean {
  const blob = String(text || "");
  if (!blob.trim() && !(opts?.modalities || []).length) return false;
  if (theme.axis === "modality") {
    const detected = new Set(detectModalitiesFromPatentish(blob, opts?.families || []));
    for (const raw of opts?.modalities || []) {
      const id = normalizeStartupModalityId(String(raw));
      if (id) detected.add(id);
    }
    if (detected.has(theme.key)) return true;
    return modalityMentionedInText(blob.toLowerCase(), theme.key);
  }
  if (theme.axis === "area" || theme.axis === "technology") {
    const area = umbrellaAreaIdForTheme(theme);
    if (area && classifyAreaFromText(blob) === area) return true;
    if (theme.axis === "area" && classifyAreaFromText(blob) === theme.key) return true;
    // Intermediate step: expand umbrella → indication names, then match any.
    if (textMatchesAnyTerm(blob, themeIndicationSearchTerms(theme))) return true;
    return technologyMentionedInText(blob.toLowerCase(), theme.key);
  }
  return false;
}

function observedYearSpan(years: number[]): { min: number; max: number } | null {
  if (!years.length) return null;
  let min = years[0]!;
  let max = years[0]!;
  for (const y of years) {
    if (y < min) min = y;
    if (y > max) max = y;
  }
  return { min, max };
}

export function themeCensusKey(theme: InterestTheme): string {
  return `${theme.axis}:${theme.key}`;
}

/**
 * Census lookup keys for a theme. Technology chips (e.g. "precision oncology")
 * rarely have their own space×year row — fall back to the nearest area/modality.
 */
export function themeCensusKeys(theme: InterestTheme): string[] {
  const primary = themeCensusKey(theme);
  const keys = [primary];
  const push = (k: string) => {
    if (!keys.includes(k)) keys.push(k);
  };
  // Umbrella areas / tech chips share the same OpenAlex / Patents / CT.gov rows.
  const umbrella = umbrellaAreaIdForTheme(theme);
  if (umbrella) push(`area:${umbrella}`);

  // Indication fragments that slipped through as raw area keys (e.g. "obesity"
  // before classifyAreaFromText learned obesit\w*) still need the census row.
  if (theme.axis === "area") {
    const blob = `${theme.key} ${theme.label}`.toLowerCase();
    if (/diabet|obesit|glp|incretin|nash|masld|mash/.test(blob)) {
      push("area:diabetes_obesity");
    }
  }

  if (theme.axis === "technology") {
    const blob = `${theme.key} ${theme.label}`.toLowerCase();
    if (/oncol|cancer|tumou?r|haem|hemato|leuk|lymph/.test(blob)) push("area:oncology");
    if (/alzheimer|neurodegener|amyloid|parkinson/.test(blob)) push("area:alzheimer");
    if (/neuro|psychiatr|schizophren|epilep/.test(blob)) push("area:neuroscience");
    if (/cardio|renal|kidney|ckd|heart/.test(blob)) push("area:cardio_renal");
    if (/immuno|psoriasis|lupus|atopic|autoimmune/.test(blob)) push("area:immuno_derm");
    if (/diabet|obesit|glp|incretin|nash|masld|mash/.test(blob)) push("area:diabetes_obesity");
    if (/infect|hiv|hepatitis|antivir|antibiot/.test(blob)) push("area:infectious");
    if (/respir|copd|ipf|cystic/.test(blob)) push("area:respiratory");
    if (/rare|orphan|haemophil|fabry/.test(blob)) push("area:rare");
    if (/gastro|ibd|crohn|colitis/.test(blob)) push("area:gastro");
    if (/vaccin/.test(blob)) push("area:vaccines");
    if (/ophthal|glaucoma|macular|retinal/.test(blob)) push("area:ophthalmology");
    if (/endometr|infertil|menopause|pcos|women/.test(blob)) push("area:womens_health");
    if (/adc|antibody.?drug|conjugat/.test(blob)) push("modality:adc");
    if (/bispecific|engager|bsab/.test(blob)) push("modality:bispecific");
    if (/\brna\b|mrna|sirna|oligo|antisense|aso\b/.test(blob)) push("modality:rna");
    if (/cell.?therap|car-?t|nk cell/.test(blob)) push("modality:cell_therapy");
    if (/gene.?therap|aav|crispr|lentivir/.test(blob)) push("modality:gene_therapy");
    if (/peptide/.test(blob)) push("modality:peptide");
    if (/antibody|mab|nanobod/.test(blob)) push("modality:antibody");
    if (/radioligand|radiopharm|lutetium|actinium/.test(blob)) push("modality:radioligand");
    if (/protac/.test(blob)) push("modality:protac");
    if (/degrader|molecular glue/.test(blob)) push("modality:degrader");
    if (/small.?mol/.test(blob)) push("modality:small_mol");
    if (DIGITAL_HEALTH_RE.test(blob)) push("modality:digital_health");
  }
  return keys;
}

export function pickCensusSpaceSeries<T>(
  spaces: Record<string, T> | null | undefined,
  theme: InterestTheme,
): T | null {
  if (!spaces) return null;
  for (const key of themeCensusKeys(theme)) {
    const row = spaces[key];
    if (row != null) return row;
  }
  return null;
}

export type PatentCensusCountrySlice = "uk" | "it" | "us" | "global" | "total";

function patentCensusYearTotal(
  cell:
    | number
    | { uk?: number; it?: number; us?: number; global?: number; total?: number }
    | null
    | undefined,
  slice: PatentCensusCountrySlice = "global",
): number {
  if (typeof cell === "number" && Number.isFinite(cell)) {
    return slice === "global" || slice === "total" ? cell : 0;
  }
  if (!cell || typeof cell !== "object") return 0;
  if (slice === "uk") return Number(cell.uk) || 0;
  if (slice === "it") return Number(cell.it) || 0;
  if (slice === "us") return Number(cell.us) || 0;
  // Prefer worldwide keyword total (no country filter).
  if (typeof cell.global === "number" && Number.isFinite(cell.global)) return cell.global;
  if (typeof cell.total === "number" && Number.isFinite(cell.total)) return cell.total;
  // USPTO slice as last-resort stand-in when global is still filling.
  if (typeof cell.us === "number" && Number.isFinite(cell.us)) return cell.us;
  return (Number(cell.uk) || 0) + (Number(cell.it) || 0);
}

/**
 * Year-by-year interest for one space: deal capital and count from 2019,
 * papers from OpenAlex worldwide census, patents from EPO OPS / BigQuery
 * census (global keyword totals), start-ups by incorporation year on the desk.
 */
export function buildSpaceInterestYearSeries(input: {
  theme: InterestTheme;
  deals: VcTractionDeal[];
  patents?: DeskPatentLite[];
  papers?: DeskPaperLite[];
  /** Desk start-ups already matched to this theme (any country). */
  startups?: Array<{ eventDate?: string | null }>;
  /** OpenAlex census: year string → count for this space. */
  censusPaperByYear?: Record<string, number> | null;
  censusPaperYearFrom?: number | null;
  censusPaperYearTo?: number | null;
  /** Patent keyword census: year → total or {global,uk,it,total}. */
  censusPatentByYear?: Record<
    string,
    number | { uk?: number; it?: number; global?: number; total?: number }
  > | null;
  censusPatentYearFrom?: number | null;
  censusPatentYearTo?: number | null;
  /** Patent fraction: global (default) or national-office uk/it. */
  censusPatentCountry?: PatentCensusCountrySlice | null;
  /** CT.gov maturity: year → {n1_4,n3_4,m} or bare m. */
  censusClinicalByYear?: Record<string, ClinicalMaturityCell | number> | null;
  censusClinicalYearFrom?: number | null;
  censusClinicalYearTo?: number | null;
  startYear?: number;
  endYear?: number;
}): SpaceYearPoint[] {
  const startYear = input.startYear ?? SPACE_SERIES_START_YEAR;
  const endYear = input.endYear ?? new Date().getFullYear();
  if (endYear < startYear) return [];

  const byYear = new Map<number, SpaceYearPoint>();
  for (let year = startYear; year <= endYear; year += 1) {
    byYear.set(year, {
      year,
      deals: 0,
      valueUsd: 0,
      papers: 0,
      patents: 0,
      startups: 0,
      clinicalM: null,
    });
  }

  for (const deal of input.deals) {
    const year = dealYear(deal);
    if (year == null || year < startYear || year > endYear) continue;
    if (!dealMatchesInterestTheme(deal, input.theme)) continue;
    const row = byYear.get(year);
    if (!row) continue;
    row.deals += 1;
    row.valueUsd += headlineDealUsd(deal);
  }

  const patents = input.patents || [];
  const papers = input.papers || [];
  const patentYears: number[] = [];
  const paperYears: number[] = [];
  const startupYears: number[] = [];
  const paperCensus = input.censusPaperByYear;
  const patentCensus = input.censusPatentByYear;
  const usePaperCensus = Boolean(paperCensus && Object.keys(paperCensus).length);
  const usePatentCensus = Boolean(patentCensus && Object.keys(patentCensus).length);

  const patentSlice: PatentCensusCountrySlice = input.censusPatentCountry || "global";
  if (usePatentCensus && patentCensus) {
    const cFrom = input.censusPatentYearFrom ?? SPACE_SERIES_START_YEAR;
    const cTo = input.censusPatentYearTo ?? endYear;
    for (let year = startYear; year <= endYear; year += 1) {
      const row = byYear.get(year);
      if (!row) continue;
      if (year < cFrom || year > cTo) {
        row.patents = null;
        continue;
      }
      row.patents = patentCensusYearTotal(patentCensus[String(year)], patentSlice);
      patentYears.push(year);
    }
  } else {
    // Never fall back to curated desk patents for the Path chart — that
    // confuses users (desk "1" vs Google/EPO worldwide thousands). Leave null
    // until ``uk_it_space_year_patent_census.json`` is present.
    void patents;
  }

  if (usePaperCensus && paperCensus) {
    const cFrom = input.censusPaperYearFrom ?? SPACE_SERIES_START_YEAR;
    const cTo = input.censusPaperYearTo ?? endYear;
    for (let year = startYear; year <= endYear; year += 1) {
      const row = byYear.get(year);
      if (!row) continue;
      if (year < cFrom || year > cTo) {
        row.papers = null;
        continue;
      }
      row.papers = Number(paperCensus[String(year)] || 0);
      paperYears.push(year);
    }
  } else {
    for (const paper of papers) {
      const year = calendarYear(paper.publishedDate) ?? calendarYear(paper.year);
      if (year == null) continue;
      paperYears.push(year);
      if (year < startYear || year > endYear) continue;
      if (!deskTextMatchesTheme(input.theme, paperMatchBlob(paper))) continue;
      const row = byYear.get(year);
      if (row && row.papers != null) row.papers += 1;
    }
  }

  for (const startup of input.startups || []) {
    const year = calendarYear(startup.eventDate);
    if (year == null) continue;
    startupYears.push(year);
    if (year < startYear || year > endYear) continue;
    const row = byYear.get(year);
    if (row && row.startups != null) row.startups += 1;
  }

  const patentSpan = usePatentCensus
    ? {
        min: input.censusPatentYearFrom ?? SPACE_SERIES_START_YEAR,
        max: input.censusPatentYearTo ?? endYear,
      }
    : null; // no desk fallback — chart hides patents until census exists
  const paperSpan = usePaperCensus
    ? {
        min: input.censusPaperYearFrom ?? SPACE_SERIES_START_YEAR,
        max: input.censusPaperYearTo ?? endYear,
      }
    : observedYearSpan(paperYears);
  // Always keep a continuous start-up line (zeros) so the chart legend stays visible.
  const startupSpan = { min: startYear, max: endYear };
  for (const row of byYear.values()) {
    if (!patentSpan || row.year < patentSpan.min || row.year > patentSpan.max) row.patents = null;
    if (!paperSpan || row.year < paperSpan.min || row.year > paperSpan.max) row.papers = null;
    if (row.year < startupSpan.min || row.year > startupSpan.max) {
      row.startups = null;
    } else if (row.startups == null) {
      row.startups = 0;
    }
  }
  const clinicalCensus = input.censusClinicalByYear;
  const useClinicalCensus = Boolean(clinicalCensus && Object.keys(clinicalCensus).length);
  if (useClinicalCensus && clinicalCensus) {
    const cFrom = input.censusClinicalYearFrom ?? SPACE_SERIES_START_YEAR;
    const cTo = input.censusClinicalYearTo ?? endYear;
    for (let year = startYear; year <= endYear; year += 1) {
      const row = byYear.get(year);
      if (!row) continue;
      if (year < cFrom || year > cTo) {
        row.clinicalM = null;
        continue;
      }
      row.clinicalM = clinicalMaturityFromCell(clinicalCensus[String(year)]);
    }
  }

  return [...byYear.values()];
}

/** True when a Traction deal belongs to an interest-map space (same rules as theme build). */
export function dealMatchesInterestTheme(deal: VcTractionDeal, theme: InterestTheme): boolean {
  if (theme.axis === "modality") {
    return dealModalityIds(deal).has(theme.key);
  }
  if (theme.axis === "area") {
    if (dealAreaKeys(deal).has(theme.key)) return true;
    // Cliff chips keep the LOE indication label even when deals tag a sibling phrasing.
    if (theme.fromCliff && dealMatchesCliffLabel(deal, theme.label)) return true;
    return false;
  }
  if (theme.axis === "technology") {
    if (
      (deal.technologies || []).some(
        (t) => normalizeTechKey(String(t || "")) === theme.key,
      )
    ) {
      return true;
    }
    if (theme.fromCliff && dealMatchesCliffLabel(deal, theme.label)) return true;
    return false;
  }
  return false;
}

/**
 * Matched desk row belongs to the selected interest-map chip.
 * Prefer concrete modality/area fields over the broader matchedThemes bag so
 * clicking Bispecific never surfaces Immunology-only or ADC-only rows.
 */
export function matchBelongsToTheme(
  row: MatchedOpportunity,
  theme: InterestTheme,
): boolean {
  if (theme.axis === "modality") {
    const want = theme.key.toLowerCase();
    if ((row.modalities || []).some((m) => String(m || "").trim().toLowerCase() === want)) {
      return true;
    }
    // Last resort: explicit theme hit in matchedThemes (same axis+key only).
    return row.matchedThemes.some(
      (m) => m.axis === "modality" && m.key.toLowerCase() === want,
    );
  }
  const umbrella = umbrellaAreaIdForTheme(theme);
  if (theme.axis === "area" || umbrella) {
    const want = (umbrella || theme.key).toLowerCase();
    if (row.area && String(row.area).toLowerCase() === want) return true;
    // Desk-pinned disease area blocks soft membership in other area chips.
    const primary = pinnedDiseaseArea(row.area);
    if (primary && primary !== want) return false;
    if (
      row.matchedThemes.some(
        (m) => m.axis === "area" && m.key.toLowerCase() === want,
      )
    ) {
      return true;
    }
    // Expand umbrella → indication bag, match against name / detail / themes.
    const bag = themeIndicationSearchTerms(theme);
    const hay = [row.name, row.detail, row.area, ...row.matchedThemes.map((m) => m.label)]
      .filter(Boolean)
      .join(" ");
    if (textMatchesAnyTerm(hay, bag)) return true;
    if (theme.axis === "area") {
      return row.matchedThemes.some(
        (m) => m.axis === "area" && m.key.toLowerCase() === theme.key.toLowerCase(),
      );
    }
  }
  if (theme.axis === "technology") {
    const want = theme.key.toLowerCase();
    if (
      row.matchedThemes.some(
        (m) => m.axis === "technology" && m.key.toLowerCase() === want,
      )
    ) {
      return true;
    }
    const bag = themeIndicationSearchTerms(theme);
    const hay = [row.name, row.detail, row.area, ...row.matchedThemes.map((m) => m.label)]
      .filter(Boolean)
      .join(" ");
    return textMatchesAnyTerm(hay, bag);
  }
  return false;
}

export function fmtCompactUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}
