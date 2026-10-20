/**
 * Desk filters for Next Gen Scout / UK–IT coverage:
 * - Papers: only those that identify a real product (or, if no products yet,
 *   papers that clearly describe a therapeutic target for a disease).
 * - Researchers: only those with patents, product-linked papers, or
 *   disease-target therapeutic papers.
 */
import type {
  NextGenEvidencePaper,
  NextGenEvidencePerson,
  NextGenEvidenceProduct,
} from "./nextGenScoutMeta";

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
  // Loose: product name / target / MoA tokens appear in title or abstract
  const hay = paperText(paper).toLowerCase();
  for (const prod of products) {
    const n = (prod.name || "").trim().toLowerCase();
    const head = n.split("(")[0]!.trim();
    if (head.length >= 4 && hay.includes(head)) return true;
    const extra = [
      prod.targetProtein?.en,
      prod.targetProtein?.it,
      prod.moa?.en,
      prod.indication?.en,
    ]
      .flatMap((s) => (s || "").toLowerCase().split(/[^a-z0-9]+/i))
      .map((t) => t.trim())
      .filter((t) => t.length >= 4 && !/^(programme|program|academic|translational|therapy|disease)$/.test(t));
    if (extra.some((t) => hay.includes(t))) return true;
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
 * Papers to show in the deep dive:
 * 1) always product-linked papers when products exist
 * 2) else disease-target therapeutic papers (never the full PubMed dump)
 */
export function papersForDeepDive(person: NextGenEvidencePerson): NextGenEvidencePaper[] {
  const products = person.products ?? [];
  const papers = person.correspondingPapers ?? [];
  if (!papers.length) return [];
  if (products.length) {
    const linked = papers.filter((p) => isProductLinkedPaper(p, products));
    if (linked.length) return linked;
    // Products exist but no PMID/name hit yet — still show disease-target papers
    // so Reference papers is not empty while PUBS > 0.
    const therapeutic = papers.filter(paperDescribesDiseaseTarget);
    if (therapeutic.length) return therapeutic;
    return papers.filter((p) => Boolean(p.title || p.pmid || p.href)).slice(0, 6);
  }
  return papers.filter(paperDescribesDiseaseTarget);
}

export type FoundersPatentHint = {
  patents?: number | null;
};

/** Researcher worth listing on the desk (patents / products / disease-target papers). */
export function personHasAssetSignal(
  person: NextGenEvidencePerson,
  founders?: FoundersPatentHint | null,
): boolean {
  if ((person.products ?? []).length > 0) return true;
  if ((person.inventorPatents ?? []).length > 0) return true;
  if (founders?.patents != null && founders.patents > 0) return true;
  const papers = person.correspondingPapers ?? [];
  if (papers.some((p) => isProductLinkedPaper(p, person.products ?? []))) return true;
  if (papers.some(paperDescribesDiseaseTarget)) return true;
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
