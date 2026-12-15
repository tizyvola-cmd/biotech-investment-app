/** Labels / platform tags for Next Gen Scout (Vi26 VC desk). */

export const NEXT_GEN_PLATFORM_ORDER = [
  "protein_eng",
  "payload_chem",
  "multi_ab",
  "multi_target_sm",
  "ai_redesign",
] as const;

export type NextGenPlatformId = (typeof NEXT_GEN_PLATFORM_ORDER)[number];

export const NEXT_GEN_PLATFORM_COLOR: Record<NextGenPlatformId, string> = {
  protein_eng: "#2a78d6",
  payload_chem: "#c98a0b",
  multi_ab: "#1baf7a",
  multi_target_sm: "#eb6834",
  ai_redesign: "#7c5cbf",
};

/** Drug modalities for next-gen scouting filters. */
export const NEXT_GEN_MODALITY_ORDER = [
  "mab",
  "bispecific",
  "adc",
  "cell_gene",
  "peptide",
  "small_mol",
  "oligonucleotide",
  "radioligand",
] as const;

export type NextGenModalityId = (typeof NEXT_GEN_MODALITY_ORDER)[number];

export const NEXT_GEN_MODALITY_COLOR: Record<NextGenModalityId, string> = {
  mab: "#2a78d6",
  bispecific: "#1baf7a",
  adc: "#c98a0b",
  cell_gene: "#c2410c",
  peptide: "#0d9488",
  small_mol: "#eb6834",
  oligonucleotide: "#6366f1",
  radioligand: "#64748b",
};

export const NEXT_GEN_MODALITY_LABEL: Record<NextGenModalityId, { en: string; it: string }> = {
  mab: { en: "mAb / long half-life Ab", it: "mAb / Ab long half-life" },
  bispecific: { en: "Bi/trispecific · TCE", it: "Bi/trispecific · TCE" },
  adc: { en: "ADC / conjugate", it: "ADC / conjugato" },
  cell_gene: { en: "Cell / gene therapy", it: "Cell / gene therapy" },
  peptide: { en: "Peptide / multi-agonist", it: "Peptide / multi-agonista" },
  small_mol: { en: "Small molecule", it: "Small molecule" },
  oligonucleotide: { en: "siRNA / ASO / oligo", it: "siRNA / ASO / oligo" },
  radioligand: { en: "Radioligand", it: "Radioligando" },
};

/** New / next-gen targets sought after patent cliffs. */
export const NEXT_GEN_TARGET_ORDER = [
  "pd1_vegf",
  "trop2_her",
  "bcma_gprc5d",
  "tl1a_il23",
  "ox40_tslp",
  "glp_amylin",
  "fxia_apol1",
  "btk_cns",
  "ras_egfr4",
  "muscarinic",
] as const;

export type NextGenTargetId = (typeof NEXT_GEN_TARGET_ORDER)[number];

export const NEXT_GEN_TARGET_COLOR = "#334155";

export const NEXT_GEN_TARGET_LABEL: Record<NextGenTargetId, { en: string; it: string }> = {
  pd1_vegf: { en: "PD-(L)1 × VEGF", it: "PD-(L)1 × VEGF" },
  trop2_her: { en: "TROP2 / HER2 / next ADC", it: "TROP2 / HER2 / ADC next" },
  bcma_gprc5d: { en: "BCMA / GPRC5D", it: "BCMA / GPRC5D" },
  tl1a_il23: { en: "TL1A / oral IL-23R", it: "TL1A / IL-23R orale" },
  ox40_tslp: { en: "OX40L / TSLP / IL-13", it: "OX40L / TSLP / IL-13" },
  glp_amylin: { en: "GLP / GIP / amylin", it: "GLP / GIP / amylin" },
  fxia_apol1: { en: "FXIa / APOL1 / fibrosis", it: "FXIa / APOL1 / fibrosi" },
  btk_cns: { en: "CNS-penetrant BTK", it: "BTK CNS-penetrant" },
  ras_egfr4: { en: "RAS(ON) / EGFR 4th gen", it: "RAS(ON) / EGFR 4ª gen" },
  muscarinic: { en: "M1/M4 muscarinic", it: "Muscarinici M1/M4" },
};

/** AI tool classes for product development. */
export const NEXT_GEN_AI_TOOL_ORDER = [
  "drug_screening",
  "ab_engineering",
  "target_id",
  "lead_opt",
  "clinical_design",
  "formulation_pd",
] as const;

export type NextGenAiToolId = (typeof NEXT_GEN_AI_TOOL_ORDER)[number];

export const NEXT_GEN_AI_TOOL_COLOR: Record<NextGenAiToolId, string> = {
  drug_screening: "#7c5cbf",
  ab_engineering: "#2a78d6",
  target_id: "#0d9488",
  lead_opt: "#eb6834",
  clinical_design: "#c2410c",
  formulation_pd: "#64748b",
};

export const NEXT_GEN_AI_TOOL_LABEL: Record<NextGenAiToolId, { en: string; it: string }> = {
  drug_screening: {
    en: "AI drug screening",
    it: "AI drug screening",
  },
  ab_engineering: {
    en: "AI antibody engineering",
    it: "AI antibody engineering",
  },
  target_id: {
    en: "AI target ID / biology",
    it: "AI target ID / biologia",
  },
  lead_opt: {
    en: "AI lead optimisation",
    it: "AI lead optimisation",
  },
  clinical_design: {
    en: "AI clinical / patient selection",
    it: "AI clinico / selezione pazienti",
  },
  formulation_pd: {
    en: "AI product development",
    it: "AI product development",
  },
};

export type LangText = { en: string; it: string };

export type NextGenPlatformDef = {
  id: NextGenPlatformId;
  label: LangText;
  blurb: LangText;
};

/**
 * How the product relates to current standard of care / market tech.
 * - innovative: new modality / first-in-class / new target class
 * - improving: next-gen improvement of an existing marketed approach
 * - soc_combination: combination of established SoC modalities
 * - soc_repositioning: known SoC agent studied in a new indication / setting
 */
export type NextGenApproachKind =
  | "innovative"
  | "improving"
  | "soc_combination"
  | "soc_repositioning";

/**
 * What the independent claims actually cover.
 * composition_of_matter — a new compound, antibody, sequence, vector, cell, or composition.
 * repositioning — a new use of a known agent, without a new composition.
 * method — diagnosis, screening, prognosis, or a process that is neither of the above.
 */
export type NextGenMatterKind =
  | "composition_of_matter"
  | "repositioning"
  | "method"
  | "unclassified";

/** Structural identity of the asset as disclosed in the patent (or paper if no patent). */
export type NextGenProductComposition = {
  /** small_molecule | biologic | cell_gene | oligonucleotide | other */
  kind?: string;
  /** IUPAC / INN / chemical name from the filing. */
  chemicalName?: LangText;
  /** Empirical / molecular formula when disclosed (e.g. C10H13FN2O8P). */
  chemicalFormula?: string;
  /** Protein or nucleic-acid sequence when the invention is a biologic / gene construct. */
  sequence?: string;
  /** Expression / delivery vector (AAV serotype, plasmid, cell backbone, …). */
  vector?: LangText;
  /** What the invention *is* — composition of matter in one sentence from the patent. */
  description?: LangText;
};

/** Marketed brand in the same indication that the asset threatens / extends. */
export type NextGenCliffAsset = {
  brand: string;
  company: string;
  indication?: string;
  /** Calendar year of LOE / exclusivity end when known. */
  loeYear?: number | null;
  /** Approximate product revenue at risk (USD millions). */
  revenueUsdM?: number | null;
  note?: string;
};

/** Product / asset identified from corresponding-author papers and/or patents. */
export type NextGenEvidenceProduct = {
  name: string;
  /** Technology / modality of the product. */
  technology: LangText;
  /** Clinical / research indication or application. */
  indication: LangText;
  /** Mechanism of action. */
  moa: LangText;
  /** Protein / molecular target. */
  targetProtein: LangText;
  /** Pathway the MoA engages. */
  pathway: LangText;
  /** Broader biological process. */
  biologicalProcess: LangText;
  /**
   * Advancement of the field / invention — taken from the patent abstract/claims
   * (or the paper significance statement when there is no covering patent yet).
   * Must NOT be a concatenation of modality · MoA · indication tags.
   */
  valueProposition?: LangText;
  /**
   * Narrative cliff summary: which marketed products in this indication expire,
   * when, which pharma, how much revenue is exposed.
   */
  cliffPosition?: LangText;
  /** Structured cliff rows (preferred for UI tables). */
  cliffAssets?: NextGenCliffAsset[];
  /** Composition of matter extracted from the patent (formula, sequence, vector). */
  composition?: NextGenProductComposition;
  /** Explicit approach typology vs SoC / market (optional — UI can also infer). */
  approachKind?: NextGenApproachKind;
  /** Claim classification from Google Patents (composition of matter, repositioning, method). */
  matterKind?: NextGenMatterKind;
  /** Which independent claim drove matterKind, with a short excerpt. */
  matterBasis?: string;
  /** Prior art plus the advance the filing itself states. */
  stateOfArt?: LangText;
  /** Stage if known. */
  stage?: NextGenEvidenceStage;
  /**
   * public_patent — product identified from a published patent.
   * unpublished_project — patent text is not public; project taken from a
   * paper in the last 2 years only.
   */
  evidenceOrigin?: "public_patent" | "unpublished_project";
  /** found = at least one published paper on this product; none = searched, nothing matched. */
  papersStatus?: "found" | "none";
  /** Source paper PMIDs and/or patent numbers that describe this product. */
  sourcePmids?: string[];
  sourcePatents?: string[];
  /** Paper titles when PMID is missing (OpenAlex / DOI-only rows). */
  sourcePaperTitles?: string[];
};

export type NextGenEvidencePerson = {
  name: string;
  role: string;
  focus: string;
  /** Short CV / track-record blurb (facts only — no lane copy-paste). */
  cvSummary?: LangText;
  /** Bullet achievements / why this PI matters (desk + curated). */
  achievements?: LangText | string[];
  /** Interest areas beyond the one-line focus string. */
  focusAreas?: LangText | string[];
  /** OpenAlex / desk metrics when founders row is missing. */
  hIndex?: number | null;
  publications?: number | null;
  patents?: number | null;
  openalexId?: string;
  profileHref?: string;
  /**
   * Contact email scraped from PubMed/EuropePMC author affiliations on papers
   * where this person is first / last-3 / likely corresponding author.
   */
  email?: string;
  /** pubmed | europepmc — where the affiliation email was scraped. */
  emailSource?: string;
  emailMeta?: {
    pmid?: string;
    year?: number | null;
    authorRole?: string;
    source?: string;
    title?: string;
  };
  startups?: Array<{ name: string; role?: string; href?: string; note?: string }>;
  /**
   * Papers where this person is last / corresponding author,
   * with PubMed abstract from the article page.
   * On a public patent they are only evidence for that patent's product.
   * When no public patent ≤5 years exists, only papers from the last 2 years may identify a project.
   */
  correspondingPapers?: NextGenEvidencePaper[];
  /** Patents screened for this inventor, with abstract/claim note when public. */
  inventorPatents?: NextGenEvidencePatent[];
  /**
   * Deep-dive assets. Public patents: one or more products per patent
   * (innovation + indication from the filing, papers only if they describe
   * that product). No public patent ≤5 years: projects from papers in the last 2 years.
   */
  products?: NextGenEvidenceProduct[];
  /** Desk note on screening window / method. */
  screeningNote?: LangText;
  /** @deprecated Prefer products[] — kept optional for older payloads. */
  whyInPlatform?: LangText;
  technology?: LangText;
  valueProposition?: LangText;
  indication?: LangText;
  stage?: NextGenEvidenceStage;
  moa?: LangText;
  targetProtein?: LangText;
  pathway?: LangText;
};

export type NextGenEvidencePaper = {
  year?: number | null;
  title: string;
  href?: string;
  note?: string;
  by?: string;
  /** PubMed ID when sourced from NCBI. */
  pmid?: string;
  journal?: string;
  /** first | last3 | first_last3 — screening positions on the author list. */
  authorRole?: "first" | "last3" | "first_last3" | "last" | "corresponding" | "both" | "middle" | "scholar";
  /** Email from this paper's author affiliation (when present). */
  authorEmail?: string;
  /** Full abstract from PubMed article page (not a desk paraphrase). */
  abstract?: LangText;
  /** @deprecated Use abstract — desk paraphrase of the paper. */
  abstractSummary?: LangText;
};

export type NextGenEvidencePatent = {
  title: string;
  year?: number | null;
  number?: string;
  href?: string;
  note?: string;
  by?: string;
  /** Abstract / first-claim summary from the patent document. */
  abstract?: LangText;
  /** @deprecated Use abstract. */
  abstractSummary?: LangText;
  /** Publication number resolved on Google Patents, when the stored number was an application id. */
  publicationNumber?: string;
  matterKind?: NextGenMatterKind;
  matterBasis?: string;
  /** First independent claim, trimmed. */
  claim1?: string;
  /** BACKGROUND OF THE INVENTION, trimmed. */
  background?: LangText;
  /** SUMMARY OF THE INVENTION, trimmed. */
  summaryOfInvention?: LangText;
  /** CPC symbols at subgroup level. */
  cpc?: string[];
  /** Disease indications declared in the claims or abstract. */
  declaredIndications?: string[];
  assignee?: string;
};

export type NextGenEvidenceLicense = {
  name: string;
  kind: "license" | "spinout" | "tto" | "patent";
  href?: string;
  note?: string;
};

export type NextGenStageId =
  | "discovery"
  | "preclinical"
  | "translational"
  | "licensed"
  | "clinical";

export type NextGenEvidenceStage = {
  id: NextGenStageId | string;
  label: LangText;
};

export type NextGenPlatformEvidence = {
  /** Mechanism of action (shown before stage). */
  moa?: LangText;
  /** Primary target protein / antigen. */
  targetProtein?: LangText;
  /** Short biological pathway summary. */
  pathway?: LangText;
  /** Why this biology matters for the indication / next-gen bet. */
  rationale?: LangText;
  stage?: NextGenEvidenceStage;
  summary: LangText;
  people: NextGenEvidencePerson[];
  papers: NextGenEvidencePaper[];
  patents?: NextGenEvidencePatent[];
  licenses: NextGenEvidenceLicense[];
};

export type NextGenSupplyNode = {
  institute: string;
  country: "uk" | "it";
  platforms: NextGenPlatformId[];
  groups: string[];
  why: LangText;
  modalities?: NextGenModalityId[];
  targets?: NextGenTargetId[];
  aiTools?: NextGenAiToolId[];
  /** Per-platform support for the bollini: people, papers, licenses/spinouts. */
  evidence?: Partial<Record<NextGenPlatformId, NextGenPlatformEvidence>>;
};

type DeskChrome = {
  card: string;
  header: string;
  headerOpen: string;
  badge: string;
};

/** Clinical-stage start-ups — rose overrides country green / azure / indigo. */
export function clinicalStageChrome(): DeskChrome {
  return {
    card: "border-rose-300/90 bg-rose-50/95",
    header: "bg-rose-50/95 hover:bg-rose-100/90",
    headerOpen: "bg-rose-100/95",
    badge: "bg-rose-100/95 text-rose-900 border border-rose-300/80",
  };
}

/** Pastel chrome by desk country. Clinical → rose. */
export function ukItCountryChrome(country: string, clinical?: boolean): DeskChrome {
  if (clinical) return clinicalStageChrome();
  const c = (country || "").toLowerCase();
  if (c === "it") {
    return {
      card: "border-emerald-200/80 bg-emerald-50/90",
      header: "bg-emerald-50/90 hover:bg-emerald-100/80",
      headerOpen: "bg-emerald-100/95",
      badge: "bg-emerald-100/90 text-emerald-800 border border-emerald-200/70",
    };
  }
  if (c === "us" || c === "usa") {
    return {
      card: "border-indigo-200/80 bg-indigo-50/90",
      header: "bg-indigo-50/90 hover:bg-indigo-100/80",
      headerOpen: "bg-indigo-100/95",
      badge: "bg-indigo-100/90 text-indigo-800 border border-indigo-200/70",
    };
  }
  if (c === "fr") {
    return {
      card: "border-violet-200/80 bg-violet-50/90",
      header: "bg-violet-50/90 hover:bg-violet-100/80",
      headerOpen: "bg-violet-100/95",
      badge: "bg-violet-100/90 text-violet-800 border border-violet-200/70",
    };
  }
  if (c === "de") {
    return {
      card: "border-amber-200/80 bg-amber-50/90",
      header: "bg-amber-50/90 hover:bg-amber-100/80",
      headerOpen: "bg-amber-100/95",
      badge: "bg-amber-100/90 text-amber-900 border border-amber-200/70",
    };
  }
  if (c === "nl") {
    return {
      card: "border-orange-200/80 bg-orange-50/90",
      header: "bg-orange-50/90 hover:bg-orange-100/80",
      headerOpen: "bg-orange-100/95",
      badge: "bg-orange-100/90 text-orange-900 border border-orange-200/70",
    };
  }
  if (c === "dk" || c === "se" || c === "fi") {
    return {
      card: "border-cyan-200/80 bg-cyan-50/90",
      header: "bg-cyan-50/90 hover:bg-cyan-100/80",
      headerOpen: "bg-cyan-100/95",
      badge: "bg-cyan-100/90 text-cyan-900 border border-cyan-200/70",
    };
  }
  if (c === "ch" || c === "be" || c === "ie" || c === "es" || c === "at" || c === "pt") {
    return {
      card: "border-teal-200/80 bg-teal-50/90",
      header: "bg-teal-50/90 hover:bg-teal-100/80",
      headerOpen: "bg-teal-100/95",
      badge: "bg-teal-100/90 text-teal-900 border border-teal-200/70",
    };
  }
  if (c === "il" || c === "ca" || c === "au" || c === "sg") {
    return {
      card: "border-fuchsia-200/80 bg-fuchsia-50/90",
      header: "bg-fuchsia-50/90 hover:bg-fuchsia-100/80",
      headerOpen: "bg-fuchsia-100/95",
      badge: "bg-fuchsia-100/90 text-fuchsia-900 border border-fuchsia-200/70",
    };
  }
  if (c === "jp" || c === "kr" || c === "cn") {
    return {
      card: "border-rose-200/80 bg-rose-50/80",
      header: "bg-rose-50/80 hover:bg-rose-100/70",
      headerOpen: "bg-rose-100/90",
      badge: "bg-rose-100/90 text-rose-900 border border-rose-200/70",
    };
  }
  // UK default (and unknown → soft azure).
  return {
    card: "border-sky-200/80 bg-sky-50/90",
    header: "bg-sky-50/90 hover:bg-sky-100/80",
    headerOpen: "bg-sky-100/95",
    badge: "bg-sky-100/90 text-sky-800 border border-sky-200/70",
  };
}

export type NextGenLane = {
  id: string;
  cliffKey: string;
  top5Area: string;
  label: LangText;
  supply: NextGenSupplyNode[];
  /** Default modality / target tags for this cliff indication. */
  modalities?: NextGenModalityId[];
  targets?: NextGenTargetId[];
};

export type NextGenScoutDataset = {
  asof: string;
  title: LangText;
  lead: LangText;
  disclaimer: LangText;
  platforms: NextGenPlatformDef[];
  lanes: NextGenLane[];
  platformExtras: NextGenSupplyNode[];
};
