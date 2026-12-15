/**
 * Desk filters for Next Gen Scout / UK–IT coverage.
 * Deep-dive assets start from patents:
 * - Public patent → products (innovation + indication) → papers on that product,
 *   or an explicit "no paper found".
 * - Patent not yet public (or all filings older than 5 years) → projects only
 *   from papers in the last 2 years.
 * Researchers still list when they have patents or disease-target papers.
 */
import type {
  NextGenApproachKind,
  NextGenMatterKind,
  NextGenEvidencePaper,
  NextGenEvidencePerson,
  NextGenEvidenceProduct,
} from "./nextGenScoutMeta";

function langPick(
  v: { en?: string; it?: string } | string | undefined,
  lang: "en" | "it",
): string {
  if (!v) return "";
  if (typeof v === "string") return v.trim();
  return (v[lang] || v.en || "").trim();
}

function productBlob(product: NextGenEvidenceProduct): string {
  return [
    product.name,
    langPick(product.technology, "en"),
    langPick(product.indication, "en"),
    langPick(product.moa, "en"),
    langPick(product.targetProtein, "en"),
    langPick(product.pathway, "en"),
    langPick(product.biologicalProcess, "en"),
    langPick(product.valueProposition, "en"),
  ]
    .filter(Boolean)
    .join(" · ");
}

const REPOSITION_RE =
  /\b(reposition|repurpos|off[- ]label|approved for|already approved|known drug|established agent|soc\b|standard of care|label expans|new indication for)\b/i;
const COMBO_RE =
  /\b(combin(e|ation|ed)|combo\b|plus\b|\+\s*(anti|pd-|ctla|chemo|radio)|dual[- ]|with (nivolumab|ipilimumab|pembrolizumab|chemotherapy)|co[- ]administrat)\b/i;
const IMPROVE_RE =
  /\b(next[- ]gen|improved|enhanc(ed|e)|optimis|optimiz|fc[- ]engineer|glycomodif|half[- ]life|better than|superior to|vs\.?\s*(mab|antibody)|second[- ]generation|best[- ]in[- ]class)\b/i;
const INNOVATE_RE =
  /\b(first[- ]in[- ]class|novel|new (modality|class|platform)|synnotch|car-?t|car-?nk|gene edit|crispr|base edit|protac|molecular glue|bispecific|trispecific|adc\b|in vivo (barcod|sequenc)|spatial (barcod|omics)|logic[- ]gated|off[- ]the[- ]shelf)\b/i;

/** Classify product vs SoC / market (explicit field wins, else heuristics). */
export function classifyProductApproach(
  product: NextGenEvidenceProduct,
): NextGenApproachKind {
  if (product.approachKind) return product.approachKind;
  const text = productBlob(product);
  if (REPOSITION_RE.test(text) && !INNOVATE_RE.test(text)) return "soc_repositioning";
  if (COMBO_RE.test(text)) return "soc_combination";
  if (IMPROVE_RE.test(text)) return "improving";
  if (INNOVATE_RE.test(text)) return "innovative";
  // Named clinical SoC drugs in product name → often combo or repositioning trials
  if (
    /\b(nivolumab|ipilimumab|pembrolizumab|atezolizumab|durvalumab|tralokinumab|dupilumab|guselkumab|bimekizumab)\b/i.test(
      text,
    )
  ) {
    return COMBO_RE.test(text) ? "soc_combination" : "soc_repositioning";
  }
  // Genetics / biomarker programmes that refine marketed modalities
  if (
    /\b(genetics?|biomarker|companion|patient select|stratificat|risk (locus|loci|allele))\b/i.test(
      text,
    ) &&
    /\b(alzheimer|amyloid|oncolog|immuno|antibody|mab|marketed|approved)\b/i.test(text)
  ) {
    return "improving";
  }
  // Thin "X programme" stubs without a clear novel modality → improving (translational)
  if (/programme$/i.test(product.name || "")) return "improving";
  return "innovative";
}

export function approachKindLabel(
  kind: NextGenApproachKind,
  lang: "en" | "it",
): string {
  const map: Record<NextGenApproachKind, { en: string; it: string }> = {
    innovative: {
      en: "Innovative / new modality",
      it: "Innovativo / nuova modality",
    },
    improving: {
      en: "Improves marketed tech",
      it: "Migliora tech di mercato",
    },
    soc_combination: {
      en: "SoC combination",
      it: "Combinazione di SoC",
    },
    soc_repositioning: {
      en: "SoC repositioning",
      it: "Repositioning della SoC",
    },
  };
  return map[kind][lang];
}

/** Short plain-language why the approach badge was chosen. */
export function approachKindReason(
  product: NextGenEvidenceProduct,
  lang: "en" | "it",
): string {
  const kind = classifyProductApproach(product);
  const text = productBlob(product);
  const explicit = langPick(product.valueProposition, lang);
  if (kind === "improving") {
    if (/\b(genetics?|biomarker|stratificat|patient select)\b/i.test(text)) {
      return lang === "it"
        ? "Perché: genetica / biomarcatori che affinano target o selezione pazienti per modality già in mercato o late-stage — non una nuova class di farmaco."
        : "Why: genetics / biomarkers that refine targets or patient selection for marketed or late-stage modalities — not a new drug class.";
    }
    if (/programme$/i.test(product.name || "") && !INNOVATE_RE.test(text)) {
      return lang === "it"
        ? "Perché: programma traslazionale che migliora / estende tech già note, senza modality first-in-class esplicita nei campi prodotto."
        : "Why: translational programme that upgrades / extends known tech, with no explicit first-in-class modality in the product fields.";
    }
    if (IMPROVE_RE.test(text)) {
      return lang === "it"
        ? "Perché: linguaggio di next-gen / enhanced / second-generation rispetto a una modality già usata."
        : "Why: next-gen / enhanced / second-generation language vs an already used modality.";
    }
    return lang === "it"
      ? "Perché: migliora una tech o pathway già sfruttati clinicamente, piuttosto che introdurre una modality nuova."
      : "Why: upgrades tech or pathways already used clinically, rather than introducing a new modality.";
  }
  if (kind === "soc_combination") {
    return lang === "it"
      ? "Perché: combina agenti / SoC già noti (combo, dual, plus anti-PD-1, ecc.)."
      : "Why: combines known agents / SoC (combo, dual, plus anti-PD-1, etc.).";
  }
  if (kind === "soc_repositioning") {
    return lang === "it"
      ? "Perché: riposiziona un farmaco / SoC già approvato verso una nuova indicazione."
      : "Why: repositions an already approved drug / SoC into a new indication.";
  }
  if (INNOVATE_RE.test(text) || explicit) {
    return lang === "it"
      ? "Perché: modality o meccanismo first-in-class / novel rispetto allo standard di mercato."
      : "Why: first-in-class / novel modality or mechanism vs market standard.";
  }
  return lang === "it"
    ? "Perché: classificato come innovativo in assenza di segnali di miglioramento SoC / riposizionamento."
    : "Why: classified innovative when no SoC-improvement / repositioning signals are present.";
}

export function matterKindLabel(
  kind: NextGenMatterKind,
  lang: "en" | "it",
): string {
  const map: Record<NextGenMatterKind, { en: string; it: string }> = {
    composition_of_matter: {
      en: "New composition of matter",
      it: "Nuova composition of matter",
    },
    repositioning: { en: "Repositioning", it: "Repositioning" },
    method: { en: "Method / platform", it: "Metodo / piattaforma" },
    unclassified: {
      en: "Not classified from claims",
      it: "Non classificato dalle claims",
    },
  };
  return map[kind][lang];
}

export function matterKindColor(kind: NextGenMatterKind): string {
  switch (kind) {
    case "composition_of_matter":
      return "#0d9488";
    case "repositioning":
      return "#c98a0b";
    case "method":
      return "#2a78d6";
    case "unclassified":
      return "#6b7280";
  }
}

export function approachKindColor(kind: NextGenApproachKind): string {
  switch (kind) {
    case "innovative":
      return "#0d9488";
    case "improving":
      return "#2a78d6";
    case "soc_combination":
      return "#7c5cbf";
    case "soc_repositioning":
      return "#c98a0b";
  }
}

/**
 * Importance / value proposition for the product.
 * Prefers explicit valueProposition; else builds a short why-it-matters from fields.
 */
export function productValueProposition(
  product: NextGenEvidenceProduct,
  lang: "en" | "it",
): string {
  const explicit = langPick(product.valueProposition, lang);
  // Invention / advancement prose — reject tag-soup concatenations (tech — MoA — Target — ind).
  if (explicit && !isTagSoupValueProposition(explicit, product, lang)) return explicit;
  const fromComposition = langPick(product.composition?.description, lang);
  if (fromComposition && fromComposition.length >= 40) return fromComposition;
  // Do not invent a VP by joining modality / MoA / indication tags.
  return "";
}

/** True when VP is just field tags glued with em dashes rather than invention prose. */
export function isTagSoupValueProposition(
  vp: string,
  product: NextGenEvidenceProduct,
  lang: "en" | "it",
): boolean {
  const parts = vp.split(/\s*[—–|-]\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return false;
  const fields = [
    langPick(product.technology, lang),
    langPick(product.moa, lang),
    langPick(product.indication, lang),
    langPick(product.targetProtein, lang),
    langPick(product.biologicalProcess, lang),
  ]
    .filter(Boolean)
    .map((s) => s.toLowerCase());
  let hits = 0;
  for (const part of parts) {
    const pl = part.toLowerCase().replace(/^target:\s*/, "");
    if (fields.some((f) => f === pl || f.includes(pl) || pl.includes(f))) hits += 1;
  }
  return hits >= 3;
}

/** Technology / modality description for product cards (skips empty placeholders). */
export function productTechnologyBlurb(
  product: NextGenEvidenceProduct,
  lang: "en" | "it",
): string {
  const tech = langPick(product.technology, lang);
  if (!tech) return "";
  if (/^academic\s*\/\s*translational$/i.test(tech)) return "";
  return tech;
}

/**
 * Desk / OpenAlex clone: "{focus} programme" with Academic/translational tech and
 * the same focus string echoed into indication / MoA / VP — never show as a product card.
 */
export function isThinProgrammeStub(product: NextGenEvidenceProduct): boolean {
  const name = (product.name || "").trim();
  const tech = langPick(product.technology, "en");
  const indication = langPick(product.indication, "en");
  const moa = langPick(product.moa, "en");
  const vp = langPick(product.valueProposition, "en");
  const bio = langPick(product.biologicalProcess, "en");
  const cliff = langPick(product.cliffPosition, "en");
  const hasSources =
    (product.sourcePmids?.length ?? 0) > 0 ||
    (product.sourcePatents?.length ?? 0) > 0 ||
    (product.sourcePaperTitles?.length ?? 0) > 0;
  if (hasSources && cliff.length >= 40) return false;
  const academicTech = /^academic\s*\/\s*translational$/i.test(tech);
  const programmeName = /programme$/i.test(name);
  const echo =
    indication.length >= 8 &&
    (normEq(indication, moa) ||
      normEq(indication, name.replace(/\s*programme$/i, "")) ||
      (vp.length > 0 &&
        (normEq(vp, indication) ||
          normEq(vp, `${indication} — Therapeutic targeting`) ||
          normEq(vp, `${indication} — ${bio}`))));
  if (programmeName && academicTech) return true;
  if (programmeName && echo && !cliff) return true;
  if (academicTech && echo && !cliff && !hasSources) return true;
  return false;
}

function normEq(a: string, b: string): boolean {
  const n = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return n(a) === n(b);
}

const DISEASE_RE =
  /\b(cancer|tumou?r|oncolog|melanoma|leukemia|leukaemia|lymphoma|myeloma|nsclc|breast cancer|diabetes|obesit|lupus|arthritis|psoriasis|asthma|copd|multiple sclerosis|\bms\b|depression|schizophrenia|bipolar|parkinson|alzheimer|amyloid|hypertension|atrial fibrillation|vte|thrombosis|heart failure|ckd|kidney|renal|cardio|atherosclerosis|inflammation|autoimmune|fibrosis|ibd|crohn|colitis)\b/i;

const ASSET_RE =
  /\b(inhibitor|agonist|antagonist|modulator|antibody|mab\b|bispecific|car-?t|adc\b|vaccine|peptide|small[- ]molecule|gene therap|gene edit|crispr|siRNA|aso\b|antisense|oligonucleotide|therapeutic|treatment of|treat(ing|ment)|patients with|phase\s*[i1-3]|clinical trial|receptor|kinase|ligand|target(ing|ed)?|payload|linker|nanobody|protac|degrader)\b/i;

export function paperText(paper: NextGenEvidencePaper): string {
  const abs =
    paper.abstract?.en ||
    paper.abstract?.it ||
    paper.abstractSummary?.en ||
    paper.abstractSummary?.it ||
    "";
  return `${paper.title || ""} ${abs}`;
}

const PATENT_STUB_RE =
  /google patents|espacenet search|inventor portfolio|filings reported/i;

/** Published filing: real number and title, not an Espacenet/Google search stub. */
export function isPublicPatent(pat: {
  title?: string;
  number?: string;
  note?: string;
}): boolean {
  const number = (pat.number || "").trim();
  const title = (pat.title || "").trim();
  if (!number || !title) return false;
  return !PATENT_STUB_RE.test(`${title} ${pat.note || ""} ${number}`);
}

/** Desk windows (year-only dates). */
export const DESK_PAPER_MAX_AGE_YEARS = 2;
export const DESK_PATENT_MAX_AGE_YEARS = 5;

export function isRecentPublicPatent(
  pat: { title?: string; number?: string; note?: string; year?: number | null },
  now: Date = new Date(),
): boolean {
  if (!isPublicPatent(pat)) return false;
  const year = pat.year;
  if (year == null || !Number.isFinite(year)) return false;
  return year >= now.getFullYear() - DESK_PATENT_MAX_AGE_YEARS;
}

export function patentMatchKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

/**
 * Paper year is the only date we store. In-window = up to 2 years old
 * (year >= NOW-2). Kept name for call-site stability.
 */
export function paperPublishedWithinLast12Months(
  paper: { year?: number | null },
  now: Date = new Date(),
): boolean {
  const year = paper.year;
  if (year == null || !Number.isFinite(year)) return false;
  return year >= now.getFullYear() - DESK_PAPER_MAX_AGE_YEARS;
}

function patentKeysOf(pat: { number?: string; title?: string }): string[] {
  return [patentMatchKey(pat.number || ""), patentMatchKey(pat.title || "")].filter(
    (k) => k.length >= 4,
  );
}

function citedPatentKeys(product: NextGenEvidenceProduct): string[] {
  return (product.sourcePatents ?? [])
    .map((s) => patentMatchKey(String(s)))
    .filter((k) => k.length >= 4);
}

function keysOverlap(a: string, b: string): boolean {
  return a.includes(b) || b.includes(a);
}

/** Product was identified from one of these public patents. */
export function productAnchoredToPublicPatent(
  product: NextGenEvidenceProduct,
  publicPatents: Array<{ number?: string; title?: string }>,
): boolean {
  if (product.evidenceOrigin === "unpublished_project") return false;
  const cited = citedPatentKeys(product);
  if (!cited.length) return false;
  if (!publicPatents.length) return product.evidenceOrigin === "public_patent";
  return publicPatents.some((pat) => {
    const keys = patentKeysOf(pat);
    return cited.some((c) => keys.some((k) => keysOverlap(c, k)));
  });
}

/** Papers explicitly cited by the product. No name/indication fuzzy attach. */
export function explicitPapersForProduct(
  product: NextGenEvidenceProduct,
  papers: NextGenEvidencePaper[],
): NextGenEvidencePaper[] {
  const pmids = new Set(
    (product.sourcePmids ?? []).map((id) => String(id).trim()).filter(Boolean),
  );
  const titles = (product.sourcePaperTitles ?? [])
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const out: NextGenEvidencePaper[] = [];
  const seen = new Set<string>();
  for (const paper of papers) {
    const pmid = paper.pmid ? String(paper.pmid).trim() : "";
    const title = (paper.title || "").trim().toLowerCase();
    const hit =
      (pmid && pmids.has(pmid)) ||
      (title.length > 0 &&
        titles.some((k) => title === k || title.includes(k) || k.includes(title)));
    if (!hit) continue;
    const key = pmid || title;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(paper);
  }
  return out;
}

export type DeepDiveMode = "public_patent" | "unpublished_patent";

function dedupedPatents(
  person: NextGenEvidencePerson,
  knownPatents?: Array<{
    title?: string;
    number?: string;
    note?: string;
    year?: number | null;
  }>,
): Array<{ title?: string; number?: string; note?: string; year?: number | null }> {
  const out: Array<{
    title?: string;
    number?: string;
    note?: string;
    year?: number | null;
  }> = [];
  const seen = new Set<string>();
  for (const pat of [...(person.inventorPatents ?? []), ...(knownPatents ?? [])]) {
    const key = `${patentMatchKey(pat.number || "")}|${patentMatchKey(pat.title || "")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pat);
  }
  return out;
}

/** In-window public filings drive the card (≤5y). Else unpublished / paper projects. */
export function deepDiveMode(
  person: NextGenEvidencePerson,
  knownPatents?: Array<{
    title?: string;
    number?: string;
    note?: string;
    year?: number | null;
  }>,
  now: Date = new Date(),
): DeepDiveMode {
  const patents = dedupedPatents(person, knownPatents);
  if (patents.some((p) => isRecentPublicPatent(p, now))) return "public_patent";
  if (
    (person.products ?? []).some(
      (p) =>
        p.evidenceOrigin === "public_patent" && (p.sourcePatents?.length ?? 0) > 0,
    )
  ) {
    // Product may still be shown only if its source patent is in-window below.
    const recent = patents.filter((p) => isRecentPublicPatent(p, now));
    if (recent.length) return "public_patent";
  }
  return "unpublished_patent";
}

export function hasUnpublishedPatentSignal(person: NextGenEvidencePerson): boolean {
  if ((person.patents ?? 0) > 0) return true;
  return (person.inventorPatents ?? []).some(
    (p) => !isPublicPatent(p) && Boolean((p.title || "").trim() || (p.number || "").trim()),
  );
}

function withPublicPaperStatus(
  product: NextGenEvidenceProduct,
  papers: NextGenEvidencePaper[],
): NextGenEvidenceProduct {
  const linked = explicitPapersForProduct(product, papers);
  const citedPmids = (product.sourcePmids ?? []).map((id) => String(id).trim()).filter(Boolean);
  const found = linked.length > 0 || citedPmids.length > 0 || (product.sourcePaperTitles?.length ?? 0) > 0;
  return {
    ...product,
    evidenceOrigin: "public_patent",
    papersStatus: found ? "found" : "none",
  };
}

function asRecentProject(
  product: NextGenEvidenceProduct,
  papers: NextGenEvidencePaper[],
  now: Date,
): NextGenEvidenceProduct | null {
  const linked = explicitPapersForProduct(product, papers).filter((p) =>
    paperPublishedWithinLast12Months(p, now),
  );
  if (!linked.length) return null;
  const pmids = linked.map((p) => (p.pmid ? String(p.pmid) : "")).filter(Boolean);
  const titles = linked.filter((p) => !p.pmid && p.title).map((p) => p.title);
  return {
    ...product,
    evidenceOrigin: "unpublished_project",
    sourcePatents: [],
    sourcePmids: pmids,
    sourcePaperTitles: titles,
    papersStatus: "found",
  };
}

/**
 * Assets shown on the deep-dive card.
 * Public patent (≤5y): only products anchored to that filing.
 * No in-window public patent: projects whose cited papers fall in the last 2 years.
 */
export function selectDeepDiveProducts(
  person: NextGenEvidencePerson,
  knownPatents?: Array<{
    title?: string;
    number?: string;
    note?: string;
    year?: number | null;
  }>,
  now: Date = new Date(),
): NextGenEvidenceProduct[] {
  const patents = dedupedPatents(person, knownPatents);
  const publicPats = patents.filter((p) => isRecentPublicPatent(p, now));
  const papers = person.correspondingPapers ?? [];
  const raw = (person.products ?? []).filter((p) => !isThinProgrammeStub(p));
  const mode = deepDiveMode(person, knownPatents, now);
  if (mode === "public_patent") {
    return raw
      .filter((p) => productAnchoredToPublicPatent(p, publicPats))
      .map((p) => withPublicPaperStatus(p, papers));
  }
  const projects: NextGenEvidenceProduct[] = [];
  for (const product of raw) {
    if (product.evidenceOrigin === "public_patent") continue;
    const project = asRecentProject(product, papers, now);
    if (project) projects.push(project);
  }
  return projects;
}

/** Paper PMIDs (and titles) linked from extracted products. */
export function productSourceKeys(products: NextGenEvidenceProduct[]): {
  pmids: Set<string>;
  titles: Set<string>;
} {
  const pmids = new Set<string>();
  const titles = new Set<string>();
  for (const p of products) {
    for (const id of p.sourcePmids ?? []) {
      const s = String(id).trim();
      if (s) pmids.add(s);
    }
  }
  return { pmids, titles };
}

export function isProductLinkedPaper(
  paper: NextGenEvidencePaper,
  products: NextGenEvidenceProduct[],
): boolean {
  if (!products.length) return false;
  const { pmids } = productSourceKeys(products);
  if (paper.pmid && pmids.has(String(paper.pmid))) return true;
  // Papers that apply / test THIS product: name token + same indication space.
  const hay = paperText(paper).toLowerCase();
  for (const prod of products) {
    const n = (prod.name || "").trim().toLowerCase();
    const head = n.split("(")[0]!.trim();
    const nameHit =
      (head.length >= 4 && hay.includes(head)) ||
      n
        .split(/[^a-z0-9]+/i)
        .filter((t) => t.length >= 6)
        .some((t) => hay.includes(t));
    if (!nameHit) continue;
    const indTokens = `${prod.indication?.en || ""} ${prod.indication?.it || ""}`
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .map((t) => t.trim())
      .filter(
        (t) =>
          t.length >= 5 &&
          !/^(disease|cancer|tumor|tumour|therapy|treatment|disorder)$/.test(t),
      );
    if (!indTokens.length) return true;
    if (indTokens.some((t) => hay.includes(t))) return true;
  }
  return false;
}

/** Paper describes a therapeutic target / modality for a disease (no named product required). */
export function paperDescribesDiseaseTarget(paper: NextGenEvidencePaper): boolean {
  const text = paperText(paper);
  if (!text.trim()) return false;
  return DISEASE_RE.test(text) && ASSET_RE.test(text);
}

/**
 * Papers cited by the deep-dive assets. Unpublished projects stay inside
 * the last 2 years. Never the full author dump.
 */
export function papersForDeepDive(
  person: NextGenEvidencePerson,
  now: Date = new Date(),
): NextGenEvidencePaper[] {
  const mode = deepDiveMode(person);
  const products = selectDeepDiveProducts(person, undefined, now);
  const papers = person.correspondingPapers ?? [];
  if (!products.length || !papers.length) return [];
  const out: NextGenEvidencePaper[] = [];
  const seen = new Set<string>();
  for (const product of products) {
    for (const paper of explicitPapersForProduct(product, papers)) {
      if (mode === "unpublished_patent" && !paperPublishedWithinLast12Months(paper, now)) {
        continue;
      }
      const key = `${paper.pmid || ""}|${(paper.title || "").toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(paper);
    }
  }
  return out;
}

export type FoundersPatentHint = {
  patents?: number | null;
  recentPublications?: Array<{
    year?: number | null;
    title?: string;
    venue?: string;
    journal?: string;
  }>;
};

/**
 * High-impact venues for institute researcher selection:
 * Nature / Science / Cell families + PNAS (Cell Press flagships included).
 */
export function isHighImpactJournal(journalOrVenue?: string | null): boolean {
  const j = (journalOrVenue || "").trim().toLowerCase();
  if (!j) return false;
  // MDPI lookalikes — not Cell / Nature family
  if (j === "cells" || j === "cancers" || j === "life science alliance") return false;
  if (/\bpnas\b/.test(j) || /proc(?:eedings)?\.?\s+nat(?:iona)?l\.?\s+acad/.test(j)) {
    return true;
  }
  if (/^nature\b/.test(j) || /^nat[\.\s]/.test(j)) return true;
  if (/^science\b/.test(j) || /^sci[\.\s](transl|immunol|adv|signal)/.test(j)) return true;
  if (/^cell\b/.test(j)) return true;
  if (/^(cancer|molecular|developmental)\s+cell\b/.test(j)) return true;
  if (/^immunity\b/.test(j) || /^neuron\b/.test(j)) return true;
  return false;
}

/** Paper in Nature/Science/Cell/PNAS family within the desk 2-year window. */
export function paperIsRecentHighImpact(
  paper: {
    year?: number | null;
    journal?: string;
    venue?: string;
    title?: string;
  },
  now: Date = new Date(),
): boolean {
  if (!paperPublishedWithinLast12Months(paper, now)) return false;
  return isHighImpactJournal(paper.journal || paper.venue);
}

function personHasRecentHighImpactPaper(
  person: NextGenEvidencePerson,
  founders?: FoundersPatentHint | null,
  now: Date = new Date(),
): boolean {
  if ((person.correspondingPapers ?? []).some((p) => paperIsRecentHighImpact(p, now))) {
    return true;
  }
  return (founders?.recentPublications ?? []).some((p) =>
    paperIsRecentHighImpact(
      { year: p.year, journal: p.journal || p.venue, title: p.title },
      now,
    ),
  );
}

function personHasPatentDeskSignal(
  person: NextGenEvidencePerson,
  founders?: FoundersPatentHint | null,
  now: Date = new Date(),
): boolean {
  if ((person.inventorPatents ?? []).some((p) => isRecentPublicPatent(p, now))) return true;
  if ((person.inventorPatents ?? []).some((p) => isPublicPatent(p))) return true;
  if (founders?.patents != null && founders.patents > 0) return true;
  if ((person.patents ?? 0) > 0) return true;
  return false;
}

/**
 * Institute listing gate: patents and/or recent high-IF papers (Nature / Science /
 * Cell groups / PNAS, ≤2y). Loose OpenAlex disease-target papers alone no longer qualify.
 */
export function personHasAssetSignal(
  person: NextGenEvidencePerson,
  founders?: FoundersPatentHint | null,
  now: Date = new Date(),
): boolean {
  if ((person.products ?? []).length > 0) return true;
  if (personHasPatentDeskSignal(person, founders, now)) return true;
  if (personHasRecentHighImpactPaper(person, founders, now)) return true;
  return false;
}

/** Indication / lane topic keywords — OpenAlex top-cited at an institute ≠ correct lane. */
const LANE_TOPIC_RE: Record<string, RegExp> = {
  "io-pd1":
    /\b(immuno-?onc|pd-?1|pd-?l1|ctla|checkpoint|car-?t|tumou?r micro|innate immun|cancer immun|t[- ]cell|myeloid|macrophage)\b/i,
  myeloma: /\b(myeloma|plasma cell|bcma|cdr?38|amyloid light|mgus)\b/i,
  "breast-adc": /\b(breast|her2|hr\+|adc\b|antibody[- ]drug|trop2|payload)\b/i,
  "precision-onc":
    /\b(egfr|nsclc|lung cancer|precision onc|tyrosine kinase|alk\b|kras|targeted therap)\b/i,
  "cardio-renal":
    /\b(sglt2|heart failure|ckd|kidney|renal|cardio[- ]renal|diabetes.*cardio|hfref|hfpef)\b/i,
  "type2-inflam":
    /\b(atopic|dermatitis|eczema|asthma|copd|type[- ]2|il-4|il-13|dupilumab|jak)\b/i,
  "pso-ibd":
    /\b(psoria|psoriatic|ibd|crohn|colitis|il-17|il-23|gut|mucosal immun)\b/i,
  "obesity-glp1":
    /\b(obesit|glp-?1|gip\b|incretin|diabetes|glycaem|glycemic|insulin|metabolic|endocrin|nutrition)\b/i,
  "ms-neuro":
    /\b(multiple sclerosis|\bms\b|neuroinflam|demyelin|cns\b|oligodendr)\b/i,
  psychiatry:
    /\b(schizophren|bipolar|depression|psychiatr|antipsych|ssri|mood|psychosis|suicid|affective|first[- ]episode|dopamine|muscarinic|m1\/m4|serotonin)\b/i,
  "af-vte":
    /\b(atrial|fibrillat|vte|thrombo|anticoagul|factor xa|fxia|stroke prevent|haemostas|hemostas)\b/i,
  attr: /\b(attr|amyloid|ttr\b|transthyretin|cardiomyopath)\b/i,
  lipids: /\b(lipid|cholesterol|pcsk9|angptl|lp\(a\)|dyslipid|atherosclero)\b/i,
  pah: /\b(pulmonary hypertens|pah\b|prostacyclin|endothelin|right heart)\b/i,
  lupus:
    /\b(lupus|sle\b|autoinflam|auto.?immun|innate immun|interferon|complement|periodic fever|cytokine storm|inflammasome)\b/i,
  ra: /\b(rheumatoid|\bra\b|tnf|jak\b|arthritis|synovial|dmard)\b/i,
  "onc-other":
    /\b(cancer|oncolog|tumou?r|carcinoma|sarcoma|leukemia|leukaemia|lymphoma|immunotherap)\b/i,
  "immuno-other":
    /\b(immun|autoimmun|inflam|cytokine|allergy|derm|rheum)\b/i,
  "cardio-other":
    /\b(cardio|heart|vascular|coronary|myocardial|atherosclero|hypertension)\b/i,
  "neuro-other":
    /\b(neuro|brain|cns\b|parkinson|alzheimer|epilep|psychiatr|neurolog)\b/i,
  "alz-neuro":
    /\b(alzheimer|neurodegener|amyloid|tau|p-?tau|synuclein|parkinson|lewy|dementia|mci\b|huntington|als\b|mnd\b|motor neuron|sma\b|neuromuscular|biomarker|neurogenet|brainshuttle|trem2|apoe|lecanemab|donanemab|ftld|ftd\b|psp\b|cognitive neurolog|nmda|memantine|glutamat|cholinerg|acetylcholinester|\bache\b|buch?e\b|microglia|neuroinflam|excitotox|synaptic|neuropsychiatr)\b/i,
  "metabolic-other":
    /\b(metabol|diabetes|obesit|endocrin|insulin|lipid|glycaem|glycemic)\b/i,
};

const AREA_TOPIC_RE: Record<string, RegExp> = {
  "Oncology & haem-onc":
    /\b(cancer|oncolog|tumou?r|haem|heme|myeloma|leukemia|lymphoma|immuno-?onc|car-?t|adc\b)\b/i,
  "Immunology & dermatology":
    /\b(immun|derm|inflam|lupus|psoria|atopic|asthma|copd|allergy|autoimmun|rheum|cytokine|tnf|il-\d)\b/i,
  "Neuroscience & psychiatry":
    /\b(neuro|psychiatr|ms\b|multiple sclerosis|depression|schizophren|bipolar|parkinson|alzheimer|cns)\b/i,
  "Alzheimer & neurodegeneration":
    /\b(alzheimer|neurodegener|amyloid|tau|p-?tau|synuclein|parkinson|lewy|huntington|als\b|mnd\b|motor neuron|sma\b|neuromuscular|dementia|mci\b|biomarker|neurogenet|lecanemab|donanemab|trem2|apoe|brainshuttle|ftld|ftd\b|psp\b|cognitive neurolog|nmda|memantine|glutamat|cholinerg|acetylcholinester|\bache\b|buch?e\b|microglia|neuroinflam|excitotox|synaptic|neuropsychiatr)\b/i,
  "Cardiovascular & renal":
    /\b(cardio|heart|renal|kidney|ckd|vascular|atrial|thrombo|amyloid|pah|lipid|cholesterol|sglt)\b/i,
  "Diabetes & obesity":
    /\b(diabetes|obesit|glp|incretin|metabolic|endocrin|insulin|glycaem|glycemic)\b/i,
};

export type LaneTopicContext = {
  laneId: string;
  top5Area: string;
  cliffKey?: string;
  labelEn?: string;
  /** Sunburst / LOE indication label — when set, tighten beyond the shared lane. */
  indicationName?: string;
};

/**
 * Shared Scout lanes (e.g. alz-neuro) cover several sunburst indications.
 * These RE slices keep coverage / desk counts indication-specific — same inclusion
 * discipline as single-lane verticals (myeloma, MS, …).
 */
const INDICATION_TOPIC_RE: Record<string, RegExp> = {
  "Alzheimer's disease":
    /\b(alzheimer|amyloid|aβ|abeta|protofibril|tau|p-?tau|mapt|lecanemab|donanemab|aducanumab|gantenerumab|memantine|donepezil|rivastigmine|galantamine|cholinesterase|\bache\b|buch?e\b|trem2|apoe|brainshuttle|n3pg|mci\b|dementia|cognitive neurolog)\b/i,
  "Parkinson's / synucleinopathies":
    /\b(parkinson|synuclein|α-?synuclein|alpha[- ]?synuclein|lewy|lrrk2|gba\b|glucocerebrosidase|dopamin|d2\/d3|mao-?b|comt|levodopa|carbidopa)\b/i,
  "Other neurodegeneration":
    /\b(huntington|htt\b|als\b|mnd\b|motor neuron|sod1|c9orf72|sma\b|smn\b|ftd\b|ftld|psp\b|neuromuscular|amyotrophic)\b/i,
  "Type 2 diabetes":
    /\b(diabetes|t2d\b|glycaem|glycemic|insulin|sglt|incretin|glp|dpp-?4|januvia|ozempic|trulicity)\b/i,
  Obesity:
    /\b(obesit|weight|wegovy|semaglutide|tirzepatide|incretin|glp|gip\b|amylin)\b/i,
  "Schizophrenia and bipolar":
    /\b(schizophren|bipolar|psychosis|antipsych|dopamine|muscarinic|m1\/m4|invega|vraylar|cariprazine)\b/i,
  "Major depression":
    /\b(depression|ssri|snri|antidepress|mood|suicid|trintellix|vortioxetine|ketamine|esketamine)\b/i,
};

function personTopicBlob(person: NextGenEvidencePerson): string {
  const bits = [
    person.focus || "",
    person.role || "",
    person.cvSummary?.en || "",
    person.cvSummary?.it || "",
  ];
  for (const p of person.products ?? []) {
    bits.push(p.name, p.indication?.en || "", p.indication?.it || "", p.targetProtein?.en || "");
  }
  for (const paper of (person.correspondingPapers ?? []).slice(0, 8)) {
    bits.push(paper.title || "");
  }
  return bits.join(" · ");
}

function isOpenAlexFiller(person: NextGenEvidencePerson): boolean {
  const role = person.role || "";
  const cv = person.cvSummary?.en || "";
  return /openalex/i.test(role) || /openalex/i.test(cv) || /researcher \(openalex\)/i.test(role);
}

/**
 * Keep researchers whose focus/products/papers match the indication lane.
 * Stops OpenAlex institute-wide H-index stars (cardiology, imaging, …) from
 * appearing under Lupus / other wrong LOE slices.
 */
export function personMatchesLaneTopic(
  person: NextGenEvidencePerson,
  ctx: LaneTopicContext,
): boolean {
  const text = personTopicBlob(person);
  const laneRe = LANE_TOPIC_RE[ctx.laneId];
  if (laneRe && laneRe.test(text)) return true;

  // Product indication explicitly matches lane label / cliff
  const labelBits = `${ctx.labelEn || ""} ${ctx.cliffKey || ""}`.toLowerCase();
  for (const p of person.products ?? []) {
    const ind = `${p.indication?.en || ""} ${p.name}`.toLowerCase();
    if (laneRe && laneRe.test(ind)) return true;
    if (labelBits && ind && labelBits.split(/\W+/).some((w) => w.length > 4 && ind.includes(w))) {
      return true;
    }
  }

  // Curated desk people (not OpenAlex fillers): allow broader therapeutic-area match
  if (!isOpenAlexFiller(person)) {
    const areaRe = AREA_TOPIC_RE[ctx.top5Area];
    if (areaRe && areaRe.test(text)) return true;
    // Desk-curated with no text yet — keep (explicit human pick)
    if (!(person.focus || "").trim() && (person.role || "").trim()) return true;
  }

  return false;
}

/** True when the person matches a specific sunburst indication (if one is set). */
export function personMatchesIndicationTopic(
  person: NextGenEvidencePerson,
  indicationName?: string | null,
): boolean {
  if (!indicationName) return true;
  const re = INDICATION_TOPIC_RE[indicationName];
  if (!re) return true;
  return re.test(personTopicBlob(person));
}

/** Asset signal AND on-topic for the LOE indication lane (+ optional sunburst slice). */
export function personFitsLaneDesk(
  person: NextGenEvidencePerson,
  ctx: LaneTopicContext,
  founders?: FoundersPatentHint | null,
): boolean {
  if (!personHasAssetSignal(person, founders)) return false;
  if (!personMatchesLaneTopic(person, ctx)) return false;
  return personMatchesIndicationTopic(person, ctx.indicationName);
}
