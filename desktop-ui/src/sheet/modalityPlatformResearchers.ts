/**
 * Researchers on the modality-platform screen.
 * A person is listed only with a numbered public filing ≤5 years.
 * One deep-dive card per filing. Papers are the last 2 years, and only
 * when they share the programme (focus or filing title) — name collisions
 * from inventor search are left out. Product text is attached only when a
 * desk product is already anchored to that filing.
 */
import type {
  LangText,
  NextGenEvidencePaper,
  NextGenEvidencePatent,
  NextGenEvidencePerson,
  NextGenEvidenceProduct,
} from "./nextGenScoutMeta";
import {
  isRecentPublicPatent,
  paperPublishedWithinLast12Months,
  patentMatchKey,
  productAnchoredToPublicPatent,
  selectDeepDiveProducts,
} from "./nextGenAssetSignal";
import { MODALITY_INSTITUTES, type ModalityInstitute } from "./modalityPlatformScreen";

/** Founders institute name for a modality-screen id. Unlisted institutes have no linked inventors yet. */
export const MODALITY_FOUNDERS_INSTITUTE: Record<string, string> = {
  icr: "Institute of Cancer Research",
  crick: "Francis Crick Institute",
  "mario-negri": "Mario Negri, Milano e Bergamo",
};

const GENERIC_TOKEN = new Set([
  "abnormal",
  "agent",
  "agents",
  "cancer",
  "cell",
  "cells",
  "clinical",
  "combination",
  "disease",
  "growth",
  "human",
  "inhibitor",
  "inhibitors",
  "method",
  "methods",
  "modulator",
  "modulators",
  "protein",
  "proteins",
  "repair",
  "stress",
  "target",
  "targeting",
  "therapeutic",
  "therapeutics",
  "therapy",
  "treatment",
  "treating",
  "trial",
  "trials",
  "tumor",
  "tumors",
  "tumour",
  "tumours",
  "vaccine",
  "vaccines",
]);

const TOKEN_STOP = new Set([
  "about",
  "after",
  "agent",
  "agents",
  "based",
  "between",
  "clinical",
  "combination",
  "disease",
  "during",
  "early",
  "human",
  "method",
  "methods",
  "novel",
  "other",
  "patients",
  "protein",
  "proteins",
  "related",
  "studies",
  "study",
  "target",
  "targeting",
  "their",
  "therapy",
  "these",
  "those",
  "treating",
  "treatment",
  "trials",
  "using",
  "which",
  "within",
  "without",
]);

export type ModalityFiling = {
  title: string;
  year?: number | null;
  number?: string;
  href?: string;
  note?: string;
};

export type ModalitySourcePaper = {
  year?: number | null;
  title?: string;
  venue?: string;
  journal?: string;
  href?: string;
  note?: string;
  pmid?: string;
  abstract?: LangText;
  abstractSummary?: LangText;
};

export type ModalitySourceExpert = {
  id?: string;
  name?: string;
  title?: string;
  focus?: string;
  profileHref?: string;
  patentList?: ModalityFiling[];
  recentPublications?: ModalitySourcePaper[];
};

export type ModalitySourceInstitute = {
  name: string;
  experts?: ModalitySourceExpert[];
};

export type ModalityScoutPerson = {
  name: string;
  products?: NextGenEvidenceProduct[];
  correspondingPapers?: NextGenEvidencePaper[];
  inventorPatents?: NextGenEvidencePatent[];
};

export type ModalityPatentCard = {
  title: string;
  year: number;
  number: string;
  href?: string;
  note?: string;
  product: NextGenEvidenceProduct | null;
};

export type ModalityPaperCard = {
  year: number;
  title: string;
  venue: string;
  href?: string;
  pmid?: string;
  abstract?: LangText;
};

export type ModalityResearcher = {
  key: string;
  instituteId: string;
  instituteName: string;
  place: string;
  name: string;
  role: string;
  focus: string;
  profileHref?: string;
  patents: ModalityPatentCard[];
  papers: ModalityPaperCard[];
};

function normName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function titleKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function programmeTokens(focus: string, patents: ModalityFiling[]): string[] {
  const blob = [focus, ...patents.map((p) => p.title || "")].join(" ");
  const out = new Set<string>();
  for (const raw of blob.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 5 || TOKEN_STOP.has(raw)) continue;
    out.add(raw);
  }
  return [...out];
}

function paperBlob(paper: ModalitySourcePaper): string {
  return [paper.title || "", paper.abstract?.en || "", paper.abstract?.it || "", paper.abstractSummary?.en || ""]
    .join(" ")
    .toLowerCase();
}

function sharesProgramme(paper: ModalitySourcePaper, tokens: string[]): boolean {
  if (!tokens.length) return false;
  const title = (paper.title || "").toLowerCase();
  const blob = paperBlob(paper);
  for (const token of tokens) {
    const inTitle = new RegExp(`\\b${token}\\b`, "i").test(title);
    if (GENERIC_TOKEN.has(token)) {
      if (inTitle) return true;
      continue;
    }
    if (inTitle || new RegExp(`\\b${token}\\b`, "i").test(blob)) return true;
  }
  return false;
}

function dedupedFilings(list: ModalityFiling[] | undefined, now: Date): ModalityFiling[] {
  const seen = new Set<string>();
  const out: ModalityFiling[] = [];
  for (const pat of list ?? []) {
    if (!isRecentPublicPatent(pat, now)) continue;
    const key = patentMatchKey(pat.number || "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(pat);
  }
  out.sort((a, b) => (b.year || 0) - (a.year || 0));
  return out;
}

function scoutFor(name: string, people: ModalityScoutPerson[]): ModalityScoutPerson | null {
  const key = normName(name);
  const hits = people.filter((p) => normName(p.name) === key);
  if (!hits.length) return null;
  const products: NextGenEvidenceProduct[] = [];
  const papers: NextGenEvidencePaper[] = [];
  const patents: NextGenEvidencePatent[] = [];
  const productKeys = new Set<string>();
  const paperKeys = new Set<string>();
  const patentKeys = new Set<string>();
  for (const hit of hits) {
    for (const product of hit.products ?? []) {
      const id = `${product.name}|${(product.sourcePatents ?? []).join(",")}`;
      if (productKeys.has(id)) continue;
      productKeys.add(id);
      products.push(product);
    }
    for (const paper of hit.correspondingPapers ?? []) {
      const id = paper.pmid || titleKey(paper.title || "");
      if (!id || paperKeys.has(id)) continue;
      paperKeys.add(id);
      papers.push(paper);
    }
    for (const patent of hit.inventorPatents ?? []) {
      const id = patentMatchKey(patent.number || patent.title || "");
      if (!id || patentKeys.has(id)) continue;
      patentKeys.add(id);
      patents.push(patent);
    }
  }
  return { name, products, correspondingPapers: papers, inventorPatents: patents };
}

function papersFor(
  expert: ModalitySourceExpert,
  scout: ModalityScoutPerson | null,
  filings: ModalityFiling[],
  now: Date,
): ModalityPaperCard[] {
  const tokens = programmeTokens(expert.focus || "", filings);
  const out: ModalityPaperCard[] = [];
  const seen = new Set<string>();
  const push = (paper: ModalityPaperCard) => {
    const key = paper.pmid || titleKey(paper.title);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(paper);
  };

  const scoutHits = (scout?.correspondingPapers ?? [])
    .filter((paper) => paperPublishedWithinLast12Months(paper, now) && sharesProgramme(paper, tokens))
    .sort((a, b) => (b.year || 0) - (a.year || 0))
    .slice(0, 12);
  for (const paper of scoutHits) {
    const title = (paper.title || "").trim();
    if (!title) continue;
    push({
      year: paper.year || now.getFullYear(),
      title,
      venue: (paper.journal || "").trim(),
      href: paper.href,
      pmid: paper.pmid,
      abstract: paper.abstract,
    });
  }

  for (const paper of expert.recentPublications ?? []) {
    if (!paperPublishedWithinLast12Months(paper, now)) continue;
    const title = (paper.title || "").trim();
    if (!title) continue;
    const key = titleKey(title);
    const covered = [...seen].some((existing) => existing.includes(key) || key.includes(existing));
    if (covered) continue;
    push({
      year: paper.year || now.getFullYear(),
      title,
      venue: (paper.venue || paper.journal || "").trim(),
      href: paper.href,
    });
  }

  out.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  return out;
}

export function buildModalityResearchers(args: {
  institutes?: ModalityInstitute[];
  founders: ModalitySourceInstitute[];
  scoutPeople?: ModalityScoutPerson[];
  now?: Date;
}): ModalityResearcher[] {
  const institutes = args.institutes ?? MODALITY_INSTITUTES;
  const now = args.now ?? new Date();
  const foundersByName = new Map(args.founders.map((row) => [row.name, row]));
  const scoutPeople = args.scoutPeople ?? [];
  const out: ModalityResearcher[] = [];

  for (const institute of institutes) {
    const foundersName = MODALITY_FOUNDERS_INSTITUTE[institute.id];
    const source = foundersName ? foundersByName.get(foundersName) : undefined;
    if (!source) continue;
    for (const expert of source.experts ?? []) {
      const name = (expert.name || "").trim();
      if (!name) continue;
      const filings = dedupedFilings(expert.patentList, now);
      if (!filings.length) continue;
      const scout = scoutFor(name, scoutPeople);
      const person: NextGenEvidencePerson = {
        name,
        role: expert.title || "",
        focus: expert.focus || "",
        products: scout?.products,
        correspondingPapers: scout?.correspondingPapers,
        inventorPatents: scout?.inventorPatents,
      };
      const products = selectDeepDiveProducts(person, filings, now);
      const patents: ModalityPatentCard[] = filings.map((filing) => ({
        title: (filing.title || "").trim(),
        year: filing.year || now.getFullYear(),
        number: (filing.number || "").trim(),
        href: filing.href,
        note: (filing.note || "").trim() || undefined,
        product: products.find((product) => productAnchoredToPublicPatent(product, [filing])) ?? null,
      }));
      out.push({
        key: `${institute.id}::${expert.id || name}`,
        instituteId: institute.id,
        instituteName: institute.name,
        place: institute.place,
        name,
        role: (expert.title || "").trim(),
        focus: (expert.focus || "").trim(),
        profileHref: expert.profileHref,
        patents,
        papers: papersFor(expert, scout, filings, now),
      });
    }
  }

  out.sort((a, b) => {
    const ai = institutes.findIndex((row) => row.id === a.instituteId);
    const bi = institutes.findIndex((row) => row.id === b.instituteId);
    if (ai !== bi) return ai - bi;
    if (b.patents.length !== a.patents.length) return b.patents.length - a.patents.length;
    return a.name.localeCompare(b.name);
  });
  return out;
}

/** Pull scout people whose name is already on the modality list. */
export function collectScoutPeople(root: unknown, names: Set<string>): ModalityScoutPerson[] {
  const wanted = new Set([...names].map(normName));
  const merged = new Map<string, ModalityScoutPerson>();
  const stack: unknown[] = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (const item of node) stack.push(item);
      continue;
    }
    const rec = node as Record<string, unknown>;
    const name = typeof rec.name === "string" ? rec.name : "";
    const key = normName(name);
    const looksLikePerson =
      Array.isArray(rec.products) ||
      Array.isArray(rec.correspondingPapers) ||
      Array.isArray(rec.inventorPatents);
    if (key && wanted.has(key) && looksLikePerson) {
      const prev = merged.get(key);
      merged.set(
        key,
        scoutFor(name, [
          ...(prev ? [prev] : []),
          {
            name,
            products: rec.products as NextGenEvidenceProduct[],
            correspondingPapers: rec.correspondingPapers as NextGenEvidencePaper[],
            inventorPatents: rec.inventorPatents as NextGenEvidencePatent[],
          },
        ]) as ModalityScoutPerson,
      );
    }
    for (const value of Object.values(rec)) {
      if (value && typeof value === "object") stack.push(value);
    }
  }
  return [...merged.values()];
}
