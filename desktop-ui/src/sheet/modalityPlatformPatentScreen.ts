/**
 * Platforms tab — curated UK/IT university hits for the six delivery families.
 *
 * Screening pipeline (scripts/run_platform_screen_pipeline.py):
 *   Run 1 — keyword-first (screen_platform_keyword_first.py): family seeds →
 *           patents → keep only UK/IT university assignees.
 *   Run 2 — university deep search on desk (+ run-1) unis
 *           (screen_platform_ops_patents.py --platform-unis).
 * Review JSON is curated by hand into this file. Product cards = filings ≤5y.
 */

export const PLATFORM_PATENT_ASOF = "2026-11-03";

export const PLATFORM_FAMILY_ORDER = [
  "conjugate",
  "linker",
  "payload",
  "carrier",
  "barrier",
  "half_life",
] as const;

export type PlatformFamilyId = (typeof PLATFORM_FAMILY_ORDER)[number];

/** Full desk titles — same taxonomy as scripts/platform_family_keywords.py */
export const PLATFORM_FAMILY_LABEL: Record<PlatformFamilyId, { en: string; it: string }> = {
  conjugate: {
    en: "Conjugation & molecular targeting platforms (ligand/antibody-mediated)",
    it: "Piattaforme di coniugazione e targeting molecolare (ligand/antibody-mediated)",
  },
  linker: {
    en: "Advanced linker chemistry (cleavable & stimuli-responsive)",
    it: "Chimica avanzata dei linker (cleavable & stimuli-responsive)",
  },
  payload: {
    en: "Payload engineering (novel & next-gen payloads)",
    it: "Ingegneria del payload (novel & next-gen payloads)",
  },
  carrier: {
    en: "Synthetic envelope & intracellular delivery (formulation & nanotechnology)",
    it: "Sistemi di involucro sintetico e rilascio intracellulare (formulation & nanotechnology)",
  },
  barrier: {
    en: "Biological shuttles for anatomical barriers (barrier-crossing)",
    it: "Navette biologiche per barriere anatomiche (barrier-crossing)",
  },
  half_life: {
    en: "Persistence & systemic recycling modulators (pharmacokinetic enhancers)",
    it: "Modulatori di persistenza e riciclo sistemico (pharmacokinetic enhancers)",
  },
};

/** Compact labels for pie chips / tight spaces */
export const PLATFORM_FAMILY_SHORT: Record<PlatformFamilyId, { en: string; it: string }> = {
  conjugate: { en: "Conjugation", it: "Coniugazione" },
  linker: { en: "Linkers", it: "Linker" },
  payload: { en: "Payload", it: "Payload" },
  carrier: { en: "Synthetic carriers", it: "Involucro sintetico" },
  barrier: { en: "Barrier shuttle", it: "Navette barriera" },
  half_life: { en: "Half-life", it: "Persistenza / PK" },
};

/** Composition-of-matter modality axis — primary pie on the Platforms tab. */
export const PLATFORM_MODALITY_ORDER = ["oligo", "protein", "small_mol"] as const;
export type PlatformModalityId = (typeof PLATFORM_MODALITY_ORDER)[number];

export const PLATFORM_MODALITY_LABEL: Record<PlatformModalityId, { en: string; it: string }> = {
  oligo: {
    en: "Oligonucleotides & nucleic acids",
    it: "Oligonucleotidi e acidi nucleici",
  },
  protein: {
    en: "Proteins, peptides & biologic scaffolds",
    it: "Proteine, peptidi e scaffold biologici",
  },
  small_mol: {
    en: "Small molecules & chemical effectors",
    it: "Piccole molecole ed effettori chimici",
  },
};

export const PLATFORM_MODALITY_SHORT: Record<PlatformModalityId, { en: string; it: string }> = {
  oligo: { en: "Oligo / NA", it: "Oligo / NA" },
  protein: { en: "Protein / peptide", it: "Proteina / peptide" },
  small_mol: { en: "Small molecule", it: "Small molecule" },
};

export const PLATFORM_MODALITY_COLOR: Record<PlatformModalityId, string> = {
  oligo: "#0f6e8c",
  protein: "#2a78d6",
  small_mol: "#c98a0b",
};

const MODALITY_KEYWORDS: Record<PlatformModalityId, string[]> = {
  oligo: [
    "antisense",
    "aso",
    "sirna",
    "mirna",
    "mrna",
    "oligonucleotide",
    "nucleic acid",
    "aptamer",
    "morpholino",
    "pmo",
    "pna",
    "lna",
    "dsrna",
    "ssrna",
    "gapmer",
    "mixmer",
    "dna vaccin",
    "gene delivery",
    "rna delivery",
  ],
  protein: [
    "antibody",
    "antibodies",
    "immunoglobulin",
    "igg",
    "mab",
    "bsab",
    "nanobody",
    "vhh",
    "scfv",
    "fab fragment",
    "fusion protein",
    "peptide",
    "peptidomimetic",
    "cytokine",
    "enzyme",
    "killertrail",
    "immunoconjugate",
    "adc",
    "antibody-drug",
    "antibody–drug",
    "antigen-binding",
    "fcrn",
    "albumin",
  ],
  small_mol: [
    "small molecule",
    "protac",
    "molecular glue",
    "degrader",
    "auristatin",
    "maytansinoid",
    "exatecan",
    "camptothecin",
    "pyrrolobenzodiazepine",
    "duocarmycin",
    "calicheamicin",
    "heterocyclic",
    "warhead",
    "cytotoxic payload",
    "nmt inhibitor",
    "hdac",
  ],
};

/** Fallback when text has no modality keyword — from delivery family. */
const FAMILY_DEFAULT_MODALITY: Record<PlatformFamilyId, PlatformModalityId> = {
  conjugate: "protein",
  linker: "protein",
  payload: "small_mol",
  carrier: "oligo",
  barrier: "protein",
  half_life: "protein",
};

function normalizeBlob(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const TARGET_PHRASE_RES: RegExp[] = [
  /\b(?:anti[- ]?)([A-Z][A-Za-z0-9]{1,14})\b/,
  /\b(?:targeting|against|binds?(?: to)?|directed (?:to|against)|specific for)\s+([A-Z][A-Za-z0-9/-]{1,24})\b/,
  /\b([A-Z][A-Za-z0-9]{1,14})\s+(?:inhibitor|antagonist|agonist|modulator|binder|ligand|degrader|blocker)s?\b/i,
  /\b(?:inhibitor|antagonist|agonist|modulator|degrader)s?\s+of\s+(?:the\s+)?([A-Za-z0-9][A-Za-z0-9\s/-]{1,40}?)(?:\s+(?:signaling|pathway|protein|gene|receptor|kinase))?/i,
  /\b(EGFR|HER2|HER3|ERBB[123]|PD[- ]?L1|PD[- ]?1|CTLA[- ]?4|VEGF|VEGFR|FGFR|MET|ALK|ROS1|BRAF|KRAS|NRAS|PI3K|AKT|mTOR|BTK|JAK[123]?|STAT[123]?|CDK[46]|PARP|BCL[- ]?2|MCL[- ]?1|MDM2|c[- ]?Myc|MYC|TP53|p53|GDF15|JMJD6|SIRT1|HNF4A?|PCSK9|GLP[- ]?1R?|GIPR|ASGPR|PSMA|TROP2|DLL3|CD[0-9]{1,3}|HLA[- ]?[A-Z0-9]+|dystrophin|apelin receptor)\b/i,
];

const TARGET_STOP = new Set(
  [
    "cancer",
    "tumor",
    "tumour",
    "disease",
    "disorder",
    "cells",
    "cell",
    "human",
    "patient",
    "patients",
    "therapy",
    "treatment",
    "use",
    "method",
    "methods",
    "composition",
    "compositions",
    "compound",
    "compounds",
    "molecule",
    "molecules",
    "protein",
    "proteins",
    "peptide",
    "peptides",
    "antibody",
    "antibodies",
    "receptor",
    "receptors",
    "gene",
    "genes",
    "nucleic",
    "acid",
    "rna",
    "dna",
    "mrna",
    "sarna",
    "sirna",
  ].map((w) => w.toLowerCase()),
);

/** Pull a short molecular target / protein label from title + abstract-style text. */
export function molecularTargetFromText(blob: string): string | null {
  const text = (blob || "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  for (const re of TARGET_PHRASE_RES) {
    const m = text.match(re);
    if (!m?.[1]) continue;
    let hit = m[1].replace(/\s+/g, " ").trim().replace(/[.,;:]+$/, "");
    if (hit.length < 2 || hit.length > 48) continue;
    if (TARGET_STOP.has(hit.toLowerCase())) continue;
    // Prefer compact gene/protein tokens.
    if (/^[a-z]/.test(hit) && hit.split(" ").length > 4) continue;
    return hit;
  }
  return null;
}

const INDICATION_NAV =
  /\b(?:about us|about|home|homepage|contact us|contact|contatti|careers|our team|the team|chi sono|login|sign in|privacy policy|cookie policy|read more|vai ai contenuti|pubblicazioni|protocollo|menu|newsletter)\b/gi;

/** Homepage chrome / menu dump mistaken for an indication. */
export function isNavOrMenuScrap(text: string): boolean {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (!t) return true;
  if (
    /no named disease|indication not stated|nessuna malattia|non dichiarata|review claims|rivedi i claim/i.test(
      t,
    )
  ) {
    return true;
  }
  if (isPersonBioScrap(t)) return true;
  const navHits = (t.match(INDICATION_NAV) || []).length;
  if (navHits >= 2) return true;
  if (/\b(?:homepage|vai ai contenuti|chi sono|pubblicazioni|contatti)\b/i.test(t) && navHits >= 1) {
    return true;
  }
  // Title + phone + marketing slogan, no clear disease sentence.
  if (/\b\d{6,}\b/.test(t) && navHits >= 1) return true;
  return false;
}

/** Team / CV blurbs scraped into indication or technology fields. */
export function isPersonBioScrap(text: string): boolean {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length < 12) return false;
  if (
    /^[A-ZÀ-ÖØ-Ý][\w'`.-]+\s+[A-ZÀ-ÖØ-Ý][\w'`.-]+(?:\s+[A-ZÀ-ÖØ-Ý][\w'`.-]+)?\s+(?:Technology Officer|Clinical Development|Business Manager|Senior Researcher|Medical specialist|Chief (?:Executive|Scientific|Technology|Medical|Operating) Officer|Managing Director|Scientific Advisor)\b/.test(
      t,
    )
  ) {
    return true;
  }
  return /\b(?:Technology Officer|Clinical Development(?:\s*&\s*Business)?\s*Manager|Business Manager|Senior Researcher|Medical specialist|Chief (?:Executive|Scientific|Technology|Medical|Operating) Officer)\b/i.test(
    t,
  );
}

/** Compact indication for dense tables — drop auto-ingest placeholders. */
export function indicationLabelForTable(
  indication: { en?: string; it?: string } | string | null | undefined,
  lang: "en" | "it",
): string {
  const raw =
    typeof indication === "string"
      ? indication
      : lang === "it"
        ? indication?.it || indication?.en || ""
        : indication?.en || indication?.it || "";
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (isNavOrMenuScrap(text)) return "";
  // Desk UI is bilingual, but company website scrapes often land Italian in `.en`.
  if (lang === "en" && looksMostlyItalian(text) && !/\b(cancer|oncolog|tumor|disease|therapy|patient)\b/i.test(text)) {
    const enAlt =
      typeof indication === "object" && indication?.en && indication.en !== text
        ? indication.en
        : "";
    if (enAlt && !isNavOrMenuScrap(enAlt) && !looksMostlyItalian(enAlt)) return enAlt;
    return "";
  }
  return text.split(/\s+[—–]\s+(?:inferred|inferita)/i)[0]?.trim() || text;
}

function looksMostlyItalian(text: string): boolean {
  const t = text.toLowerCase();
  const itCue = (t.match(/\b(?:il|lo|la|gli|le|di|del|della|dei|delle|per|con|una|uno|sono|utilizza|attraverso|obiettivo|cancro|tumore|neoplasie|prevenire|proteggere)\b/g) || []).length;
  const enCue = (t.match(/\b(?:the|and|for|with|from|into|cancer|therapy|disease|platform|patients?)\b/g) || []).length;
  return itCue >= 3 && itCue > enCue;
}

/**
 * Turn a scraped homepage into a readable indication.
 * `label` is the disease or use. `full` is the cleaned sentence for the hover window.
 */
export function readableIndication(
  raw: string,
  companyName = "",
): { label: string; full: string } {
  if (isNavOrMenuScrap(raw)) return { label: "", full: "" };
  let text = String(raw || "")
    .replace(/[\uFFFD\u2022\u00b7\u2013\u2014|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const nameTokens = companyName
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .filter((word) => word.length > 3 && !/^(?:s\.?r\.?l\.?|ltd|limited|inc|gmbh|spa|srl|llc|plc)$/i.test(word));
  for (const token of nameTokens) {
    text = text.replace(new RegExp(token, "ig"), " ");
  }
  text = text
    .replace(INDICATION_NAV, " ")
    .replace(/\b\d{6,14}\b/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^a-z0-9]+/i, "")
    .trim();
  if (text.length < 8 || isNavOrMenuScrap(text)) return { label: "", full: "" };
  const clauses = [...text.matchAll(/\bfor\s+([^.]{6,140})/gi)];
  const picked = clauses.length ? clauses[clauses.length - 1][1].trim() : "";
  let label = picked || text.split(/(?<=\.)\s+/)[0] || text;
  label = label.replace(/\s+/g, " ").trim();
  if (label.length > 160) label = `${label.slice(0, 157)}…`;
  label = label.charAt(0).toUpperCase() + label.slice(1);
  return { label, full: text };
}

/** Prefer a real disease/use label over website chrome for company rows. */
export function companyIndicationForTable(opts: {
  indication?: { en?: string; it?: string } | string | null;
  indications?: string[] | null;
  valueProposition?: { en?: string; it?: string } | null;
  therapeuticArea?: string | null;
  vertical?: string | null;
  companyName?: string;
  /** CT.gov lead study — preferred over Gemini grab-bag indication lists. */
  clinicalPrimary?: PlatformCompanyClinicalTrial | null;
  leadCandidate?: string | null;
  lang: "en" | "it";
}): { label: string; full: string } {
  const { lang, companyName = "" } = opts;

  // Lead clinical program first (Rubedo RLS-1496 → Actinic Keratosis, not oncology).
  const leadBits = [
    opts.clinicalPrimary?.indication,
    ...(opts.clinicalPrimary?.conditions || []),
    opts.leadCandidate,
  ]
    .map((x) => String(x || "").trim())
    .filter(Boolean);
  if (leadBits.length) {
    const leadJoined = [...new Set(leadBits)].join(" · ");
    const leadRead = readableIndication(leadJoined, companyName);
    if (leadRead.label) return leadRead;
    return { label: leadJoined, full: leadJoined };
  }

  const fromField = indicationLabelForTable(opts.indication, lang);
  const readable = readableIndication(fromField, companyName);
  if (readable.label) return readable;

  const listed = (opts.indications || []).map((x) => String(x || "").trim()).filter(Boolean);
  // Skip grab-bag area ids (oncology, psoriasis, …) when we have no real disease phrase.
  const diseaseListed = listed.filter(
    (x) => !/^(oncology|platform|unknown|other)$/i.test(x) && !/^[a-z_]+$/.test(x),
  );
  if (diseaseListed.length) {
    const joined = diseaseListed.join(" · ");
    const r = readableIndication(joined, companyName);
    if (r.label) return r;
    const pretty = joined.charAt(0).toUpperCase() + joined.slice(1);
    return { label: pretty, full: pretty };
  }

  const area = String(opts.therapeuticArea || opts.vertical || "").trim();
  if (area && area !== "platform" && area !== "oncology") {
    const pretty = area.replace(/_/g, " ");
    return {
      label: pretty.charAt(0).toUpperCase() + pretty.slice(1),
      full: pretty,
    };
  }

  const vp =
    lang === "it"
      ? opts.valueProposition?.it || opts.valueProposition?.en || ""
      : opts.valueProposition?.en || opts.valueProposition?.it || "";
  if (vp && !isNavOrMenuScrap(vp)) {
    const sentence = vp.split(/(?<=\.)\s+/)[0]?.trim() || vp.trim();
    return {
      label: sentence.length > 140 ? `${sentence.slice(0, 137)}…` : sentence,
      full: vp.trim(),
    };
  }
  return { label: "", full: "" };
}

/** ADC / conjugate product language — CoM dual protein+payload is noise for these. */
const ADC_COM_PHRASE_RE =
  /\b(?:adc\b|antibody[\s\-–—‐−]?drug\s+conjugat|immunoconjugat|drug\s+conjugat)/i;

export function modalitiesOfText(blob: string): PlatformModalityId[] {
  const text = normalizeBlob(blob || "");
  if (!text.trim()) return [];
  const hits: PlatformModalityId[] = [];
  for (const id of PLATFORM_MODALITY_ORDER) {
    if (MODALITY_KEYWORDS[id].some((phrase) => text.includes(normalizeBlob(phrase)))) {
      hits.push(id);
    }
  }
  // Antibody–drug conjugates are protein biologics on the CoM axis; payload /
  // warhead keywords must not also pull the small-molecule slice.
  if (ADC_COM_PHRASE_RE.test(blob || "") && hits.includes("protein")) {
    return hits.filter((id) => id !== "small_mol");
  }
  return hits;
}

/**
 * Cellular product titles (NK / CAR-T / TIL). CoM axis has no cell-therapy bucket —
 * do not tag these as protein just because a claim lists an antibody option.
 */
const CELL_PRODUCT_TITLE_RE =
  /\b(?:nk\s*cells?|car[\s-]?t\b|tils?\b|cell\s*therap|engineered\s+(?:t|nk)\s*cells?|enhanced\s+nk)\b/i;

export function modalitiesOfPatent(patent: PlatformPatent): PlatformModalityId[] {
  const stored = (patent.modalities || []).filter((id): id is PlatformModalityId =>
    (PLATFORM_MODALITY_ORDER as readonly string[]).includes(id),
  );
  if (stored.length) return stored;
  const titleHead = [patent.title, patent.short?.en || ""].join("\n");
  const fromText = modalitiesOfText(
    [
      patent.title,
      patent.short?.en || "",
      patent.technology?.en || "",
      patent.indication?.en || "",
      patent.valueProposition?.en || "",
      patent.note?.en || "",
    ].join("\n"),
  );
  // Title is the product; claim dumps often enumerate antibody/inhibitor options.
  if (CELL_PRODUCT_TITLE_RE.test(titleHead)) {
    return fromText.filter((id) => id !== "protein");
  }
  if (fromText.length) return fromText;
  const defaults = new Set<PlatformModalityId>();
  for (const family of patent.families || []) {
    const mod = FAMILY_DEFAULT_MODALITY[family];
    if (mod) defaults.add(mod);
  }
  return [...defaults];
}

export function modalitiesOfPaper(paper: {
  title: string;
  note?: { en: string; it: string };
  venue?: string;
}): PlatformModalityId[] {
  return modalitiesOfText([paper.title, paper.note?.en || "", paper.venue || ""].join("\n"));
}

/**
 * Delivery-platform families from title/tech text.
 * Orthogonal to modality (protein/oligo/small mol / PROTAC). High-precision
 * phrases only — bare therapeutics stay empty rather than inflate Conjugation/Payload.
 */
const FAMILY_INFER_PHRASES: Record<PlatformFamilyId, string[]> = {
  conjugate: [
    "antibody-drug conjugate",
    "antibody–drug conjugate",
    "antibody drug conjugate",
    "peptide-drug conjugate",
    "peptide drug conjugate",
    "small molecule-drug conjugate",
    "ligand-drug conjugate",
    "nanobody-drug conjugate",
    "affibody-drug conjugate",
    "immunoconjugate",
    "bioconjugate",
    "bioconjugation",
    "site-specific conjugate",
    "galnac-conjugat",
    "n-acetylgalactosamine",
    "asgpr targeting",
    "protac conjugate",
    "degrader conjugate",
    "antibody conjugate",
    "drug conjugate",
    "adc platform",
    " bispecific adc",
    " dual-targeting adc",
  ],
  linker: [
    "cleavable linker",
    "non-cleavable linker",
    "enzyme-cleavable",
    "valine-citrulline",
    "val-cit",
    "valine-alanine",
    "val-ala",
    "self-immolative",
    "pabc spacer",
    "hydrazone linker",
    "disulfide linker",
    "maleimide linker",
    "click chemistry linker",
    "spaac",
    "dbco linker",
    "acid-labile linker",
    "ph-sensitive linker",
    "glucuronide linker",
  ],
  payload: [
    "cytotoxic payload",
    "dxd payload",
    "sn-38",
    "exatecan",
    "camptothecin",
    "auristatin",
    "mmae",
    "mmaf",
    "maytansinoid",
    "pyrrolobenzodiazepine",
    "pbd dimer",
    "duocarmycin",
    "calicheamicin",
    "tubulysin",
    "amanitin",
    "sirna payload",
    "aso payload",
    "tpd payload",
    "warhead",
  ],
  carrier: [
    "lipid nanoparticle",
    "solid lipid nanoparticle",
    "polymeric nanoparticle",
    "polymeric micelle",
    "block copolymer",
    "ionizable lipid",
    "cationic lipid",
    "liposome formulation",
    "lipoplex",
    "endosomal escape",
    "endosomolytic",
    "sort lnp",
    "pamam dendrimer",
    "dendrimer",
    "plga nanoparticle",
    "liposome",
    " lnps",
    " lnp ",
    "lnp,",
  ],
  barrier: [
    "blood-brain barrier",
    "blood brain barrier",
    "bbb shuttle",
    "across the bbb",
    "cross the bbb",
    "crossing the bbb",
    "brain-penetrant",
    "brain penetrating",
    "brain-penetrating",
    "trans-bbb",
    "receptor-mediated transcytosis",
    "transferrin receptor",
    "anti-tfr",
    "tfr-binding",
    "lrp1-targeted",
    "exosome-mediated delivery",
    "extracellular vesicle",
    "intrathecal",
    "cns delivery",
    "central nervous system delivery",
  ],
  half_life: [
    "fc fusion",
    "fc-fusion",
    "pegylat",
    "albumin fusion",
    "albumin-binding",
    "fcrn",
    "half-life extension",
    "half life extension",
    "extended half-life",
    "prolonged circulation",
    "pasylation",
    "xten",
  ],
};

export function deliveryFamiliesFromText(blob: string): PlatformFamilyId[] {
  const text = ` ${normalizeBlob(blob || "")} `;
  if (!text.trim()) return [];
  const hits: PlatformFamilyId[] = [];
  for (const id of PLATFORM_FAMILY_ORDER) {
    const phrases = FAMILY_INFER_PHRASES[id];
    if (phrases.some((phrase) => text.includes(normalizeBlob(phrase)))) {
      hits.push(id);
    }
  }
  return hits;
}

/** Prefer stored desk families; otherwise infer from title/tech blob. */
export function technologiesOfActivity(
  storedFamilies: string[] | undefined,
  blob: string,
): PlatformFamilyId[] {
  const stored = (storedFamilies || []).filter((id): id is PlatformFamilyId =>
    (PLATFORM_FAMILY_ORDER as readonly string[]).includes(id),
  );
  if (stored.length) return stored;
  return deliveryFamiliesFromText(blob);
}

export const PLATFORM_FAMILY_COLOR: Record<PlatformFamilyId, string> = {
  conjugate: "#0f6e8c",
  linker: "#c98a0b",
  payload: "#eb6834",
  carrier: "#2a78d6",
  barrier: "#155e75",
  half_life: "#7c5cbf",
};

export type PlatformPatent = {
  number: string;
  /** Publication or grant year stored on the desk. */
  year: number;
  /**
   * Earliest priority / filing year when known (OPS priority claim).
   * Used for the ~20-year IP-life estimate on the product card.
   */
  filingYear?: number;
  /** ISO date (YYYY-MM-DD) when OPS/biblio exposes a full filing date. */
  filingDate?: string;
  /** ISO publication date (YYYY-MM-DD) when OPS/biblio exposes a full pub date. */
  publishedDate?: string;
  /** Estimated last year of standard 20y patent term from filing/priority. */
  ipLifeTo?: number;
  /** Applicants / assignees (universities and companies), de-duplicated. */
  owners?: string[];
  /** Named inventors from OPS / Google Patents (display + deep-dive chips). */
  inventors?: string[];
  /** Curated university spin-off / venture ids matched on applicants. */
  spinoffIds?: string[];
  title: string;
  /** Short name used on the category sunburst, like an indication on Top 6. */
  short: { en: string; it: string };
  href: string;
  families: PlatformFamilyId[];
  /** Composition-of-matter modality tags. Inferred from text when omitted. */
  modalities?: PlatformModalityId[];
  technology: { en: string; it: string };
  /** Application named in the filing. Not a disease when the patent does not name one. */
  indication: { en: string; it: string };
  /** Advancement stated in the abstract or the problem the filing says it solves. */
  valueProposition: { en: string; it: string };
  /**
   * Independent claim text when OPS fulltext is available; otherwise a short
   * subject-matter line taken from the abstract (labelled in the copy).
   */
  claims?: { en: string; it: string };
  note?: { en: string; it: string };
};

export type PlatformPaper = {
  year: number;
  title: string;
  venue: string;
  href: string;
  /** Sentence taken from the paper. Not a substitute for the patent card. */
  note?: { en: string; it: string };
  /** Full abstract when available (OpenAlex / PubMed / curated). */
  abstract?: string;
  /** First author display name. */
  firstAuthor?: string;
  /** Corresponding author (usually last author). */
  correspondingAuthor?: string;
  /** All authors, comma-separated (optional). */
  authors?: string;
  /** ISO publication date when known (YYYY-MM-DD). */
  publishedDate?: string;
  /** Citation count when known. */
  citations?: number | null;
  /** Journal impact factor when known. */
  impactFactor?: number | null;
  /** PubMed PublicationType list (e.g. Journal Article, Review). */
  publicationTypes?: string[];
  /** True when PubMed (or OpenAlex) marks the work as a Review. */
  isReview?: boolean;
};

/** True when ingest / PubMed meta tagged the work as a Review article. */
export function paperIsReview(
  paper: {
    isReview?: boolean;
    publicationTypes?: string[] | null;
  } | null | undefined,
): boolean {
  if (!paper) return false;
  if (paper.isReview === true) return true;
  const types = paper.publicationTypes || [];
  return types.some((t) => /\breview\b/i.test(String(t || "")));
}

/**
 * Papers on this desk are mostly from the last two years (median about 2 citations).
 * 20 or more is the highly cited tail and gets a star on the summary table.
 */
export const HIGHLY_CITED_PAPER_MIN = 20;

export function paperIsHighlyCited(citations: number | null | undefined): boolean {
  return typeof citations === "number" && Number.isFinite(citations) && citations >= HIGHLY_CITED_PAPER_MIN;
}

export type PlatformInventor = {
  id: string;
  name: string;
  role: { en: string; it: string };
  profileHref?: string;
  patentNumbers: string[];
  papers: PlatformPaper[];
};

export type PlatformUniversity = {
  id: string;
  name: string;
  country: "it" | "uk";
  place: string;
  href: string;
  inventors: PlatformInventor[];
};

export type PlatformInventorRow = PlatformInventor & {
  university: PlatformUniversity;
  patents: PlatformPatent[];
};

export const PLATFORM_PATENTS: PlatformPatent[] = [
  {
    number: "US12448488",
    year: 2025,
    title: "Conjugate of bio-related substance and block polymer",
    short: { en: "Block-polymer conjugate", it: "Coniugato a copolimero" },
    href: "https://patents.google.com/patent/US12448488",
    families: ["half_life"],
    technology: {
      en: "A conjugate of a block polymer and a bio-related substance, made to prolong half-life and stability in blood.",
      it: "Coniugato tra un copolimero a blocchi e una sostanza biologica, per prolungare emivita e stabilità nel sangue.",
    },
    indication: {
      en: "No named disease. The substance is a cytokine, a hormone, an enzyme, an antibody, or a nucleic acid.",
      it: "Nessuna malattia nominata. La sostanza è una citochina, un ormone, un enzima, un anticorpo o un acido nucleico.",
    },
    valueProposition: {
      en: "The anionic block polymer, polyethylene glycol plus an anionic polyamino acid, keeps that substance in the blood longer and more stable. PEG increases its size and the anionic chain adds negative charge, so kidney filtration and macrophages clear less of it.",
      it: "Il copolimero a blocchi anionico, polietilenglicole più un poliaminoacido anionico, tiene quella sostanza più a lungo nel sangue e la rende più stabile. Il PEG ne aumenta la dimensione e la catena anionica aggiunge carica negativa, così filtrazione renale e macrofagi ne eliminano di meno.",
    },
    note: {
      en: "Granted 21 Oct 2025. Filed 15 Apr 2019. Co-assignee NOF Corporation. University inventor: Gianfranco Pasut.",
      it: "Concesso il 21 ott 2025. Depositato il 15 apr 2019. Cotitolare NOF Corporation. Inventore dell’università: Gianfranco Pasut.",
    },
  },
  {
    number: "WO2021245547",
    year: 2021,
    title: "Liposomal system with KillerTRAIL",
    short: { en: "KillerTRAIL liposomes", it: "Liposomi KillerTRAIL" },
    href: "https://patents.google.com/patent/WO2021245547A1",
    families: ["carrier"],
    technology: {
      en: "PEGylated liposomes carrying a TNF-family cytokine, preferably KillerTRAIL, bound to PEG through a thiol on the protein.",
      it: "Liposomi PEGilati con una citochina della famiglia TNF, di preferenza KillerTRAIL, legata al PEG tramite un tiolo della proteina.",
    },
    indication: {
      en: "Anticancer and anti-inflammatory use. The university record of this filing reports in vitro activity in breast cancer cells, used as the experimental model.",
      it: "Uso antitumorale e antinfiammatorio. La scheda universitaria di questo filing riporta attività in vitro su cellule di tumore della mammella, usate come modello.",
    },
    valueProposition: {
      en: "KillerTRAIL is held on the liposome as a monomer, tied to PEG by a thiol, so the vesicle carries the pro-apoptotic ligand on its surface instead of leaving the free protein.",
      it: "KillerTRAIL sta sul liposoma come monomero, legato al PEG da un tiolo, così la vescicola porta il ligando pro-apoptotico sulla superficie invece di lasciare la proteina libera.",
    },
    note: {
      en: "Italian filing IT202000013042 (1 Jun 2020). Applicants: Chieti–Pescara, Magna Graecia di Catanzaro, Padova.",
      it: "Domanda italiana IT202000013042 (1 giu 2020). Titolari: Chieti–Pescara, Magna Graecia di Catanzaro, Padova.",
    },
  },
  {
    number: "WO2019197651",
    year: 2019,
    title: "LGALS3BP antibody-drug conjugate and its use for the treatment of cancer",
    short: { en: "LGALS3BP ADC", it: "ADC anti-LGALS3BP" },
    href: "https://patents.google.com/patent/WO2019197651A1",
    families: ["conjugate"],
    technology: {
      en: "Anti-LGALS3BP antibody engineered for site-specific conjugation of the maytansinoid DM4 through a disulfide linker.",
      it: "Anticorpo anti-LGALS3BP ingegnerizzato per la coniugazione sito-specifica del maitansinoide DM4 tramite un linker disolfuro.",
    },
    indication: {
      en: "Cancer that expresses LGALS3BP.",
      it: "Tumore che esprime LGALS3BP.",
    },
    valueProposition: {
      en: "A non-internalizing antibody that binds LGALS3BP and is conjugated to a cytotoxic drug. Once it binds, the conjugate kills the tumor cells that express LGALS3BP.",
      it: "Un anticorpo che non viene internalizzato, lega LGALS3BP ed è coniugato a un farmaco citotossico. Una volta legato, il coniugato uccide le cellule tumorali che esprimono LGALS3BP.",
    },
    note: {
      en: "Published 2019, outside the 5-year card window. Stays in the portfolio and does not open a product card.",
      it: "Pubblicato nel 2019, fuori dalla finestra di 5 anni delle schede. Resta nel portafoglio e non apre una scheda prodotto.",
    },
  },
  {
    number: "WO2024052684",
    year: 2024,
    title: "Antibody drug conjugate comprising an NMT inhibitor and its use",
    short: { en: "NMT-inhibitor ADC", it: "ADC con inibitore di NMT" },
    href: "https://patents.google.com/patent/WO2024052684A1",
    families: ["conjugate"],
    technology: {
      en: "An antibody–drug conjugate in which an inhibitor of N-myristoyl transferase is conjugated to an antibody through a linker.",
      it: "Un coniugato anticorpo–farmaco in cui un inibitore della N-miristoil transferasi è coniugato a un anticorpo tramite un linker.",
    },
    indication: {
      en: "Hyperproliferative disorders such as cancer. That use is stated in the field of the invention.",
      it: "Disturbi iperproliferativi, tra cui il tumore. Questo uso è nel campo dell’invenzione.",
    },
    valueProposition: {
      en: "The filing’s abstract is the conjugate itself: an NMT inhibitor attached to an antibody by a linker, and the uses of that conjugate.",
      it: "L’abstract del filing è il coniugato stesso: un inibitore di NMT attaccato a un anticorpo da un linker, e gli usi di quel coniugato.",
    },
    note: {
      en: "Published 14 Mar 2024. Filed 8 Sep 2023. Co-applicants: Imperial College Innovations and Myricx Pharma. University inventors on this card: Edward W. Tate and Andrew Bell. Robin Carr, Roberto Solari and Roger Bonnert are named with company addresses and are not listed here.",
      it: "Pubblicato il 14 mar 2024. Depositato l’8 set 2023. Cotitolari: Imperial College Innovations e Myricx Pharma. Inventori dell’università in scheda: Edward W. Tate e Andrew Bell. Robin Carr, Roberto Solari e Roger Bonnert sono indicati con indirizzi aziendali e non sono in elenco.",
    },
  },
  {
    number: "US11559581",
    year: 2023,
    title: "Antibody conjugates and methods of making the antibody conjugates",
    short: { en: "Glycan antibody conjugate", it: "Coniugato sul glicano" },
    href: "https://patents.google.com/patent/US11559581",
    families: ["conjugate"],
    technology: {
      en: "A method that trims an antibody oligosaccharide with EndoS, glycosylates it with a mutant EndoS, installs an azide oxazoline handle on that glycan, and attaches a payload through the handle.",
      it: "Un metodo che accorcia l’oligosaccaride dell’anticorpo con EndoS, lo riglicosila con un EndoS mutato, installa una maniglia azide-ossazolina sul glicano e attacca un payload tramite quella maniglia.",
    },
    indication: {
      en: "No named disease. Claim 3 lists payloads that include a small molecule, a nucleic acid, a peptide, or a chemotherapeutic.",
      it: "Nessuna malattia nominata. La rivendicazione 3 elenca payload che includono una piccola molecola, un acido nucleico, un peptide o un chemioterapico.",
    },
    valueProposition: {
      en: "The payload is attached to the antibody glycan after EndoS trimming, through a bioorthogonal azide handle.",
      it: "Il payload si attacca al glicano dell’anticorpo dopo il taglio con EndoS, tramite una maniglia azide bioortogonale.",
    },
    note: {
      en: "Granted 24 Jan 2023. Filed 8 Jan 2016. Assignee: Oxford University Innovation. University inventor on this card: Benjamin G. Davis. Other named inventors have Oxford addresses on the grant; their current posts were not re-checked, so they are not listed.",
      it: "Concesso il 24 gen 2023. Depositato l’8 gen 2016. Titolare: Oxford University Innovation. Inventore dell’università in scheda: Benjamin G. Davis. Gli altri inventori hanno indirizzo Oxford sul brevetto; il ruolo attuale non è stato ricontrollato, quindi non sono in elenco.",
    },
  },
  {
    number: "WO2018178060",
    year: 2018,
    title: "HDAC inhibitors-based antibody drug conjugates and use in therapy",
    short: { en: "HDAC-inhibitor ADC", it: "ADC con inibitore HDAC" },
    href: "https://patents.google.com/patent/WO2018178060A1",
    families: ["conjugate"],
    technology: {
      en: "An antibody–drug conjugate that carries a histone deacetylase inhibitor. The antibodies are directed to ErbB1, ErbB2 and ErbB3.",
      it: "Un coniugato anticorpo–farmaco che porta un inibitore delle istone deacetilasi. Gli anticorpi sono diretti a ErbB1, ErbB2 ed ErbB3.",
    },
    indication: {
      en: "Cancer or a tumor, and other diseases in which modulating a histone deacetylase isoform is described as a therapeutic intervention.",
      it: "Tumore, e altre malattie in cui la modulazione di un’isoforma di istone deacetilasi è descritta come intervento terapeutico.",
    },
    valueProposition: {
      en: "The abstract’s conjugate puts the histone deacetylase inhibitor on an antibody against ErbB1, ErbB2 or ErbB3.",
      it: "Il coniugato dell’abstract mette l’inibitore di istone deacetilasi su un anticorpo contro ErbB1, ErbB2 o ErbB3.",
    },
    note: {
      en: "Published 4 Oct 2018, outside the 5-year card window. Applicant: Alfasigma S.p.A., not the university. University inventors on this card: Maurizio Taddei and Elena Petricci, both University of Siena. Alfasigma inventors are not listed.",
      it: "Pubblicato il 4 ott 2018, fuori dalla finestra di 5 anni. Titolare: Alfasigma S.p.A., non l’università. Inventori dell’università in scheda: Maurizio Taddei ed Elena Petricci, entrambi Università di Siena. Gli inventori Alfasigma non sono in elenco.",
    },
  },
  {
    number: "WO2026162816",
    year: 2026,
    title: "Targeted phagocytic degradation",
    short: { en: "Phagocytic conjugate", it: "Coniugato fagocitico" },
    href: "https://patents.google.com/patent/WO2026162816A1",
    families: ["conjugate"],
    technology: {
      en: "A conjugate of a phagocytosis promoter (such as tuftsin or a mimetic) linked to an antigen-binding moiety.",
      it: "Coniugato di un promotore di fagocitosi (come tuftsin o un mimetico) legato a una porzione che lega l’antigene.",
    },
    indication: {
      en: "Degradation of a target antigen by a phagocyte. No single disease is named in the abstract.",
      it: "Degradazione di un antigene bersaglio da parte di un fagocita. Nell’abstract non è nominata una malattia specifica.",
    },
    valueProposition: {
      en: "The conjugate is meant to increase phagocyte clearance of the bound antigen, not to deliver a cytotoxic warhead.",
      it: "Il coniugato serve ad aumentare la clearance fagocitaria dell’antigene legato, non a consegnare un warhead citotossico.",
    },
    note: {
      en: "Published 2026. Applicant: Cambridge Enterprise. University inventors: Gonçalo Bernardes, Valerio Sabatino.",
      it: "Pubblicato nel 2026. Titolare: Cambridge Enterprise. Inventori universitari: Gonçalo Bernardes, Valerio Sabatino.",
    },
  },
  {
    number: "WO2026104860",
    year: 2026,
    title: "Activatable binding molecule",
    short: { en: "Activatable binder", it: "Binder attivabile" },
    href: "https://patents.google.com/patent/WO2026104860A2",
    families: ["conjugate"],
    technology: {
      en: "An activatable antibody or immunoconjugate with a masking moiety, a cleavable moiety, an extension moiety and a linking moiety.",
      it: "Anticorpo o immunoconiugato attivabile con una porzione mascherante, una cleavable, un’estensione e un linker.",
    },
    indication: {
      en: "Tumour microenvironment activation so the binder engages antigen on tumour cells after release of the mask.",
      it: "Attivazione nel microambiente tumorale: il binder lega l’antigene sulle cellule tumorali dopo il rilascio della maschera.",
    },
    valueProposition: {
      en: "The mask keeps the binder off healthy cells that express the antigen; cleavage in the tumour turns binding on.",
      it: "La maschera tiene il binder lontano dalle cellule sane che esprimono l’antigene; la scissione nel tumore riaccende il legame.",
    },
    note: {
      en: "Published 2026. Applicant: Cambridge Enterprise. University inventors include David Spring and Marc/Maike de la Roche.",
      it: "Pubblicato nel 2026. Titolare: Cambridge Enterprise. Inventori universitari: David Spring e Marc/Maike de la Roche.",
    },
  },
  {
    number: "WO2023212632",
    year: 2023,
    title: "Anti-nucleophosmin 1 antibody and antibody conjugate combination therapies",
    short: { en: "NPM1 ADC", it: "ADC anti-NPM1" },
    href: "https://patents.google.com/patent/WO2023212632A2",
    families: ["conjugate"],
    technology: {
      en: "Antibodies that bind nucleophosmin 1 on the cell surface, and antibody–drug conjugates of those antibodies.",
      it: "Anticorpi che legano la nucleofosmina 1 sulla superficie cellulare, e coniugati anticorpo–farmaco di quegli anticorpi.",
    },
    indication: {
      en: "Cancers that express NPM1 on the cell surface.",
      it: "Tumori che esprimono NPM1 sulla superficie cellulare.",
    },
    valueProposition: {
      en: "Surface NPM1 is the handle for an antibody or ADC plus chemotherapy combinations described in the filing.",
      it: "L’NPM1 di superficie è il manico per un anticorpo o un ADC più le combinazioni chemioterapiche descritte nel filing.",
    },
    note: {
      en: "Published 2023. Co-applicant Cambridge Enterprise with Children’s Medical Center. University inventor on this card: Konstantinos Tzelepis.",
      it: "Pubblicato nel 2023. Cotitolare Cambridge Enterprise con Children’s Medical Center. Inventore universitario in scheda: Konstantinos Tzelepis.",
    },
  },
  {
    number: "CA3211038",
    year: 2022,
    title: "Cell-penetrating peptide conjugates and methods of their use",
    short: { en: "CPP–oligo conjugate", it: "Coniugato CPP–oligo" },
    href: "https://patents.google.com/patent/CA3211038A1",
    families: ["conjugate"],
    technology: {
      en: "Conjugates of an oligonucleotide to a cell-penetrating peptide with cationic and hydrophobic domains (7–40 residues, no artificial amino acids).",
      it: "Coniugati di un oligonucleotideo a un peptide cell-penetrating con domini cationici e idrofobi (7–40 residui, senza amminoacidi artificiali).",
    },
    indication: {
      en: "Oligonucleotides complementary to a target sequence in the human dystrophin gene.",
      it: "Oligonucleotidi complementari a una sequenza bersaglio nel gene umano della distrofina.",
    },
    valueProposition: {
      en: "The peptide is meant to carry a splice-modulating oligonucleotide into cells without artificial amino acids in the peptide.",
      it: "Il peptide deve portare in cellula un oligonucleotideo che modula lo splicing, senza amminoacidi artificiali nel peptide.",
    },
    note: {
      en: "Published 2022. Applicant: Oxford University Innovation. University inventors include Matthew Wood and Graham McClorey.",
      it: "Pubblicato nel 2022. Titolare: Oxford University Innovation. Inventori universitari: Matthew Wood e Graham McClorey.",
    },
  },
  {
    number: "WO2022238696",
    year: 2022,
    title: "Radiation-activatable compounds and uses thereof",
    short: { en: "Radiation-cleavable linker", it: "Linker attivato da radiazione" },
    href: "https://patents.google.com/patent/WO2022238696A1",
    families: ["linker"],
    technology: {
      en: "Masking agents / protecting groups that release a parent compound under ionising radiation, including use as linkers in antibody–drug conjugates.",
      it: "Agenti mascheranti / gruppi protettivi che rilasciano il composto genitore sotto radiazione ionizzante, anche come linker in ADC.",
    },
    indication: {
      en: "Therapy contexts where a prodrug or ADC linker should release only where radiation is applied.",
      it: "Contesti terapeutici in cui un profarmaco o un linker di ADC deve rilasciarsi solo dove si applica la radiazione.",
    },
    valueProposition: {
      en: "Release is triggered by ionising radiation instead of enzyme or pH alone.",
      it: "Il rilascio è innescato dalla radiazione ionizzante, non solo da enzima o pH.",
    },
    note: {
      en: "Published 2022. Applicant: University of Edinburgh. University inventor on this card: Mark Bradley.",
      it: "Pubblicato nel 2022. Titolare: University of Edinburgh. Inventore universitario in scheda: Mark Bradley.",
    },
  },
  {
    number: "WO2026052942",
    year: 2026,
    title: "Three component lipid nanoparticles",
    short: { en: "PEG-free three-lipid LNP", it: "LNP a tre lipidi senza PEG" },
    href: "https://patents.google.com/patent/WO2026052942A1",
    families: ["carrier"],
    technology: {
      en: "An LNP of helper lipid, sterol, and a cationic and/or ionisable lipid, without a PEGylated lipid.",
      it: "Una LNP di lipide helper, sterolo e lipide cationico e/o ionizzabile, senza lipide PEGilato.",
    },
    indication: {
      en: "Pharmaceutical compositions and vaccines that use that LNP. No single disease is named in the abstract.",
      it: "Composizioni farmaceutiche e vaccini che usano quella LNP. Nell’abstract non è nominata una malattia specifica.",
    },
    valueProposition: {
      en: "The formulation drops PEGylated lipid and keeps three lipid components, with a method to score hydrogen-bond potential of the LNP.",
      it: "La formulazione toglie il lipide PEGilato e tiene tre componenti lipidici, con un metodo per misurare il potenziale di legame a idrogeno della LNP.",
    },
    note: {
      en: "Published 2026. Applicant: Imperial College Innovations. University inventors include Robin Shattock and Paul McKay.",
      it: "Pubblicato nel 2026. Titolare: Imperial College Innovations. Inventori universitari: Robin Shattock e Paul McKay.",
    },
  },
  {
    number: "WO2025088346",
    year: 2025,
    title: "Lipid nanoparticles",
    short: { en: "Glycopolymer LNP", it: "LNP a glicopolimero" },
    href: "https://patents.google.com/patent/WO2025088346A1",
    families: ["carrier"],
    technology: {
      en: "A lipid nanoparticle functionalised with a glycopolymer of at least four carbohydrate units.",
      it: "Nanoparticella lipidica funzionalizzata con un glicopolimero di almeno quattro unità di carboidrato.",
    },
    indication: {
      en: "Inducing an immune response in a subject.",
      it: "Indurre una risposta immunitaria in un soggetto.",
    },
    valueProposition: {
      en: "The glycopolymer coat is the stated handle for immune use of the LNP.",
      it: "Il rivestimento a glicopolimero è il manico dichiarato per l’uso immunitario della LNP.",
    },
    note: {
      en: "Published 2025. Co-applicants Warwick and Imperial College Innovations. Imperial inventor on this card: Robin Shattock.",
      it: "Pubblicato nel 2025. Cotitolari Warwick e Imperial College Innovations. Inventore Imperial in scheda: Robin Shattock.",
    },
  },
  {
    number: "WO2024028785",
    year: 2024,
    title: "Multicomponent lipid nanoparticles with high cellular fusogenicity for the delivery of nucleic acids",
    short: { en: "Fusogenic multicomponent LNP", it: "LNP fusogeniche multicomponente" },
    href: "https://patents.google.com/patent/WO2024028785A1",
    families: ["carrier"],
    technology: {
      en: "Multicomponent LNPs that combine cationic and ionizable lipids in a set ratio for nucleic-acid delivery, including DNA vaccination.",
      it: "LNP multicomponente che combinano lipidi cationici e ionizzabili in un rapporto definito per consegnare acidi nucleici, inclusa la vaccinazione a DNA.",
    },
    indication: {
      en: "Nucleic-acid delivery and DNA vaccination; subcutaneous/intramuscular or systemic use is described.",
      it: "Consegna di acidi nucleici e vaccinazione a DNA; è descritto l’uso sottocutaneo/intramuscolare o sistemico.",
    },
    valueProposition: {
      en: "The cationic/ionizable ratio is claimed to raise cellular fusogenicity with fewer side effects than prior LNPs.",
      it: "Il rapporto cationico/ionizzabile è rivendicato per alzare la fusogenicità cellulare con meno effetti collaterali delle LNP precedenti.",
    },
    note: {
      en: "Published 2024. Applicants include Sapienza. University inventors on this card: Giulio Caracciolo, Daniela Pozzi, Serena Renzi, Luca Digiacomo.",
      it: "Pubblicato nel 2024. Tra i titolari c’è Sapienza. Inventori universitari in scheda: Giulio Caracciolo, Daniela Pozzi, Serena Renzi, Luca Digiacomo.",
    },
  },
  {
    number: "CA3241721",
    year: 2023,
    title: "Hybrid polymeric nanoparticles for the release of oligonucleotide drugs",
    short: { en: "Hybrid polymer–liposome NP", it: "NP ibrida polimero–liposoma" },
    href: "https://patents.google.com/patent/CA3241721A1",
    families: ["carrier"],
    technology: {
      en: "Hybrid nanoparticles whose polymer shell (≥80% by weight) encapsulate cationic liposomes or lipoplexes of a cationic lipid plus a helper lipid.",
      it: "Nanoparticelle ibride la cui shell polimerica (≥80% in peso) incapsula liposomi cationici o lipoplex di un lipide cationico più un helper.",
    },
    indication: {
      en: "Release of oligonucleotide drugs in regenerative, curative or preventive therapies.",
      it: "Rilascio di farmaci oligonucleotidici in terapie rigenerative, curative o preventive.",
    },
    valueProposition: {
      en: "The polymer-majority hybrid wraps the cationic lipid core used for oligonucleotide cargo.",
      it: "L’ibrido a maggioranza polimerica avvolge il nucleo lipidico cationico usato per il carico oligonucleotidico.",
    },
    note: {
      en: "Published 2023. Co-applicants Politecnico di Torino and Università di Torino. University inventors include Valeria Chiono, Silvia Arpicco and Barbara Stella.",
      it: "Pubblicato nel 2023. Cotitolari Politecnico di Torino e Università di Torino. Inventori universitari: Valeria Chiono, Silvia Arpicco e Barbara Stella.",
    },
  },
  {
    number: "CA3238273",
    year: 2023,
    title: "Polymersomes for clearance of amyloid beta and/or tau proteins",
    short: { en: "LRP1 polymersome shuttle", it: "Polimersoma shuttle LRP1" },
    href: "https://patents.google.com/patent/CA3238273A1",
    families: ["barrier"],
    technology: {
      en: "A nanoparticle or microparticle with a surface ligand that binds LRP-1 on endothelial cells, including brain endothelium, to move LRP-1 across the cell.",
      it: "Nanoparticella o microparticella con un ligando di superficie che lega LRP-1 sulle cellule endoteliali, incluso l’endotelio cerebrale, per far passare LRP-1 attraverso la cellula.",
    },
    indication: {
      en: "Reducing amyloid-β and/or tau levels in an organ such as the brain.",
      it: "Ridurre i livelli di amiloide-β e/o tau in un organo come il cervello.",
    },
    valueProposition: {
      en: "LRP-1 engagement on endothelium is the stated route to clear amyloid-β / tau; an encapsulated drug may be included.",
      it: "Il legame a LRP-1 sull’endotelio è la via dichiarata per clearance di amiloide-β / tau; può esserci anche un farmaco incapsulato.",
    },
    note: {
      en: "Published 2023. Applicant includes UCL Business. University inventor on this card: Giuseppe Battaglia. Co-applicant West China Hospital is not listed as a UK/IT university inventor.",
      it: "Pubblicato nel 2023. Tra i titolari c’è UCL Business. Inventore universitario in scheda: Giuseppe Battaglia. West China Hospital non è elencato come inventore di università UK/IT.",
    },
  },
  {
    number: "WO2025176818",
    year: 2025,
    title: "Defined molecular weight PEGylation agents",
    short: { en: "Defined-MW PEGylation", it: "PEGilazione a MW definito" },
    href: "https://patents.google.com/patent/WO2025176818A1",
    families: ["half_life"],
    technology: {
      en: "PEG reagents in which at least 90% of the chains share the same number of ethylene glycol units (n ≥ 65) and carry a coupling group for a substrate.",
      it: "Reagenti PEG in cui almeno il 90% delle catene ha lo stesso numero di unità di etilenglicole (n ≥ 65) e un gruppo di accoppiamento per un substrato.",
    },
    indication: {
      en: "Attaching a defined-length PEG chain to a substrate to modify its pharmacokinetics. No disease is named.",
      it: "Attaccare una catena PEG di lunghezza definita a un substrato per modificarne la farmacocinetica. Nessuna malattia nominata.",
    },
    valueProposition: {
      en: "Nearly monodisperse PEG length, instead of a broad PEG mixture, for half-life style conjugates.",
      it: "Lunghezza PEG quasi monodispersa, invece di una miscela ampia, per coniugati in stile emivita.",
    },
    note: {
      en: "Published 2025. Applicant: Queen Mary University of London. University inventors: Maria Burggraef, Andrew Livingston.",
      it: "Pubblicato nel 2025. Titolare: Queen Mary University of London. Inventori universitari: Maria Burggraef, Andrew Livingston.",
    },
  },
];

const PATENT_BY_NUMBER = new Map(PLATFORM_PATENTS.map((patent) => [patent.number, patent]));

export type UkItDeskCorpusStats = {
  patents: number;
  /** Portion of patents whose text maps to Top 5 LOE + Alzheimer. */
  patentsInSix?: number;
  papers: number;
  papersInSix?: number;
  /** CT.gov studies with a roster institute as lead sponsor. */
  clinicalStudies?: number;
  clinicalStudiesInSix?: number;
  companies: number;
  companiesInSix?: number;
  /** @deprecated Prefer clinicalStudies — clinical-stage companies. */
  clinicalCompanies: number;
};

/** Runtime overlay from `/api/platforms/desk` (biweekly ingest). */
let OVERLAY_PATENTS: PlatformPatent[] = [];
let OVERLAY_UNIVERSITIES: PlatformUniversity[] = [];
let OVERLAY_SCREEN_PAPERS: PlatformScreenPaper[] = [];
let OVERLAY_PROFILES: Record<string, PlatformProfile> = {};
let OVERLAY_SPINOFFS: PlatformSpinoff[] = [];
let OVERLAY_COMPANIES: PlatformCompany[] = [];
/** Server-side UK/IT corpus counts (patents/papers/companies/clinical). */
let OVERLAY_UK_IT_CORPUS: { uk: UkItDeskCorpusStats; it: UkItDeskCorpusStats } | null = null;

/**
 * Derived indexes — rebuilt when the overlay changes.
 * Without these, indication pie called allUniversities()/inventorsForPatent()
 * once per patent (structuredClone × ~900) and froze the UI on the curated ~28.
 */
let CACHED_UNIVERSITIES: PlatformUniversity[] | null = null;
let INVENTORS_BY_PATENT: Map<string, PlatformInventorRow[]> | null = null;
let UNIVERSITY_BY_NAME: Map<string, PlatformUniversity> | null = null;

function invalidateDeskIndexes(): void {
  CACHED_UNIVERSITIES = null;
  INVENTORS_BY_PATENT = null;
  UNIVERSITY_BY_NAME = null;
}

export type PlatformsDeskOverlay = {
  patents?: PlatformPatent[];
  universities?: PlatformUniversity[];
  profiles?: Record<string, PlatformProfile>;
  spinoffs?: PlatformSpinoff[];
  companies?: PlatformCompany[];
  /** Desk-wide UK/IT counts from API (filled even on partial include fetches). */
  ukItCorpus?: { uk: UkItDeskCorpusStats; it: UkItDeskCorpusStats } | null;
  papers?: Array<
    PlatformPaper & {
      family?: PlatformFamilyId;
      authors?: Array<string | { name?: string }>;
      university?: string;
      place?: string;
      country?: "it" | "uk" | string;
      abstract?: string;
      firstAuthor?: string;
      correspondingAuthor?: string;
      publishedDate?: string;
      citations?: number | null;
      impactFactor?: number | null;
      publicationTypes?: string[];
      isReview?: boolean;
    }
  >;
};

function normalizeOverlayAuthors(
  authors: Array<string | { name?: string }> | string | undefined,
): string {
  if (typeof authors === "string") return authors;
  if (!Array.isArray(authors)) return "";
  return authors
    .map((row) => (typeof row === "string" ? row : row?.name || ""))
    .filter(Boolean)
    .join(", ");
}

function isStubPaperNote(value: string | undefined | null): boolean {
  const s = String(value || "").trim().toLowerCase();
  return !s || s.startsWith("auto-ingested") || s.startsWith("inserito automaticamente");
}

/** Last overlay payload — restored after Vite HMR so the desk does not shrink to curated-only. */
let LAST_DESK_OVERLAY: PlatformsDeskOverlay | null = null;

function mapOverlayPapers(
  papers: NonNullable<PlatformsDeskOverlay["papers"]>,
): PlatformScreenPaper[] {
  return papers.map((paper) => {
    const authorNames = normalizeOverlayAuthors(paper.authors) || "Screened author";
    const ends = paperAuthorEnds(authorNames);
    return {
      year: paper.year,
      title: paper.title,
      venue: paper.venue,
      href: paper.href,
      family: (paper.family as PlatformFamilyId) || "conjugate",
      university: paper.university || "Screened institute",
      country: paper.country === "it" ? "it" : "uk",
      place: paper.place || "",
      authors: authorNames,
      note: paper.note || { en: "", it: "" },
      abstract: paper.abstract || (isStubPaperNote(paper.note?.en) ? "" : paper.note?.en || ""),
      firstAuthor: paper.firstAuthor || ends.firstAuthor,
      correspondingAuthor: paper.correspondingAuthor || ends.correspondingAuthor,
      publishedDate: paper.publishedDate || (paper.year ? `${paper.year}-01-01` : undefined),
      citations: paper.citations ?? null,
      impactFactor: paper.impactFactor ?? null,
      publicationTypes: paper.publicationTypes,
      isReview: paper.isReview === true || paperIsReview(paper),
    };
  });
}

/**
 * Merge patch into the runtime overlay. Partial updates (e.g. Start-ups passing
 * only ``companies``) must NOT wipe patents/papers/universities already loaded
 * by the Patents desk — that was collapsing All(~900) back to curated (~28).
 */
export function applyPlatformsDeskOverlay(overlay: PlatformsDeskOverlay | null | undefined): void {
  if (!overlay) {
    if (LAST_DESK_OVERLAY) applyPlatformsDeskOverlay(LAST_DESK_OVERLAY);
    return;
  }

  const prev = LAST_DESK_OVERLAY;
  const merged: PlatformsDeskOverlay = {
    patents: "patents" in overlay ? overlay.patents : prev?.patents,
    universities: "universities" in overlay ? overlay.universities : prev?.universities,
    papers: "papers" in overlay ? overlay.papers : prev?.papers,
    profiles: "profiles" in overlay ? overlay.profiles : prev?.profiles,
    spinoffs: "spinoffs" in overlay ? overlay.spinoffs : prev?.spinoffs,
    companies: "companies" in overlay ? overlay.companies : prev?.companies,
    ukItCorpus: "ukItCorpus" in overlay ? overlay.ukItCorpus : prev?.ukItCorpus,
  };
  LAST_DESK_OVERLAY = merged;
  invalidateDeskIndexes();

  if ("ukItCorpus" in overlay && overlay.ukItCorpus) {
    OVERLAY_UK_IT_CORPUS = {
      uk: { ...overlay.ukItCorpus.uk },
      it: { ...overlay.ukItCorpus.it },
    };
  } else if (!OVERLAY_UK_IT_CORPUS && merged.ukItCorpus) {
    OVERLAY_UK_IT_CORPUS = {
      uk: { ...merged.ukItCorpus.uk },
      it: { ...merged.ukItCorpus.it },
    };
  }

  if ("patents" in overlay) {
    OVERLAY_PATENTS = [...(merged.patents || [])];
    for (const patent of OVERLAY_PATENTS) {
      PATENT_BY_NUMBER.set(patent.number, patent);
    }
  } else if (!OVERLAY_PATENTS.length && merged.patents?.length) {
    OVERLAY_PATENTS = [...merged.patents];
    for (const patent of OVERLAY_PATENTS) {
      PATENT_BY_NUMBER.set(patent.number, patent);
    }
  }

  if ("universities" in overlay) {
    OVERLAY_UNIVERSITIES = [...(merged.universities || [])];
  } else if (!OVERLAY_UNIVERSITIES.length && merged.universities?.length) {
    OVERLAY_UNIVERSITIES = [...merged.universities];
  }

  if ("profiles" in overlay) {
    OVERLAY_PROFILES = { ...(merged.profiles || {}) };
  } else if (!Object.keys(OVERLAY_PROFILES).length && merged.profiles) {
    OVERLAY_PROFILES = { ...merged.profiles };
  }

  if ("spinoffs" in overlay) {
    OVERLAY_SPINOFFS = [...(merged.spinoffs || [])];
  } else if (!OVERLAY_SPINOFFS.length && merged.spinoffs?.length) {
    OVERLAY_SPINOFFS = [...merged.spinoffs];
  }

  if ("companies" in overlay) {
    OVERLAY_COMPANIES = [...(merged.companies || [])];
  } else if (!OVERLAY_COMPANIES.length && merged.companies?.length) {
    OVERLAY_COMPANIES = [...merged.companies];
  }

  if ("papers" in overlay) {
    OVERLAY_SCREEN_PAPERS = mapOverlayPapers(merged.papers || []);
  } else if (!OVERLAY_SCREEN_PAPERS.length && merged.papers?.length) {
    OVERLAY_SCREEN_PAPERS = mapOverlayPapers(merged.papers);
  }
}

/** Re-apply cached overlay after HMR / accidental clear. No-op when nothing was loaded. */
export function ensurePlatformsDeskOverlay(): boolean {
  if (!LAST_DESK_OVERLAY) return false;
  if (OVERLAY_PATENTS.length > 0 || OVERLAY_UNIVERSITIES.length > 0) return true;
  applyPlatformsDeskOverlay(LAST_DESK_OVERLAY);
  return true;
}

export function clearPlatformsDeskOverlay(): void {
  for (const patent of OVERLAY_PATENTS) {
    if (!PLATFORM_PATENTS.some((row) => row.number === patent.number)) {
      PATENT_BY_NUMBER.delete(patent.number);
    }
  }
  OVERLAY_PATENTS = [];
  OVERLAY_UNIVERSITIES = [];
  OVERLAY_SCREEN_PAPERS = [];
  OVERLAY_PROFILES = {};
  OVERLAY_SPINOFFS = [];
  OVERLAY_COMPANIES = [];
  OVERLAY_UK_IT_CORPUS = null;
  LAST_DESK_OVERLAY = null;
  invalidateDeskIndexes();
  for (const patent of PLATFORM_PATENTS) {
    PATENT_BY_NUMBER.set(patent.number, patent);
  }
}

if (import.meta.hot) {
  const hotData = import.meta.hot.data as { deskOverlay?: PlatformsDeskOverlay | null };
  if (hotData.deskOverlay) {
    applyPlatformsDeskOverlay(hotData.deskOverlay);
  }
  import.meta.hot.dispose(() => {
    hotData.deskOverlay = LAST_DESK_OVERLAY;
  });
}

function allUniversities(): PlatformUniversity[] {
  if (CACHED_UNIVERSITIES) return CACHED_UNIVERSITIES;
  if (!OVERLAY_UNIVERSITIES.length) {
    CACHED_UNIVERSITIES = PLATFORM_UNIVERSITIES;
    return CACHED_UNIVERSITIES;
  }
  const byId = new Map(PLATFORM_UNIVERSITIES.map((row) => [row.id, structuredClone(row)]));
  for (const overlay of OVERLAY_UNIVERSITIES) {
    const existing = byId.get(overlay.id);
    if (!existing) {
      byId.set(overlay.id, structuredClone(overlay));
      continue;
    }
    const inventors = [...existing.inventors];
    for (const inv of overlay.inventors || []) {
      const idx = inventors.findIndex((row) => row.id === inv.id || row.name === inv.name);
      if (idx < 0) {
        inventors.push(inv);
        continue;
      }
      const cur = inventors[idx]!;
      inventors[idx] = {
        ...cur,
        patentNumbers: [...new Set([...cur.patentNumbers, ...inv.patentNumbers])],
        papers: [
          ...cur.papers,
          ...inv.papers.filter((paper) => !cur.papers.some((row) => row.href === paper.href)),
        ],
      };
    }
    byId.set(overlay.id, { ...existing, inventors });
  }
  CACHED_UNIVERSITIES = [...byId.values()];
  return CACHED_UNIVERSITIES;
}

function universityByName(name: string): PlatformUniversity | undefined {
  if (!UNIVERSITY_BY_NAME) {
    UNIVERSITY_BY_NAME = new Map();
    for (const row of allUniversities()) {
      UNIVERSITY_BY_NAME.set(row.name, row);
    }
  }
  return UNIVERSITY_BY_NAME.get(name);
}

/** Patent number → inventors (built once per overlay). */
function inventorsByPatentIndex(now = new Date()): Map<string, PlatformInventorRow[]> {
  if (INVENTORS_BY_PATENT) return INVENTORS_BY_PATENT;
  const map = new Map<string, PlatformInventorRow[]>();
  for (const university of allUniversities()) {
    for (const inventor of university.inventors) {
      const patents = inventor.patentNumbers
        .map((id) => patentByNumber(id))
        .filter((patent): patent is PlatformPatent => Boolean(patent));
      if (!patents.length && !(inventor.papers || []).length) continue;
      const row: PlatformInventorRow = {
        ...inventor,
        papers: (inventor.papers || []).filter((paper) => paperInWindow(paper, now)),
        university,
        patents,
      };
      for (const number of inventor.patentNumbers) {
        const list = map.get(number);
        if (list) list.push(row);
        else map.set(number, [row]);
      }
    }
  }
  INVENTORS_BY_PATENT = map;
  return map;
}

function allScreenPapers(): PlatformScreenPaper[] {
  if (!OVERLAY_SCREEN_PAPERS.length) return PLATFORM_SCREEN_PAPERS;
  const hrefs = new Set(PLATFORM_SCREEN_PAPERS.map((paper) => paper.href));
  return [
    ...PLATFORM_SCREEN_PAPERS,
    ...OVERLAY_SCREEN_PAPERS.filter((paper) => !hrefs.has(paper.href)),
  ];
}

const STEALTH_LIPOSOME_2024: PlatformPaper = {
  year: 2024,
  title: "Improved anti-breast cancer activity by doxorubicin-loaded super stealth liposomes",
  venue: "Biomaterials Science",
  href: "https://doi.org/10.1039/d4bm00478g",
  note: {
    en: "Doxorubicin loaded in super-stealth liposomes. This paper is not the KillerTRAIL filing.",
    it: "Doxorubicina in liposomi super-stealth. Questo paper non è il brevetto su KillerTRAIL.",
  },
  firstAuthor: "Serena Renzi",
  correspondingAuthor: "Giulio Caracciolo",
  authors: "Serena Renzi, Giulio Caracciolo",
  publishedDate: "2024-01-01",
  impactFactor: 5.8,
};

const PENDANT_PEG_2024: PlatformPaper = {
  year: 2024,
  title: "Optimization of a pendant-shaped PEGylated linker for antibody-drug conjugates",
  venue: "Journal of Controlled Release",
  href: "https://www.research.unipd.it/retrieve/b154bf46-7054-44ac-9c34-f0ccbf9e4832/1-s2.0-S0168365924005996-main.pdf",
  note: {
    en: "Pendant PEG linker on trastuzumab, with Val-Ala-Gly or Phe-Gly cathepsin triggers, DM1, and DAR 4 or 8. Compared with Kadcyla.",
    it: "Linker PEG a pendente su trastuzumab, con trigger catepsinici Val-Ala-Gly o Phe-Gly, DM1 e DAR 4 o 8. Confrontato con Kadcyla.",
  },
  firstAuthor: "Tommaso Tedeschini",
  correspondingAuthor: "Gianfranco Pasut",
  authors: "Tommaso Tedeschini, Gianfranco Pasut",
  publishedDate: "2024-01-01",
  impactFactor: 10.5,
};

const Y_PEG_2026: PlatformPaper = {
  year: 2026,
  title:
    "High-payload trastuzumab–drug conjugates achieved through hydrophilic Y-shaped pendant PEG linkers for a potent and selective antitumor response",
  venue: "International Journal of Biological Macromolecules",
  href: "https://doi.org/10.1016/j.ijbiomac.2026.150375",
  note: {
    en: "Y-shaped pendant PEG12 linkers on trastuzumab, DAR 8, Val-Cit-PABC-MMAE, against HER2.",
    it: "Linker PEG12 a pendente a Y su trastuzumab, DAR 8, Val-Cit-PABC-MMAE, contro HER2.",
  },
  abstract:
    "A high drug-to-antibody ratio (DAR) is a desirable attribute for enhancing the clinical performance of antibody-drug conjugates (ADCs). However, most approved ADCs are constrained to a DAR of 4 due to the high hydrophobicity of the cytotoxic drugs used. To overcome this limitation, alternative strategies rely on incorporating hydrophilic linkers to offset drug-borne hydrophobicity. Here, a novel linker comprising a Y-shaped PEG pendant is introduced to enable the generation of trastuzumab-based ADCs with a DAR of 8 while fully preserving the structural integrity of the clinically approved VC-pABC-MMAE payload. Systematic evaluation of PEG lengths reveals that the Y-shaped pendant architecture, when combined with PEG12 oligomers, is sufficient to effectively counterbalance the payload's hydrophobicity, yielding an ADC with excellent tumor accumulation and in vivo efficacy. This innovative hydrophilic configuration presented here expands the applicability of the VC-pABC-MMAE payload to high-DAR ADCs without altering its core structure, supporting a straightforward path toward clinical translation.",
  firstAuthor: "Benedetta Campara",
  correspondingAuthor: "Gianfranco Pasut",
  authors:
    "Benedetta Campara, Tommaso Tedeschini, Antonella Grigoletto, Daniela Gabbia, Ilaria Zanotto, Marika Salvalaio, Nouran Said Fathalla Zahran, Yuki Matsuno, Minori Takino, Kota Tange, Yosuke Matsuoka, Sara De Martin, Gianfranco Pasut",
  publishedDate: "2026-01-18",
  citations: 3,
  impactFactor: 8.5,
};

const DM4_ASSAY_2025: PlatformPaper = {
  year: 2025,
  title:
    "Evaluation of antibody–drug conjugate performances using a novel HPLC–DAD method for tumor-specific detection of DM4 and S-methyl-DM4",
  venue: "ACS Omega",
  href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12572975/",
  note: {
    en: "HPLC–DAD assay for DM4 and S-methyl-DM4 released from the anti-LGALS3BP antibody–drug conjugate.",
    it: "Metodo HPLC–DAD per DM4 e S-metil-DM4 rilasciati dal coniugato anticorpo–farmaco anti-LGALS3BP.",
  },
  publishedDate: "2025-01-01",
  impactFactor: 4.3,
};

const OX26_LIPOSOME_2024: PlatformPaper = {
  year: 2024,
  title:
    "OX26-cojugated gangliosilated liposomes to improve the post-ischemic therapeutic effect of CDP-choline",
  venue: "Drug Delivery and Translational Research",
  href: "https://doi.org/10.1007/s13346-024-01556-3",
  note: {
    en: "OX26-conjugated ganglioside liposomes aimed at the post-ischemic effect of CDP-choline. The abstract presents them as a liposome nanomedicine for brain ischemic stroke.",
    it: "Liposomi gangliosidici coniugati a OX26 per l’effetto post-ischemico della CDP-colina. L’abstract li presenta come nanomedicina liposomiale per l’ictus ischemico.",
  },
  abstract:
    "OX26-conjugated ganglioside liposomes aimed at the post-ischemic effect of CDP-choline. The abstract presents them as a liposome nanomedicine for brain ischemic stroke.",
  firstAuthor: "Nicola d’Avanzo",
  correspondingAuthor: "Massimo Fresta",
  authors: "Nicola d’Avanzo, Massimo Fresta",
  publishedDate: "2024-01-01",
  impactFactor: 5.7,
};

export type PlatformScreenPaper = {
  year: number;
  title: string;
  venue: string;
  href: string;
  family: PlatformFamilyId;
  country: "it" | "uk";
  university: string;
  place: string;
  /** "First author, …, corresponding/last author" */
  authors: string;
  note: { en: string; it: string };
  abstract?: string;
  firstAuthor?: string;
  correspondingAuthor?: string;
  publishedDate?: string;
  citations?: number | null;
  impactFactor?: number | null;
  publicationTypes?: string[];
  isReview?: boolean;
};

/** Normalise paper.authors whether the API sent a string or [{name}] rows. */
export function authorsListText(
  authors: string | Array<string | { name?: string }> | undefined | null,
): string {
  if (typeof authors === "string") return authors.trim();
  return normalizeOverlayAuthors(authors || undefined);
}

/** Split "First, …, Last" into first + corresponding (last) author names. */
export function paperAuthorEnds(
  authors: string | Array<string | { name?: string }> | undefined | null,
): {
  firstAuthor: string;
  correspondingAuthor: string;
} {
  const parts = authorsListText(authors)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return { firstAuthor: "", correspondingAuthor: "" };
  if (parts.length === 1) return { firstAuthor: parts[0], correspondingAuthor: parts[0] };
  return { firstAuthor: parts[0], correspondingAuthor: parts[parts.length - 1] };
}

/** Papers whose first and last author are at the university. No patent number, so no product card. */
function withAuthorEnds<T extends { authors: string; firstAuthor?: string; correspondingAuthor?: string }>(
  paper: T,
): T {
  if (paper.firstAuthor && paper.correspondingAuthor) return paper;
  const ends = paperAuthorEnds(paper.authors);
  return {
    ...paper,
    firstAuthor: paper.firstAuthor || ends.firstAuthor,
    correspondingAuthor: paper.correspondingAuthor || ends.correspondingAuthor,
  };
}

export const PLATFORM_SCREEN_PAPERS: PlatformScreenPaper[] = [
  withAuthorEnds({
    year: 2025,
    title: "MMP-cleavable linker platform for tumour-responsive homo- and heterobivalent antibody–drug conjugates",
    venue: "Chemical Science",
    href: "https://doi.org/10.1039/d5sc06664f",
    family: "linker",
    country: "uk",
    university: "University of Cambridge",
    place: "Cambridge",
    authors: "Andrew J. Counsell, David R. Spring",
    note: {
      en: "Linker platform for homo- and heterobivalent BisFab conjugates. An MMP-cleavable peptide splits the conjugate into two smaller cytotoxic species in the tumour microenvironment.",
      it: "Piattaforma di linker per coniugati BisFab omo- ed eterobivalenti. Un peptide tagliabile da MMP scinde il coniugato in due specie citotossiche più piccole nel microambiente tumorale.",
    },
    abstract:
      "Linker platform for homo- and heterobivalent BisFab conjugates. An MMP-cleavable peptide splits the conjugate into two smaller cytotoxic species in the tumour microenvironment.",
    publishedDate: "2025-01-01",
    impactFactor: 7.6,
  }),
  withAuthorEnds({
    year: 2025,
    title: "Towards a glutathione-cleavable azobenzene linker for antibody–drug conjugates",
    venue: "Chemical Communications",
    href: "https://doi.org/10.1039/d5cc05824d",
    family: "linker",
    country: "uk",
    university: "University of Cambridge",
    place: "Cambridge",
    authors: "Mia Kapun, David R. Spring",
    note: {
      en: "Azobenzene linker for antibody–drug conjugates, designed to be cleaved by glutathione.",
      it: "Linker azobenzene per coniugati anticorpo–farmaco, progettato per essere scisso dal glutatione.",
    },
    abstract:
      "Azobenzene linker for antibody–drug conjugates, designed to be cleaved by glutathione.",
    publishedDate: "2025-01-01",
    impactFactor: 4.3,
  }),
  withAuthorEnds({
    year: 2026,
    title: "Bis-prodrug cryopreserved lipid nanoparticles with enzymatically triggered release",
    venue: "Nanoscale Advances",
    href: "https://doi.org/10.1039/d5na00675a",
    family: "carrier",
    country: "uk",
    university: "University of Liverpool",
    place: "Liverpool",
    authors: "Cameron Hogarth, Tom O. McDonald",
    note: {
      en: "Cryopreservable lipid nanoparticle carrying a hydrophobically modified bis-prodrug of lamivudine. The surfactant mix combines PEGylated Brij S20 with an unPEGylated zwitterionic lipid.",
      it: "Nanoparticella lipidica crioconservabile con un bis-profarmaco idrofobo di lamivudina. Il tensioattivo unisce Brij S20 PEGilato a un lipide zwitterionico non PEGilato.",
    },
    abstract:
      "Cryopreservable lipid nanoparticle carrying a hydrophobically modified bis-prodrug of lamivudine. The surfactant mix combines PEGylated Brij S20 with an unPEGylated zwitterionic lipid.",
    publishedDate: "2026-01-01",
    impactFactor: 4.7,
  }),
  withAuthorEnds({
    year: 2024,
    title: "Structuring lipid nanoparticles, DNA, and protein corona into stealth bionanoarchitectures for in vivo gene delivery",
    venue: "Nature Communications",
    href: "https://doi.org/10.1038/s41467-024-53569-8",
    family: "carrier",
    country: "it",
    university: "Sapienza Università di Roma",
    place: "Roma",
    authors: "Serena Renzi, Giulio Caracciolo",
    note: {
      en: "PEGylated lipid nanoparticles designed to encapsulate large DNA, which the abstract says standard LNPs have not carried well.",
      it: "Nanoparticelle lipidiche PEGilate progettate per incapsulare DNA di grandi dimensioni, che l’abstract dice le LNP standard non trasportano bene.",
    },
    abstract:
      "PEGylated lipid nanoparticles designed to encapsulate large DNA, which the abstract says standard LNPs have not carried well.",
    publishedDate: "2024-01-01",
    impactFactor: 14.7,
  }),
  withAuthorEnds({
    year: 2024,
    title: "PEGylation-Dependent Cell Uptake of Lipid Nanoparticles Revealed by Spatiotemporal Correlation Spectroscopy",
    venue: "ACS Pharmacology & Translational Science",
    href: "https://doi.org/10.1021/acsptsci.4c00419",
    family: "carrier",
    country: "it",
    university: "Sapienza Università di Roma",
    place: "Roma",
    authors: "Luca Digiacomo, Giulio Caracciolo",
    note: {
      en: "Comparison of plain and PEGylated lipid nanoparticles to measure how PEGylation changes cellular uptake.",
      it: "Confronto tra nanoparticelle lipidiche nude e PEGilate per misurare come la PEGilazione cambia l’uptake cellulare.",
    },
    abstract:
      "Comparison of plain and PEGylated lipid nanoparticles to measure how PEGylation changes cellular uptake.",
    publishedDate: "2024-01-01",
    impactFactor: 5.2,
  }),
  withAuthorEnds({
    year: OX26_LIPOSOME_2024.year,
    title: OX26_LIPOSOME_2024.title,
    venue: OX26_LIPOSOME_2024.venue,
    href: OX26_LIPOSOME_2024.href,
    note: OX26_LIPOSOME_2024.note!,
    family: "barrier" as PlatformFamilyId,
    country: "it" as const,
    university: "Università Magna Graecia di Catanzaro",
    place: "Catanzaro",
    authors: "Nicola d’Avanzo, Massimo Fresta",
    abstract: textOfLang(OX26_LIPOSOME_2024.note, "en"),
    publishedDate: "2024-01-01",
    impactFactor: 5.7,
  }),
  withAuthorEnds({
    year: 2026,
    title: "8P Expression landscape of antibody-drug conjugates in gliomas",
    venue: "ESMO Rare Cancers",
    href: "https://doi.org/10.1016/j.esmorc.2026.100149",
    family: "conjugate",
    country: "uk",
    university: "University of Birmingham",
    place: "Birmingham",
    authors: "M.K. Hashki, M.A. Al-Asadi, M.B. Ghanameh, R. Abu Othamn, H. Khudhur, S.K. Alhushki",
    firstAuthor: "M.K. Hashki",
    correspondingAuthor: "S.K. Alhushki",
    note: {
      en: "ADC target expression landscape in gliomas; MUC1, FOLR1 and FN1 highlighted as malignant-specific candidates.",
      it: "Landscape di espressione dei target ADC nei gliomi; MUC1, FOLR1 e FN1 evidenziati come candidati specifici delle cellule maligne.",
    },
    abstract:
      "Antibody-drug conjugates (ADCs) are an emerging therapeutic modality that enable targeted delivery of cytotoxic chemotherapy to tumor cells, thereby improving antitumor specificity while minimizing systemic toxicity. Here, we investigate the expression and landscape of ADC targets in gliomas. A total of 60 ADC targets were retrieved; 23 were significantly upregulated in both GBM and LGG. Single-cell DEA identified malignant cluster-upregulated targets including DLL3, EGFR, CD38, FN1, SLC39A6, FOLR1 and CDH6. MUC1, FOLR1 and FN1 correlated with ADC sensitivity markers and with worse survival in LGG and GBM, supporting their therapeutic potential.",
    publishedDate: "2026-03-01",
    citations: 0,
    impactFactor: null,
  }),
];

function textOfLang(value: { en: string; it: string } | undefined, lang: "en" | "it"): string {
  return (value?.[lang] || value?.en || "").trim();
}
export const PLATFORM_UNIVERSITIES: PlatformUniversity[] = [
  {
    id: "padova",
    name: "Università degli Studi di Padova",
    country: "it",
    place: "Padova",
    href: "https://www.dsfarm.unipd.it/",
    inventors: [
      {
        id: "pasut",
        name: "Gianfranco Pasut",
        role: {
          en: "Department of Pharmaceutical and Pharmacological Sciences",
          it: "Dipartimento di Scienze del Farmaco",
        },
        profileHref: "https://www.dsfarm.unipd.it/il-laboratorio-di-pasut/liposomi",
        patentNumbers: ["US12448488", "WO2021245547"],
        papers: [Y_PEG_2026, STEALTH_LIPOSOME_2024, PENDANT_PEG_2024],
      },
    ],
  },
  {
    id: "chieti",
    name: "Università G. d’Annunzio Chieti–Pescara",
    country: "it",
    place: "Chieti",
    href: "https://www.unich.it/",
    inventors: [
      {
        id: "celia",
        name: "Christian Celia",
        role: {
          en: "Associate professor, Department of Pharmacy",
          it: "Professore associato, Dipartimento di Farmacia",
        },
        profileHref: "https://cn.unich.it/ugov/person/14145",
        patentNumbers: ["WO2021245547"],
        papers: [STEALTH_LIPOSOME_2024],
      },
      {
        id: "cilurzo",
        name: "Felisa Cilurzo",
        role: {
          en: "Associate professor, Department of Pharmacy",
          it: "Professoressa associata, Dipartimento di Farmacia",
        },
        patentNumbers: ["WO2021245547"],
        papers: [],
      },
      {
        id: "sala",
        name: "Gianluca Sala",
        role: {
          en: "Associate professor of biochemistry",
          it: "Professore associato di biochimica",
        },
        patentNumbers: ["WO2019197651"],
        papers: [DM4_ASSAY_2025],
      },
      {
        id: "capone",
        name: "Emily Capone",
        role: {
          en: "University of Chieti–Pescara",
          it: "Università di Chieti–Pescara",
        },
        patentNumbers: ["WO2019197651"],
        papers: [DM4_ASSAY_2025],
      },
    ],
  },
  {
    id: "catanzaro",
    name: "Università Magna Graecia di Catanzaro",
    country: "it",
    place: "Catanzaro",
    href: "https://www.sfn.unicz.it/",
    inventors: [
      {
        id: "paolino",
        name: "Donatella Paolino",
        role: {
          en: "Full professor, Department of Experimental and Clinical Medicine",
          it: "Professoressa ordinaria, Dipartimento di Medicina sperimentale e clinica",
        },
        profileHref: "https://www.dmsc.unicz.it/personale/docente/donatellapaolino",
        patentNumbers: ["WO2021245547"],
        papers: [STEALTH_LIPOSOME_2024],
      },
      {
        id: "fresta",
        name: "Massimo Fresta",
        role: {
          en: "School of Pharmacy and Nutraceutical Sciences",
          it: "Scuola di Farmacia e Nutraceutica",
        },
        patentNumbers: ["WO2021245547"],
        papers: [STEALTH_LIPOSOME_2024, OX26_LIPOSOME_2024],
      },
      {
        id: "cosco",
        name: "Donato Cosco",
        role: {
          en: "School of Pharmacy and Nutraceutical Sciences",
          it: "Scuola di Farmacia e Nutraceutica",
        },
        patentNumbers: ["WO2021245547"],
        papers: [],
      },
    ],
  },
  {
    id: "laquila",
    name: "Università degli Studi dell’Aquila",
    country: "it",
    place: "L’Aquila",
    href: "https://www.univaq.it/",
    inventors: [
      {
        id: "giansanti",
        name: "Francesco Giansanti",
        role: {
          en: "Department of Life, Health and Environmental Sciences",
          it: "Dipartimento di Scienze della vita, della salute e dell’ambiente",
        },
        patentNumbers: ["WO2019197651"],
        papers: [],
      },
      {
        id: "ippoliti",
        name: "Rodolfo Ippoliti",
        role: {
          en: "Department of Life, Health and Environmental Sciences",
          it: "Dipartimento di Scienze della vita, della salute e dell’ambiente",
        },
        patentNumbers: ["WO2019197651"],
        papers: [],
      },
    ],
  },
  {
    id: "siena",
    name: "Università di Siena",
    country: "it",
    place: "Siena",
    href: "https://www.unisi.it/",
    inventors: [
      {
        id: "taddei",
        name: "Maurizio Taddei",
        role: {
          en: "University of Siena",
          it: "Università di Siena",
        },
        patentNumbers: ["WO2018178060"],
        papers: [],
      },
      {
        id: "petricci",
        name: "Elena Petricci",
        role: {
          en: "University of Siena",
          it: "Università di Siena",
        },
        patentNumbers: ["WO2018178060"],
        papers: [],
      },
    ],
  },
  {
    id: "imperial",
    name: "Imperial College London",
    country: "uk",
    place: "London",
    href: "https://www.imperial.ac.uk/",
    inventors: [
      {
        id: "tate",
        name: "Edward W. Tate",
        role: {
          en: "Imperial College London",
          it: "Imperial College London",
        },
        patentNumbers: ["WO2024052684"],
        papers: [],
      },
      {
        id: "bell",
        name: "Andrew Bell",
        role: {
          en: "Department of Chemistry",
          it: "Dipartimento di Chimica",
        },
        profileHref: "https://profiles.imperial.ac.uk/a.bell11",
        patentNumbers: ["WO2024052684"],
        papers: [],
      },
      {
        id: "shattock",
        name: "Robin Shattock",
        role: {
          en: "Imperial College London",
          it: "Imperial College London",
        },
        patentNumbers: ["WO2026052942", "WO2025088346"],
        papers: [],
      },
    ],
  },
  {
    id: "oxford",
    name: "University of Oxford",
    country: "uk",
    place: "Oxford",
    href: "https://www.ox.ac.uk/",
    inventors: [
      {
        id: "davis",
        name: "Benjamin G. Davis",
        role: {
          en: "University of Oxford",
          it: "University of Oxford",
        },
        patentNumbers: ["US11559581"],
        papers: [],
      },
      {
        id: "wood",
        name: "Matthew Wood",
        role: {
          en: "University of Oxford",
          it: "University of Oxford",
        },
        patentNumbers: ["CA3211038"],
        papers: [],
      },
    ],
  },
  {
    id: "liverpool",
    name: "University of Liverpool",
    country: "uk",
    place: "Liverpool",
    href: "https://www.liverpool.ac.uk/",
    inventors: [],
  },
  {
    id: "cambridge",
    name: "University of Cambridge",
    country: "uk",
    place: "Cambridge",
    href: "https://www.cam.ac.uk/",
    inventors: [
      {
        id: "bernardes",
        name: "Gonçalo Bernardes",
        role: {
          en: "University of Cambridge",
          it: "University of Cambridge",
        },
        patentNumbers: ["WO2026162816"],
        papers: [],
      },
      {
        id: "spring",
        name: "David R. Spring",
        role: {
          en: "University of Cambridge",
          it: "University of Cambridge",
        },
        patentNumbers: ["WO2026104860"],
        papers: [],
      },
      {
        id: "tzelepis",
        name: "Konstantinos Tzelepis",
        role: {
          en: "University of Cambridge",
          it: "University of Cambridge",
        },
        patentNumbers: ["WO2023212632"],
        papers: [],
      },
    ],
  },
  {
    id: "sapienza",
    name: "Sapienza Università di Roma",
    country: "it",
    place: "Roma",
    href: "https://www.uniroma1.it/",
    inventors: [
      {
        id: "caracciolo",
        name: "Giulio Caracciolo",
        role: {
          en: "Sapienza Università di Roma",
          it: "Sapienza Università di Roma",
        },
        patentNumbers: ["WO2024028785"],
        papers: [],
      },
      {
        id: "pozzi",
        name: "Daniela Pozzi",
        role: {
          en: "Sapienza Università di Roma",
          it: "Sapienza Università di Roma",
        },
        patentNumbers: ["WO2024028785"],
        papers: [],
      },
    ],
  },
  {
    id: "edinburgh",
    name: "University of Edinburgh",
    country: "uk",
    place: "Edinburgh",
    href: "https://www.ed.ac.uk/",
    inventors: [
      {
        id: "bradley",
        name: "Mark Bradley",
        role: {
          en: "University of Edinburgh",
          it: "University of Edinburgh",
        },
        patentNumbers: ["WO2022238696"],
        papers: [],
      },
    ],
  },
  {
    id: "ucl",
    name: "University College London",
    country: "uk",
    place: "London",
    href: "https://www.ucl.ac.uk/",
    inventors: [
      {
        id: "battaglia",
        name: "Giuseppe Battaglia",
        role: {
          en: "University College London",
          it: "University College London",
        },
        patentNumbers: ["CA3238273"],
        papers: [],
      },
    ],
  },
  {
    id: "qmul",
    name: "Queen Mary University of London",
    country: "uk",
    place: "London",
    href: "https://www.qmul.ac.uk/",
    inventors: [
      {
        id: "livingston",
        name: "Andrew G. Livingston",
        role: {
          en: "Queen Mary University of London",
          it: "Queen Mary University of London",
        },
        patentNumbers: ["WO2025176818"],
        papers: [],
      },
    ],
  },
  {
    id: "torino",
    name: "Università di Torino",
    country: "it",
    place: "Torino",
    href: "https://www.unito.it/",
    inventors: [
      {
        id: "arpicco",
        name: "Silvia Arpicco",
        role: {
          en: "Università di Torino",
          it: "Università di Torino",
        },
        patentNumbers: ["CA3241721"],
        papers: [],
      },
    ],
  },
];

export const PLATFORM_PROFILE_ASOF = "2026-10-26";

export type PlatformStartup = {
  name: string;
  role: { en: string; it: string };
  href?: string;
  /** True only when a source names this person as a founder. */
  founder: boolean;
  note?: { en: string; it: string };
  /** Seed id from platform_spinoffs.json when auto-linked. */
  spinoffId?: string;
};

export type PlatformSpinoff = {
  id: string;
  name: string;
  country?: "it" | "uk" | string;
  universityId?: string;
  universityName?: string;
  href?: string;
  focus?: { en: string; it: string };
};

/** Person listed on a newco card (founder / exec / advisor). */
export type PlatformCompanyPerson = {
  name: string;
  role?: string;
  founder?: boolean;
  /** Scholar / OpenAlex H-index when resolved for CSO / scientific lead. */
  hIndex?: number | null;
};

/** Dense Team cell for the Start-ups indication table. */
export type PlatformCompanyTeamCell = {
  ceoName?: string | null;
  csoName?: string | null;
  csoHIndex?: number | null;
  investors: string[];
  /** Best-effort /team|/about|/leadership page on the company site. */
  teamPageUrl?: string | null;
};

/** Funding round / raise snippet for a newco card. */
export type PlatformCompanyInvestment = {
  round?: string | null;
  amount?: string;
  date?: string;
  investors?: string[];
};

/** Newly incorporated biotech company (UK Companies House / IT startup innovative). */
export type PlatformCompany = {
  id: string;
  companyNumber?: string;
  name: string;
  country?: "it" | "uk" | string;
  incorporatedOn?: string;
  sectionOn?: string;
  sicCodes?: string[];
  status?: string;
  href?: string;
  /** Registered-office locality from Companies House (or IT registry later). */
  city?: string;
  /** Pin city for UK/IT coverage maps (aliased from locality). */
  mapCity?: string;
  postalCode?: string;
  addressLine?: string;
  province?: string;
  techHints?: string[];
  families?: PlatformFamilyId[];
  patentNumbers?: string[];
  patentTitles?: string[];
  indication?: { en: string; it: string };
  /** Official site when discovered (homepage enrich). */
  website?: string;
  /** Dedicated team / leadership / about-team page when discovered. */
  teamPageUrl?: string;
  /** Truncated homepage / about text used for vertical classification. */
  webSnippet?: string;
  /**
   * Patent-cliff vertical from website / patent enrich
   * (`oncology` … `alzheimer` | `platform`).
   */
  vertical?: string;
  /** disease_cue | platform_cue | ateco | none — which rule decided vertical. */
  verticalSource?: string;
  /** out_of_scope when ATECO/SIC is not life-science (Gate 1 sector gate). */
  sectorFlag?: string;
  /** legal_name when status inferred from denominazione (IN LIQUIDAZIONE…). */
  statusSource?: string;
  webCheckedAt?: string;
  /** Candidate site rejected (foreign HQ / spam) — shown as note, not linked as official. */
  rejectedWebsite?: string | null;
  rejectedWebsiteHq?: string | null;
  /** discovery | preclinical | clinical | phase1–3 | approved | unknown */
  developmentStage?: string;
  /** Disease vertical id when known (mirrors `vertical` when not platform). */
  therapeuticArea?: string;
  /** Short disease / indication labels. */
  indications?: string[];
  valueProposition?: { en: string; it: string };
  /** Pipeline / programs narrative (Gemini or web enrich). */
  pipeline?: { en: string; it: string };
  /** Named lead asset / candidate when known. */
  leadCandidate?: string | null;
  /**
   * Treatment modalities from Gemini search
   * (small_mol | peptide | antibody | adc | cell_therapy | gene_therapy | rna | protac | degrader).
   */
  modalities?: string[];
  /** Gene / protein / pathway target when known (Gemini). */
  molecularTarget?: string | null;
  /** Mechanism of action — short bilingual clause (Gemini). */
  mechanismOfAction?: { en: string; it: string };
  technology?: { en: string; it: string };
  ipSummary?: { en: string; it: string };
  founders?: PlatformCompanyPerson[];
  team?: PlatformCompanyPerson[];
  investments?: PlatformCompanyInvestment[];
  investors?: string[];
  /** Lead / named investors from Gemini when registry list is thin. */
  leadInvestors?: string[];
  totalRaised?: string | null;
  profileEnrichedAt?: string;
  profileGeminiAt?: string | null;
  universityId?: string | null;
  universityName?: string | null;
  opsCheckedAt?: string;
  opsHitTotal?: number;
  opsNote?: string;
  /** Companies House officers pull timestamp (UK). */
  officersCheckedAt?: string;
  /** Cascade enrich stamp: pending | partial | enriched */
  enrichStatus?: "pending" | "partial" | "enriched" | string;
  enrichStatusAt?: string;
  /** Optional override: therapeutics | diagnostics | lab_tools | other */
  activityKind?: string;
  source?: string;
  /** US-listed biotech ticker when matched to the SuperNova Nasdaq/IPO universe. */
  nasdaqTicker?: string | null;
  /** Legal name on the exchange for the matched ticker. */
  listedName?: string | null;
  /** Exchange label when listed (typically NASDAQ). */
  listedExchange?: string | null;
  /** CT.gov studies cached for this newco (phase / CD / readouts). */
  clinicalTrials?: PlatformCompanyClinicalTrial[] | null;
  /** Best / primary CT.gov study summary for table columns. */
  clinicalPrimary?: PlatformCompanyClinicalTrial | null;
  clinicalCheckedAt?: string | null;
  clinicalCount?: number | null;
};

/** Compact CT.gov study row for Platforms Start-ups. */
export type PlatformCompanyClinicalTrial = {
  nctId: string;
  briefTitle?: string;
  phase?: string;
  status?: string;
  conditions?: string[];
  indication?: string;
  interventions?: string[];
  leadSponsor?: string;
  primaryCompletion?: string | null;
  completion?: string | null;
  startDate?: string | null;
  enrollmentCount?: number | null;
  enrollmentType?: string | null;
  studyLength?: string | null;
  hasResults?: boolean | null;
  primaryOutcomes?: string[];
  readoutLines?: string[];
  dataSummary?: string;
  href?: string;
};

export type PlatformProfile = {
  email?: string;
  bio: { en: string; it: string };
  /** OpenAlex summary_stats.h_index for the institution-matched author. Null when no unique match. */
  hIndex: number | null;
  /** OpenAlex works_count. Includes every work type, not only research articles. */
  works: number | null;
  openAlexId: string;
  startups: PlatformStartup[];
};

export const PLATFORM_PROFILES: Record<string, PlatformProfile> = {
  pasut: {
    email: "gianfranco.pasut@unipd.it",
    openAlexId: "A5036102891",
    hIndex: 43,
    works: 263,
    bio: {
      en: "Full professor of Pharmaceutical Technology at Padova. PhD in Pharmaceutical Sciences in 2003. The department page describes polymer conjugation to proteins, antibody–drug conjugates and targeted liposomes, more than 80 research papers, 14 book chapters and 13 patents. It also says he has sat on scientific advisory boards of pharmaceutical companies. No company is named, so none is listed as a start-up.",
      it: "Professore ordinario di Tecnologia farmaceutica a Padova. Dottorato in Scienze farmaceutiche nel 2003. La pagina del dipartimento descrive la coniugazione di polimeri a proteine, gli ADC e i liposomi mirati, oltre 80 research paper, 14 capitoli e 13 brevetti. Dice anche che ha fatto parte di advisory board scientifici di aziende farmaceutiche. Nessuna azienda è nominata, quindi nessuna è elencata come start-up.",
    },
    startups: [],
  },
  celia: {
    email: "christian.celia@unich.it",
    openAlexId: "A5025263470",
    hIndex: 52,
    works: 182,
    bio: {
      en: "Associate professor in the Department of Pharmacy at Chieti–Pescara, and a university inventor on the KillerTRAIL liposome filing. No named start-up.",
      it: "Professore associato al Dipartimento di Farmacia di Chieti–Pescara, e inventore universitario del brevetto sui liposomi KillerTRAIL. Nessuna start-up nominata.",
    },
    startups: [],
  },
  cilurzo: {
    email: "felisa.cilurzo@unich.it",
    openAlexId: "A5091744154",
    hIndex: 20,
    works: 84,
    bio: {
      en: "Associate professor in the Department of Pharmacy at Chieti–Pescara, and a university inventor on the KillerTRAIL liposome filing. No named start-up.",
      it: "Professoressa associata al Dipartimento di Farmacia di Chieti–Pescara, e inventrice universitaria del brevetto sui liposomi KillerTRAIL. Nessuna start-up nominata.",
    },
    startups: [],
  },
  sala: {
    email: "g.sala@unich.it",
    openAlexId: "A5044515513",
    hIndex: 33,
    works: 143,
    bio: {
      en: "Associate professor of biochemistry at Chieti–Pescara. His university CV lists Discovery Director at Mediapharma from 2015 to 2019, after a senior scientist role there from 2011 to 2015. Mediapharma is a Chieti spin-off founded by Stefano Iacobelli. Sala is not the founder.",
      it: "Professore associato di biochimica a Chieti–Pescara. Il CV universitario lo indica Discovery Director di Mediapharma dal 2015 al 2019, dopo il ruolo di senior scientist dal 2011 al 2015. Mediapharma è uno spin-off di Chieti fondato da Stefano Iacobelli. Sala non ne è il fondatore.",
    },
    startups: [
      {
        name: "Mediapharma",
        founder: false,
        role: { en: "Discovery Director", it: "Discovery Director" },
        href: "https://www.mediapharma.it",
        note: {
          en: "2015–2019. Senior scientist 2011–2015. Founder: Stefano Iacobelli.",
          it: "2015–2019. Senior scientist 2011–2015. Fondatore: Stefano Iacobelli.",
        },
      },
    ],
  },
  capone: {
    openAlexId: "A5011112591",
    hIndex: 19,
    works: 68,
    bio: {
      en: "At the University of Chieti–Pescara, and an inventor on the anti-LGALS3BP antibody–drug conjugate. The sources used here do not state a rank or a named start-up.",
      it: "All’Università di Chieti–Pescara, e inventrice del coniugato anticorpo–farmaco anti-LGALS3BP. Le fonti usate qui non indicano un ruolo preciso né una start-up.",
    },
    startups: [],
  },
  paolino: {
    email: "paolino@unicz.it",
    openAlexId: "A5020233680",
    hIndex: 60,
    works: 265,
    bio: {
      en: "Full professor in the Department of Experimental and Clinical Medicine at Magna Graecia, Catanzaro, and a university inventor on the KillerTRAIL liposome filing. No named start-up.",
      it: "Professoressa ordinaria al Dipartimento di Medicina sperimentale e clinica della Magna Graecia di Catanzaro, e inventrice universitaria del brevetto sui liposomi KillerTRAIL. Nessuna start-up nominata.",
    },
    startups: [],
  },
  fresta: {
    email: "fresta@unicz.it",
    openAlexId: "A5076268781",
    hIndex: 61,
    works: 264,
    bio: {
      en: "Full professor at Magna Graecia, Catanzaro, and a university inventor on the KillerTRAIL liposome filing. No named start-up.",
      it: "Professore ordinario alla Magna Graecia di Catanzaro, e inventore universitario del brevetto sui liposomi KillerTRAIL. Nessuna start-up nominata.",
    },
    startups: [],
  },
  cosco: {
    email: "donatocosco@unicz.it",
    openAlexId: "A5084411179",
    hIndex: 47,
    works: 165,
    bio: {
      en: "Faculty at the School of Pharmacy, Magna Graecia, Catanzaro, and a university inventor on the KillerTRAIL liposome filing. The sources used here do not state a rank or a named start-up.",
      it: "Docente alla Scuola di Farmacia della Magna Graecia di Catanzaro, e inventore universitario del brevetto sui liposomi KillerTRAIL. Le fonti usate qui non indicano un ruolo preciso né una start-up.",
    },
    startups: [],
  },
  giansanti: {
    openAlexId: "A5020133765",
    hIndex: 25,
    works: 119,
    bio: {
      en: "At the University of L’Aquila, Department of Life, Health and Environmental Sciences, and an inventor on the anti-LGALS3BP antibody–drug conjugate. No named start-up.",
      it: "All’Università dell’Aquila, Dipartimento di Scienze della vita, della salute e dell’ambiente, e inventore del coniugato anticorpo–farmaco anti-LGALS3BP. Nessuna start-up nominata.",
    },
    startups: [],
  },
  ippoliti: {
    openAlexId: "A5069145785",
    hIndex: 33,
    works: 182,
    bio: {
      en: "At the University of L’Aquila, Department of Life, Health and Environmental Sciences, and an inventor on the anti-LGALS3BP antibody–drug conjugate. No named start-up.",
      it: "All’Università dell’Aquila, Dipartimento di Scienze della vita, della salute e dell’ambiente, e inventore del coniugato anticorpo–farmaco anti-LGALS3BP. Nessuna start-up nominata.",
    },
    startups: [],
  },
  taddei: {
    openAlexId: "A5076377697",
    hIndex: 47,
    works: 499,
    bio: {
      en: "OpenAlex matches the University of Siena. Named inventor on WO2018178060, published in 2018. The applicant is Alfasigma S.p.A. No named start-up.",
      it: "OpenAlex lo associa all’Università di Siena. Inventore di WO2018178060, pubblicato nel 2018. Il titolare è Alfasigma S.p.A. Nessuna start-up nominata.",
    },
    startups: [],
  },
  petricci: {
    openAlexId: "A5005793362",
    hIndex: 30,
    works: 151,
    bio: {
      en: "OpenAlex matches the University of Siena. Named inventor on WO2018178060, published in 2018. The applicant is Alfasigma S.p.A. No named start-up.",
      it: "OpenAlex la associa all’Università di Siena. Inventrice di WO2018178060, pubblicato nel 2018. Il titolare è Alfasigma S.p.A. Nessuna start-up nominata.",
    },
    startups: [],
  },
  tate: {
    email: "e.tate@imperial.ac.uk",
    openAlexId: "A5001533319",
    hIndex: 56,
    works: 347,
    bio: {
      en: "Named inventor on WO2024052684. Imperial College Innovations is a co-applicant and the filing gives his address as London SW7 2AZ. OpenAlex matches Imperial College London and the Francis Crick Institute. No named start-up.",
      it: "Inventore di WO2024052684. Imperial College Innovations è cotitolare e il filing indica l’indirizzo London SW7 2AZ. OpenAlex lo associa a Imperial College London e al Francis Crick Institute. Nessuna start-up nominata.",
    },
    startups: [],
  },
  bell: {
    email: "a.bell11@imperial.ac.uk",
    openAlexId: "",
    hIndex: null,
    works: null,
    bio: {
      en: "The Imperial College London profile lists him in the Department of Chemistry and as Chief Chemist, Head of Discovery at Exscientia from 1 April 2014. He is a named inventor on WO2024052684, address London SW7 2AZ. OpenAlex did not return a unique author for ORCID 0000-0002-0581-9387, so h-index and works are blank. The profile does not call him a founder.",
      it: "Il profilo di Imperial College London lo indica al Dipartimento di Chimica e Chief Chemist, Head of Discovery di Exscientia dal 1 aprile 2014. È inventore di WO2024052684, indirizzo London SW7 2AZ. OpenAlex non ha restituito un autore univoco per l’ORCID 0000-0002-0581-9387, quindi h-index e lavori restano vuoti. Il profilo non lo chiama fondatore.",
    },
    startups: [
      {
        name: "Exscientia",
        founder: false,
        role: { en: "Chief Chemist, Head of Discovery", it: "Chief Chemist, Head of Discovery" },
        note: {
          en: "Imperial profile: from 1 April 2014. Not listed as founder.",
          it: "Profilo Imperial: dal 1 aprile 2014. Non risulta fondatore.",
        },
      },
    ],
  },
  davis: {
    openAlexId: "A5043732814",
    hIndex: 82,
    works: 481,
    bio: {
      en: "Named inventor on US11559581, assigned to Oxford University Innovation and granted on 24 January 2023. OpenAlex matches the University of Oxford. No named start-up.",
      it: "Inventore di US11559581, titolare Oxford University Innovation, concesso il 24 gennaio 2023. OpenAlex lo associa alla University of Oxford. Nessuna start-up nominata.",
    },
    startups: [],
  },
};

export function profileForInventor(id: string): PlatformProfile | undefined {
  return OVERLAY_PROFILES[id] || PLATFORM_PROFILES[id];
}

function nameKey(value: string): string {
  return slugToken(value || "");
}

const CEO_ROLE = /\b(?:ceo|chief\s+executive(?:\s+officer)?|managing\s+director)\b/i;
const CSO_ROLE =
  /\b(?:cso|chief\s+scient(?:ific|ce)\s+officer|scientific\s+(?:officer|director|lead)|chief\s+science)\b/i;

function cleanCompanyPersonName(raw: string): string {
  return String(raw || "")
    .replace(/\b(?:read\s+bio|linked(?:in)?|press\s+contact|introduction|gallery|frequently\s+asked)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickCompanyRole(
  people: PlatformCompanyPerson[],
  roleRe: RegExp,
): PlatformCompanyPerson | null {
  for (const person of people) {
    const role = String(person.role || "");
    if (!roleRe.test(role)) continue;
    const name = cleanCompanyPersonName(person.name);
    if (name.length < 3 || name.split(" ").length < 2) continue;
    // Drop scrape junk ("scientists with", "Morphocell Co").
    if (/^(scientists|strategic|professor|inventor|prof|founder|co)$/i.test(name)) continue;
    return { ...person, name };
  }
  return null;
}

function guessTeamPageUrl(website: string | undefined, explicit?: string | null): string | null {
  const known = String(explicit || "").trim();
  if (known.startsWith("http")) return known;
  const site = String(website || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(site)) return null;
  // Soft default — many biotech sites publish leadership under /team or /about.
  return `${site}/team`;
}

function hIndexForCompanyPersonName(name: string): number | null {
  const person = deskPersonByName(name);
  if (person) {
    const h = profileForInventor(person.id)?.hIndex;
    if (typeof h === "number" && Number.isFinite(h)) return h;
  }
  const want = nameKey(name);
  if (!want) return null;
  for (const [id, profile] of Object.entries({ ...PLATFORM_PROFILES, ...OVERLAY_PROFILES })) {
    if (nameKey(id) === want && typeof profile.hIndex === "number") return profile.hIndex;
  }
  return null;
}

const CLOSED_CLINICAL_STATUS = /\b(withdrawn|terminated|suspended|withheld)\b/;
const COMPLETED_CLINICAL_STATUS = /\bcompleted\b/;
const OPEN_CLINICAL_STATUS = /\b(recruiting|active|enrolling|not yet recruiting|available|ongoing)\b/;

/** A CT.gov study the company still has in play (not completed, withdrawn, or stopped). */
export function clinicalStudyInPlay(study: { status?: string | null; phase?: string | null }): boolean {
  const status = String(study.status || "")
    .toLowerCase()
    .replace(/_/g, " ");
  if (CLOSED_CLINICAL_STATUS.test(status)) return false;
  if (COMPLETED_CLINICAL_STATUS.test(status) && !/not yet/.test(status)) return false;
  if (OPEN_CLINICAL_STATUS.test(status)) return true;
  const phase = String(study.phase || "").toLowerCase();
  return /phase\s*[0-4]|early phase/.test(phase) && !status;
}

/**
 * Desk stage from CT.gov sponsor hits.
 * Website/LLM ``phase2`` alone is not enough — without an NCT we keep
 * discovery/preclinical/unknown only (Notovir-style false Phase II).
 */
export function developmentStageForCompany(
  stated: string | null | undefined,
  studies: Array<{ status?: string | null; phase?: string | null; nctId?: string | null }>,
): string {
  const key = String(stated || "unknown")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  const withNct = studies.filter((study) => Boolean(String(study?.nctId || "").trim()));
  if (!withNct.length) {
    if (key === "discovery" || key === "preclinical") return key;
    if (key === "pre-clinical") return "preclinical";
    return "unknown";
  }
  const inPlay = withNct.some((study) => clinicalStudyInPlay(study));
  if (key === "approved" || key === "phase1" || key === "phase2" || key === "phase3" || key === "clinical") {
    return key;
  }
  // Prefer phase digits from the CT.gov rows when the site stage is vague.
  const phaseBlob = withNct.map((s) => String(s.phase || "")).join(" ");
  if (/\bphase\s*3\b|\biii\b/i.test(phaseBlob)) return "phase3";
  if (/\bphase\s*2\b|\bii\b/i.test(phaseBlob)) return "phase2";
  if (/\bphase\s*1\b|\bi\b/i.test(phaseBlob)) return "phase1";
  if (inPlay || withNct.length) return "clinical";
  return key || "unknown";
}

/** True when the company has at least one CT.gov clinical program (NCT). */
export function companyHasClinicalPrograms(row: PlatformCompany): boolean {
  const primaryNct = String(row.clinicalPrimary?.nctId || "").trim();
  if (primaryNct) return true;
  const trials = row.clinicalTrials || [];
  if (trials.some((t) => Boolean(String(t?.nctId || "").trim()))) return true;
  // Ignore clinicalCount alone — enrichment can leave a stale count without NCT.
  return false;
}

/**
 * Rose clinical chrome / Clinical filter: only when CT.gov lists the company
 * (or a linked brand) as study sponsor with an NCT — not website "clinical-stage".
 */
export function isClinicalStageCompany(row: PlatformCompany): boolean {
  return companyHasClinicalPrograms(row);
}

/** Start-ups table Phase bucket: preclinical | clinical | mkt | na. */
export type CompanyStageBucket = "preclinical" | "clinical" | "mkt" | "na";

export function companyStageBucket(row: PlatformCompany): CompanyStageBucket {
  const hasPrograms = companyHasClinicalPrograms(row);
  const key = developmentStageForCompany(
    row.developmentStage,
    row.clinicalTrials || (row.clinicalPrimary ? [row.clinicalPrimary] : []),
  )
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!hasPrograms) {
    if (key === "discovery" || key === "preclinical" || key === "pre-clinical") {
      return "preclinical";
    }
    return "na";
  }
  if (key === "approved" || key === "commercial" || key === "marketed" || key === "mkt") {
    return "mkt";
  }
  if (
    key === "phase1" ||
    key === "phase2" ||
    key === "phase3" ||
    key === "clinical" ||
    /^ph(?:ase)?[123]$/.test(key)
  ) {
    return "clinical";
  }
  if (key === "discovery" || key === "preclinical" || key === "pre-clinical") {
    // CT.gov hit overrides a stale preclinical website label.
    return "clinical";
  }
  return "clinical";
}

export function companyStageBucketLabel(
  bucket: CompanyStageBucket,
  lang: "en" | "it" = "en",
): string {
  if (bucket === "na") return "na";
  if (bucket === "mkt") return "Mkt";
  if (bucket === "clinical") return lang === "it" ? "Clinical" : "Clinical";
  return lang === "it" ? "Preclinical" : "Preclinical";
}

/** Normalize funding round labels to Seed / A / B / C / … */
export function normalizeFundingSeries(raw: string | null | undefined): string | null {
  const t = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  if (!t) return null;
  if (/\bpre[\s-]?seed\b/.test(t)) return "Pre-Seed";
  if (/\bseed\b/.test(t)) return "Seed";
  if (/\b(series|round)\s*a\b|\bseries\s*a\b|\ba\s*round\b/.test(t) || t === "a") return "A";
  if (/\b(series|round)\s*b\b|\bb\s*round\b/.test(t) || t === "b") return "B";
  if (/\b(series|round)\s*c\b|\bc\s*round\b/.test(t) || t === "c") return "C";
  if (/\b(series|round)\s*d\b|\bd\s*round\b/.test(t) || t === "d") return "D";
  if (/\bangel\b/.test(t)) return "Angel";
  if (/\bbridge\b/.test(t)) return "Bridge";
  if (/\bgrowth\b|\blate\b/.test(t)) return "Growth";
  if (/\bipo\b/.test(t)) return "IPO";
  // Keep a short cleaned token if it looks like a round name.
  const cleaned = String(raw || "").trim();
  return cleaned.length <= 18 ? cleaned : cleaned.slice(0, 18);
}

function investmentSortKey(inv: PlatformCompanyInvestment): number {
  const d = String(inv.date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) return Date.parse(`${d.slice(0, 10)}T12:00:00Z`) || 0;
  if (/^\d{4}-\d{2}$/.test(d)) return Date.parse(`${d}-01T12:00:00Z`) || 0;
  if (/^\d{4}$/.test(d)) return Date.parse(`${d}-01-01T12:00:00Z`) || 0;
  return 0;
}

/** Most recent disclosed round (Seed / A / B / …), or ``na``. */
export function companyLastFundingSeries(row: PlatformCompany): string {
  const list = [...(row.investments || [])].filter((inv) => inv && (inv.round || inv.amount || inv.date));
  if (!list.length) return "na";
  list.sort((a, b) => investmentSortKey(a) - investmentSortKey(b));
  const last = list[list.length - 1]!;
  return normalizeFundingSeries(last.round) || "na";
}

/**
 * Last round for cards: series · amount · date when disclosed, else ``na``.
 * Example: ``Seed · €1.2M · 2024-06-01``.
 */
export function companyLastFundingLabel(row: PlatformCompany): string {
  const list = [...(row.investments || [])].filter((inv) => inv && (inv.round || inv.amount || inv.date));
  if (!list.length) return "na";
  list.sort((a, b) => investmentSortKey(a) - investmentSortKey(b));
  const last = list[list.length - 1]!;
  const series = normalizeFundingSeries(last.round) || String(last.round || "").trim();
  const amount = String(last.amount || "").trim();
  const date = String(last.date || "").trim().slice(0, 10);
  const parts = [series, amount, date].filter(Boolean);
  return parts.length ? parts.join(" · ") : "na";
}

/** Total capital raised when known, else ``na``. */
export function companyTotalRaisedLabel(row: PlatformCompany): string {
  const raised = String(row.totalRaised || "").trim();
  if (raised) return raised;
  // Fall back to summing/joining disclosed round amounts when total is missing.
  const amounts = (row.investments || [])
    .map((inv) => String(inv.amount || "").trim())
    .filter(Boolean);
  if (amounts.length === 1) return amounts[0]!;
  if (amounts.length > 1) return amounts.join(" + ");
  return "na";
}

/** Build the Start-ups table Team cell from desk company fields. */
export function companyTeamCell(row: PlatformCompany): PlatformCompanyTeamCell {
  const people = [...(row.team || []), ...(row.founders || [])].filter((p) => p?.name);
  let ceo = pickCompanyRole(people, CEO_ROLE);
  let cso = pickCompanyRole(people, CSO_ROLE);
  // Companies House often only labels "Director" — promote first/second active names.
  if (!ceo || !cso) {
    const directors = people.filter((p) => /^director$/i.test(String(p.role || "")));
    if (!ceo && directors[0]?.name) ceo = { ...directors[0], name: cleanCompanyPersonName(directors[0].name) };
    if (!cso && directors[1]?.name) {
      cso = { ...directors[1], name: cleanCompanyPersonName(directors[1].name) };
    }
  }
  const investors = [
    ...(row.investors || []),
    ...(row.investments || []).flatMap((inv) => inv.investors || []),
  ]
    .map((x) => String(x || "").trim())
    .filter(Boolean)
    .filter((name, i, arr) => arr.findIndex((y) => nameKey(y) === nameKey(name)) === i)
    .slice(0, 6);

  const csoName = cso?.name || null;
  const csoH =
    typeof cso?.hIndex === "number"
      ? cso.hIndex
      : csoName
        ? hIndexForCompanyPersonName(csoName)
        : null;

  return {
    ceoName: ceo?.name || null,
    csoName,
    csoHIndex: csoH,
    investors,
    teamPageUrl: guessTeamPageUrl(row.website, row.teamPageUrl),
  };
}

/**
 * Resolve a display name to a desk inventor/author row (patents + papers).
 * Prefers a university name match when provided.
 */
export function deskPersonByName(
  name: string,
  opts?: { universityName?: string; universityId?: string },
): PlatformInventorRow | undefined {
  const want = nameKey(name);
  if (!want) return undefined;
  const people = deskPeopleForFamily("all");
  const uniWant = nameKey(opts?.universityName || "");
  const uniId = String(opts?.universityId || "").trim();
  const scored = people
    .filter((row) => nameKey(row.name) === want)
    .map((row) => {
      let score = 1;
      if (uniId && row.university.id === uniId) score += 3;
      if (uniWant && nameKey(row.university.name) === uniWant) score += 2;
      return { row, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored[0]?.row;
}

function isStubInventorName(name: string): boolean {
  return /^screened\s+inventor$/i.test(String(name || "").trim());
}

/** Inventors on a patent with OpenAlex H-index when a profile exists. */
export function patentAuthorChips(patentNumber: string): Array<{
  id: string;
  name: string;
  hIndex: number | null;
  person: PlatformInventorRow;
}> {
  ensurePlatformsDeskOverlay();
  const number = String(patentNumber || "").trim();
  const linked = inventorsForPatent(number).filter((person) => !isStubInventorName(person.name));
  if (linked.length) {
    return linked.map((person) => ({
      id: person.id,
      name: person.name,
      hIndex: profileForInventor(person.id)?.hIndex ?? null,
      person,
    }));
  }

  // Fallback: names stored on the patent before university people were attached.
  const patent = patentByNumber(number);
  const uni =
    allUniversities().find((row) =>
      row.inventors.some((inv) => inv.patentNumbers.includes(number)),
    ) || allUniversities()[0];
  const fromPatent = (patent?.inventors || []).map((name) => String(name || "").trim()).filter(Boolean);
  const names = fromPatent.filter((name) => !isStubInventorName(name));
  return names.slice(0, 8).map((name) => {
    const person =
      deskPersonByName(name, { universityName: uni?.name, universityId: uni?.id }) ||
      ({
        id: `${uni?.id || "patent"}-${slugToken(name)}`,
        name,
        role: {
          en: "Inventor on a screened patent",
          it: "Inventore su un brevetto in screening",
        },
        patentNumbers: [number],
        papers: [],
        university: uni || {
          id: "patent-institute",
          name: "Screened institute",
          country: "uk" as const,
          place: "",
          href: patent?.href || "#",
          inventors: [],
        },
        patents: patent ? [patent] : [],
      } satisfies PlatformInventorRow);
    return {
      id: person.id,
      name: person.name,
      hIndex: profileForInventor(person.id)?.hIndex ?? null,
      person,
    };
  });
}

function paperAuthorChipForName(
  name: string,
  paper: PlatformPaper,
  universityName: string | undefined,
  role: "corresponding" | "inventor" | "first",
): { id: string; name: string; hIndex: number | null; person: PlatformInventorRow; role: "corresponding" | "inventor" | "first" } | null {
  const want = String(name || "").trim();
  if (!want || isStubInventorName(want)) return null;
  const person =
    deskPersonByName(want, { universityName: universityName || undefined }) ||
    ({
      id: `paper-author-${slugToken(want)}`,
      name: want,
      role: {
        en: "Author on a screened paper",
        it: "Autore su un paper in screening",
      },
      patentNumbers: [],
      papers: [paper],
      university: {
        id: `paper-${slugToken(universityName || "institute")}`,
        name: universityName || "Screened institute",
        country: "uk" as const,
        place: "",
        href: paper.href || "#",
        inventors: [],
      },
      patents: [],
    } satisfies PlatformInventorRow);
  return {
    id: person.id,
    name: person.name,
    hIndex: profileForInventor(person.id)?.hIndex ?? null,
    person,
    role,
  };
}

/** Corresponding author chip for a paper (fallback: last author / first). */
export function paperCorrespondingChip(
  paper: PlatformPaper,
  universityName?: string,
): { id: string; name: string; hIndex: number | null; person: PlatformInventorRow } | null {
  const name =
    String(paper.correspondingAuthor || "").trim() ||
    paperAuthorEnds(paper.authors || "").correspondingAuthor ||
    String(paper.firstAuthor || "").trim();
  const chip = paperAuthorChipForName(name, paper, universityName, "corresponding");
  if (!chip) return null;
  return { id: chip.id, name: chip.name, hIndex: chip.hIndex, person: chip.person };
}

/** Corresponding first, then first author, then other listed names — for the indication table. */
export function paperAuthorChips(
  paper: PlatformPaper,
  universityName?: string,
): Array<{
  id: string;
  name: string;
  hIndex: number | null;
  person: PlatformInventorRow;
  role: "corresponding" | "inventor" | "first";
}> {
  const ends = paperAuthorEnds(paper.authors || "");
  const ordered: Array<{ name: string; role: "corresponding" | "inventor" | "first" }> = [];
  const push = (name: string, role: "corresponding" | "inventor" | "first") => {
    const want = String(name || "").trim();
    if (!want) return;
    if (ordered.some((row) => nameKey(row.name) === nameKey(want))) return;
    ordered.push({ name: want, role });
  };
  // Corresponding leads the column — that is the deep-dive entry point.
  push(
    String(paper.correspondingAuthor || "").trim() || ends.correspondingAuthor,
    "corresponding",
  );
  push(String(paper.firstAuthor || "").trim() || ends.firstAuthor, "first");
  for (const part of authorsListText(paper.authors || "")
    .split(",")
    .map((row) => row.trim())
    .filter(Boolean)
    .slice(0, 6)) {
    push(part, "inventor");
  }
  return ordered
    .map((row) => paperAuthorChipForName(row.name, paper, universityName, row.role))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
}

export function spinoffById(id: string): PlatformSpinoff | undefined {
  const want = (id || "").trim();
  if (!want) return undefined;
  return OVERLAY_SPINOFFS.find((row) => row.id === want);
}

export function spinoffsForPatent(patent: PlatformPatent): PlatformSpinoff[] {
  const ids = patent.spinoffIds || [];
  return ids.map((id) => spinoffById(id) || { id, name: id }).filter(Boolean) as PlatformSpinoff[];
}

export function deskCompanies(): PlatformCompany[] {
  return [...OVERLAY_COMPANIES].sort((a, b) =>
    String(b.incorporatedOn || "").localeCompare(String(a.incorporatedOn || "")),
  );
}

/** Desk-wide UK vs IT counts for patents, papers, companies, clinical newcos. */
export function ukItDeskCorpusStats(): { uk: UkItDeskCorpusStats; it: UkItDeskCorpusStats } {
  ensurePlatformsDeskOverlay();
  // Prefer API corpus (always present on partial include fetches).
  if (OVERLAY_UK_IT_CORPUS) {
    return {
      uk: { ...OVERLAY_UK_IT_CORPUS.uk },
      it: { ...OVERLAY_UK_IT_CORPUS.it },
    };
  }
  const empty = (): UkItDeskCorpusStats => ({
    patents: 0,
    patentsInSix: 0,
    papers: 0,
    papersInSix: 0,
    clinicalStudies: 0,
    clinicalStudiesInSix: 0,
    companies: 0,
    companiesInSix: 0,
    clinicalCompanies: 0,
  });
  const out = { uk: empty(), it: empty() };
  const patentSeen = { uk: new Set<string>(), it: new Set<string>() };
  const paperSeen = { uk: new Set<string>(), it: new Set<string>() };

  for (const uni of allUniversities()) {
    const country = uni.country === "it" ? "it" : uni.country === "uk" ? "uk" : null;
    if (!country) continue;
    for (const inv of uni.inventors || []) {
      for (const number of inv.patentNumbers || []) {
        const key = String(number || "").trim();
        if (!key || patentSeen[country].has(key)) continue;
        patentSeen[country].add(key);
        out[country].patents += 1;
      }
      for (const paper of inv.papers || []) {
        const key = String(paper.href || paper.title || "").trim();
        if (!key || paperSeen[country].has(key)) continue;
        paperSeen[country].add(key);
        out[country].papers += 1;
      }
    }
  }

  for (const company of OVERLAY_COMPANIES) {
    const country =
      String(company.country || "").toLowerCase() === "it"
        ? "it"
        : String(company.country || "").toLowerCase() === "uk"
          ? "uk"
          : null;
    if (!country) continue;
    out[country].companies += 1;
    const ctN = Number(company.clinicalCount || 0);
    if (isClinicalStageCompany(company) || ctN > 0 || Boolean(company.clinicalPrimary)) {
      out[country].clinicalCompanies += 1;
    }
  }

  return out;
}

/**
 * Same title at the same institute is one reported patent.
 * National phases (AU/US/JP of the same filing) share that title.
 * A title shorter than a real filing name is left alone so "compounds"
 * at one university does not collapse unrelated filings.
 * Returns "" when the title is too short to be a safe key.
 */
export function patentWorkKey(title: string, institute: string): string {
  const norm = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const titleKey = norm(title);
  const instituteKey = norm(institute);
  if (titleKey.length < 16 || !instituteKey) return "";
  return `${titleKey}|${instituteKey}`;
}

export function patentByNumber(number: string): PlatformPatent | undefined {
  const key = String(number || "").trim();
  if (!key) return undefined;
  return PATENT_BY_NUMBER.get(key) || PATENT_BY_NUMBER.get(key.toUpperCase());
}

/** Resolve a patent for opening-list deep dive (number first, then title). */
export function findDeskPatent(opts: {
  number?: string | null;
  title?: string | null;
}): PlatformPatent | undefined {
  ensurePlatformsDeskOverlay();
  const byNumber = patentByNumber(String(opts.number || ""));
  if (byNumber) return byNumber;
  const want = String(opts.title || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!want) return undefined;
  const pool = [...OVERLAY_PATENTS, ...PLATFORM_PATENTS];
  const exact = pool.find((patent) => {
    const title = String(patent.title || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    return title === want;
  });
  if (exact) return exact;
  return pool.find((patent) => {
    const title = String(patent.title || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    return title.startsWith(want.slice(0, Math.min(48, want.length))) || want.startsWith(title.slice(0, 48));
  });
}

function normalizePaperHref(href: string): string {
  return String(href || "")
    .trim()
    .replace(/\/+$/, "")
    .toLowerCase();
}

function screenPaperAsPlatformPaper(paper: PlatformScreenPaper): PlatformPaper {
  const ends = paperAuthorEnds(paper.authors);
  const noteEn = paper.note?.en || "";
  return {
    year: paper.year,
    title: paper.title,
    venue: paper.venue,
    href: paper.href,
    note: paper.note,
    abstract: paper.abstract || (isStubPaperNote(noteEn) ? "" : noteEn),
    firstAuthor: paper.firstAuthor || ends.firstAuthor,
    correspondingAuthor: paper.correspondingAuthor || ends.correspondingAuthor,
    authors: paper.authors,
    publishedDate: paper.publishedDate || (paper.year ? `${paper.year}-01-01` : undefined),
    citations: paper.citations ?? null,
    impactFactor: paper.impactFactor ?? null,
    publicationTypes: paper.publicationTypes,
    isReview: paper.isReview === true || paperIsReview(paper),
  };
}

function mergePaperPreferRich(base: PlatformPaper, rich: PlatformPaper): PlatformPaper {
  const baseAbs = isStubPaperNote(base.abstract) ? "" : (base.abstract || "");
  const richAbs = isStubPaperNote(rich.abstract) ? "" : (rich.abstract || "");
  return {
    ...base,
    ...rich,
    abstract: richAbs || baseAbs || "",
    firstAuthor: rich.firstAuthor || base.firstAuthor,
    correspondingAuthor: rich.correspondingAuthor || base.correspondingAuthor,
    authors: rich.authors || base.authors,
    publishedDate: rich.publishedDate || base.publishedDate,
    citations: rich.citations ?? base.citations ?? null,
    impactFactor: rich.impactFactor ?? base.impactFactor ?? null,
    venue:
      rich.venue && !String(rich.venue).startsWith("10.")
        ? rich.venue
        : base.venue && !String(base.venue).startsWith("10.")
          ? base.venue
          : rich.venue || base.venue,
    note: isStubPaperNote(rich.note?.en) ? base.note || rich.note : rich.note || base.note,
  };
}

/** Lookup a paper (curated inventor papers or screened papers) by DOI/href. */
export function paperByHref(href: string): PlatformPaper | undefined {
  const needle = normalizePaperHref(href);
  if (!needle) return undefined;
  let inventorHit: PlatformPaper | undefined;
  for (const university of allUniversities()) {
    for (const inventor of university.inventors) {
      const found = inventor.papers.find((paper) => normalizePaperHref(paper.href) === needle);
      if (found) {
        inventorHit = {
          ...found,
          abstract: isStubPaperNote(found.abstract) ? "" : found.abstract,
        };
        break;
      }
    }
    if (inventorHit) break;
  }
  for (const paper of allScreenPapers()) {
    if (normalizePaperHref(paper.href) !== needle) continue;
    const asPaper = screenPaperAsPlatformPaper(paper);
    return inventorHit ? mergePaperPreferRich(inventorHit, asPaper) : asPaper;
  }
  return inventorHit;
}

/** Build a paper card payload from a biweekly / OpenAlex hit when desk lookup misses. */
export function paperFromHitLike(hit: {
  title?: string;
  paperHref?: string;
  href?: string;
  venue?: string;
  year?: number;
  abstract?: string;
  authors?: Array<string | { name?: string; position?: string }> | string;
  firstAuthor?: string;
  correspondingAuthor?: string;
  publishedDate?: string;
  citations?: number | null;
  impactFactor?: number | null;
  universityName?: string;
  publicationTypes?: string[];
  isReview?: boolean;
}): PlatformPaper {
  const href = String(hit.paperHref || hit.href || "").trim();
  const fromDesk = href ? paperByHref(href) : undefined;
  if (fromDesk) {
    return {
      ...fromDesk,
      abstract: fromDesk.abstract || hit.abstract || fromDesk.note?.en || "",
      firstAuthor: fromDesk.firstAuthor || hit.firstAuthor || fromDesk.firstAuthor,
      correspondingAuthor:
        fromDesk.correspondingAuthor || hit.correspondingAuthor || fromDesk.correspondingAuthor,
      citations: fromDesk.citations ?? hit.citations ?? null,
      impactFactor: fromDesk.impactFactor ?? hit.impactFactor ?? null,
      publishedDate: fromDesk.publishedDate || hit.publishedDate || fromDesk.publishedDate,
      publicationTypes: fromDesk.publicationTypes || hit.publicationTypes,
      isReview: fromDesk.isReview === true || hit.isReview === true || paperIsReview(fromDesk) || paperIsReview(hit),
    };
  }
  const authorNames = Array.isArray(hit.authors)
    ? hit.authors
        .map((row) => (typeof row === "string" ? row : row?.name || ""))
        .filter(Boolean)
        .join(", ")
    : String(hit.authors || "");
  const ends = paperAuthorEnds(authorNames);
  const year = hit.year || (hit.publishedDate ? Number(String(hit.publishedDate).slice(0, 4)) : new Date().getFullYear());
  return {
    year,
    title: String(hit.title || href || "Paper"),
    venue: String(hit.venue || hit.universityName || "Screened paper"),
    href: href || "#",
    note: {
      en: hit.abstract || "",
      it: hit.abstract || "",
    },
    abstract: hit.abstract || "",
    firstAuthor: hit.firstAuthor || ends.firstAuthor,
    correspondingAuthor: hit.correspondingAuthor || ends.correspondingAuthor,
    authors: authorNames,
    publishedDate: hit.publishedDate || (year ? `${year}-01-01` : undefined),
    citations: hit.citations ?? null,
    impactFactor: hit.impactFactor ?? null,
    publicationTypes: hit.publicationTypes,
    isReview: hit.isReview === true || paperIsReview(hit),
  };
}

export function patentInWindow(patent: PlatformPatent, now = new Date()): boolean {
  return patent.year >= now.getFullYear() - 5;
}

export function paperInWindow(paper: PlatformPaper, now = new Date()): boolean {
  return paper.year >= now.getFullYear() - 2;
}

export function inventorsForPatent(number: string, _now = new Date()): PlatformInventorRow[] {
  return inventorsByPatentIndex().get(String(number || "").trim()) || [];
}

export function inventorsForFamily(
  family: PlatformFamilyId | "all",
  now = new Date(),
): PlatformInventorRow[] {
  const rows: PlatformInventorRow[] = [];
  for (const university of allUniversities()) {
    for (const inventor of university.inventors) {
      const patents = inventor.patentNumbers
        .map((number) => patentByNumber(number))
        .filter((patent): patent is PlatformPatent => Boolean(patent))
        .filter((patent) => family === "all" || patent.families.includes(family));
      if (!patents.length) continue;
      rows.push({
        ...inventor,
        papers: (inventor.papers || []).filter((paper) => paperInWindow(paper, now)),
        university,
        patents,
      });
    }
  }
  return rows;
}

function slugToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** First and last author on a screen paper (keyword hit, no patent card). */
function screenPaperAuthors(authors: string): string[] {
  const parts = authors
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length <= 1) return parts;
  return [parts[0], parts[parts.length - 1]];
}

function paperUniversityStub(paper: PlatformScreenPaper): PlatformUniversity {
  const id = `paper-${slugToken(paper.university)}`;
  return {
    id,
    name: paper.university,
    country: paper.country,
    place: paper.place,
    href: paper.href,
    inventors: [],
  };
}

/**
 * Top 6-style desk for a family: university inventors with a matching patent,
 * plus paper-only researchers at universities where the family keyword hit
 * (first/last author). Papers never mint a product card.
 */
export function deskPeopleForFamily(
  family: PlatformFamilyId | "all",
  now = new Date(),
): PlatformInventorRow[] {
  const byKey = new Map<string, PlatformInventorRow>();

  for (const row of inventorsForFamily(family, now)) {
    byKey.set(`${row.university.id}::${slugToken(row.name)}`, row);
  }

  const screenPapers = allScreenPapers();
  const papers =
    family === "all" ? screenPapers : screenPapers.filter((paper) => paper.family === family);

  for (const paper of papers) {
    if (!paperInWindow(paper, now)) continue;
    const university = universityByName(paper.university) ?? paperUniversityStub(paper);
    for (const name of screenPaperAuthors(paper.authors)) {
      const key = `${university.id}::${slugToken(name)}`;
      const existing = byKey.get(key);
      const ends = paperAuthorEnds(paper.authors);
      const asPaper: PlatformPaper = {
        year: paper.year,
        title: paper.title,
        venue: paper.venue,
        href: paper.href,
        note: paper.note,
        abstract: paper.abstract || paper.note?.en || "",
        firstAuthor: paper.firstAuthor || ends.firstAuthor,
        correspondingAuthor: paper.correspondingAuthor || ends.correspondingAuthor,
        authors: paper.authors,
        publishedDate: paper.publishedDate || (paper.year ? `${paper.year}-01-01` : undefined),
        citations: paper.citations ?? null,
        impactFactor: paper.impactFactor ?? null,
      };
      if (existing) {
        if (!existing.papers.some((row) => row.href === paper.href)) {
          existing.papers = [...existing.papers, asPaper];
        }
        continue;
      }
      byKey.set(key, {
        id: `${university.id}-${slugToken(name)}`,
        name,
        role: {
          en: "Author on a screened paper ≤2 years (no numbered patent on this family)",
          it: "Autore di un paper in screening ≤2 anni (nessun brevetto numerato su questa famiglia)",
        },
        patentNumbers: [],
        papers: [asPaper],
        university,
        patents: [],
      });
    }
  }

  return [...byKey.values()].sort((a, b) => {
    const byUni = a.university.name.localeCompare(b.university.name);
    if (byUni) return byUni;
    return a.name.localeCompare(b.name);
  });
}

export function deskUniversitiesForFamily(
  family: PlatformFamilyId | "all",
  now = new Date(),
): PlatformUniversity[] {
  const byId = new Map<string, PlatformUniversity>();
  for (const person of deskPeopleForFamily(family, now)) {
    byId.set(person.university.id, person.university);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Desk sliced by composition-of-matter modality (oligo / protein / small mol).
 * A person is kept when they have a matching patent and/or a matching paper.
 */
export function deskPeopleForModality(
  modality: PlatformModalityId | "all",
  now = new Date(),
): PlatformInventorRow[] {
  const byKey = new Map<string, PlatformInventorRow>();

  for (const university of allUniversities()) {
    for (const inventor of university.inventors) {
      const patents = inventor.patentNumbers
        .map((number) => patentByNumber(number))
        .filter((patent): patent is PlatformPatent => Boolean(patent))
        .filter((patent) => modality === "all" || modalitiesOfPatent(patent).includes(modality));
      const papers = (inventor.papers || [])
        .filter((paper) => paperInWindow(paper, now))
        .filter((paper) => modality === "all" || modalitiesOfPaper(paper).includes(modality));
      if (!patents.length && !papers.length) continue;
      byKey.set(`${university.id}::${slugToken(inventor.name)}`, {
        ...inventor,
        papers,
        university,
        patents,
      });
    }
  }

  for (const paper of allScreenPapers()) {
    if (!paperInWindow(paper, now)) continue;
    const paperMods = modalitiesOfPaper(paper);
    // Screen papers also carry a delivery family; map family default when text is thin.
    const mods =
      paperMods.length > 0 ? paperMods : [FAMILY_DEFAULT_MODALITY[paper.family]];
    if (modality !== "all" && !mods.includes(modality)) continue;
    const university =
      universityByName(paper.university) ?? paperUniversityStub(paper);
    for (const name of screenPaperAuthors(paper.authors)) {
      const key = `${university.id}::${slugToken(name)}`;
      const existing = byKey.get(key);
      const ends = paperAuthorEnds(paper.authors);
      const asPaper: PlatformPaper = {
        year: paper.year,
        title: paper.title,
        venue: paper.venue,
        href: paper.href,
        note: paper.note,
        abstract: paper.abstract || paper.note?.en || "",
        firstAuthor: paper.firstAuthor || ends.firstAuthor,
        correspondingAuthor: paper.correspondingAuthor || ends.correspondingAuthor,
        authors: paper.authors,
        publishedDate: paper.publishedDate || (paper.year ? `${paper.year}-01-01` : undefined),
        citations: paper.citations ?? null,
        impactFactor: paper.impactFactor ?? null,
      };
      if (existing) {
        if (!existing.papers.some((row) => row.href === paper.href)) {
          existing.papers = [...existing.papers, asPaper];
        }
        continue;
      }
      byKey.set(key, {
        id: `${university.id}-${slugToken(name)}`,
        name,
        role: {
          en: "Author on a screened paper ≤2 years (composition-of-matter / modality hit)",
          it: "Autore di un paper in screening ≤2 anni (hit composition of matter / modality)",
        },
        patentNumbers: [],
        papers: [asPaper],
        university,
        patents: [],
      });
    }
  }

  return [...byKey.values()].sort((a, b) => {
    const byUni = a.university.name.localeCompare(b.university.name);
    if (byUni) return byUni;
    return a.name.localeCompare(b.name);
  });
}

export function deskUniversitiesForModality(
  modality: PlatformModalityId | "all",
  now = new Date(),
): PlatformUniversity[] {
  const byId = new Map<string, PlatformUniversity>();
  for (const person of deskPeopleForModality(modality, now)) {
    byId.set(person.university.id, person.university);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}
