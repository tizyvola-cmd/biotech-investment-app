/**
 * Next Gen Scout — priority flow:
 * 1) Top 6 / patent-cliff area & indication → reference institutes
 * 2) Institute → ranked researchers (h-index, pubs, patents), research lines, technologies
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import cliffRaw from "../sheet/patentCliffDataset.json";
import top5Raw from "../sheet/vi26Top5Dataset.json";
import scoutRaw from "../sheet/nextGenScoutDataset.json";
import foundersRaw from "../sheet/vi26FoundersDataset.json";
import {
  NEXT_GEN_AI_TOOL_COLOR,
  NEXT_GEN_AI_TOOL_LABEL,
  NEXT_GEN_MODALITY_COLOR,
  NEXT_GEN_MODALITY_LABEL,
  NEXT_GEN_PLATFORM_COLOR,
  NEXT_GEN_TARGET_COLOR,
  NEXT_GEN_TARGET_LABEL,
  ukItCountryChrome,
  type NextGenCliffAsset,
  type NextGenEvidencePaper,
  type NextGenEvidencePatent,
  type NextGenEvidencePerson,
  type NextGenEvidenceProduct,
  type NextGenModalityId,
  type NextGenPlatformEvidence,
  type NextGenPlatformId,
  type NextGenScoutDataset,
  type NextGenSupplyNode,
} from "../sheet/nextGenScoutMeta";
import type {
  PatentCliffDataset,
  PatentCliffProduct,
  PatentCliffVcArea,
} from "../sheet/patentCliffMeta";
import {
  clearNextGenScoutFocus,
  peekNextGenScoutFocus,
  resolveInstituteInSupply,
  type NextGenScoutFocus,
} from "../sheet/nextGenScoutFocus";
import {
  approachKindColor,
  approachKindLabel,
  approachKindReason,
  matterKindColor,
  matterKindLabel,
  classifyProductApproach,
  deepDiveMode,
  hasUnpublishedPatentSignal,
  isRecentPublicPatent,
  personFitsLaneDesk,
  personHasAssetSignal,
  productTechnologyBlurb,
  productValueProposition,
  selectDeepDiveProducts,
  type LaneTopicContext,
} from "../sheet/nextGenAssetSignal";
import { DeskPageScroll } from "./DeskPageScroll";
import { ExpandableText, resolveFullerProse } from "./ExpandableText";

const SCOUT = scoutRaw as NextGenScoutDataset;
const CLIFF = cliffRaw as PatentCliffDataset;

/** Match patent-cliff marketed brands whose indication overlaps the product indication. */
function cliffAssetsForIndication(
  indication: string,
  cliff: PatentCliffDataset,
): NextGenCliffAsset[] {
  const ind = indication.toLowerCase().trim();
  if (ind.length < 4) return [];
  const tokens = ind
    .split(/[^a-z0-9]+/i)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t.length >= 5 &&
        !/^(disease|cancer|tumor|tumour|therapy|treatment|disorder|solid|human|indication|stated|paper|papers|available|patent|public|text|extracted|limited|otherwise)$/.test(
          t,
        ),
    );
  if (!tokens.length) return [];
  const scored: Array<{ score: number; row: PatentCliffProduct }> = [];
  for (const row of cliff.pr || []) {
    const hay = `${row.ind || ""} ${row.ta || ""} ${row.p || ""}`.toLowerCase();
    const score = tokens.reduce((n, t) => n + (hay.includes(t) ? 1 : 0), 0);
    if (score <= 0) continue;
    scored.push({ score, row });
  }
  scored.sort((a, b) => b.score - a.score || (a.row.ly ?? 9999) - (b.row.ly ?? 9999));
  const out: NextGenCliffAsset[] = [];
  const seen = new Set<string>();
  for (const { row } of scored) {
    const key = `${row.co}|${row.p}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const revSeries = (row.u || row.n || []).filter((x): x is number => typeof x === "number");
    const revenueUsdM = revSeries.length ? revSeries[revSeries.length - 1]! : null;
    out.push({
      brand: row.p,
      company: row.co,
      indication: row.ind,
      loeYear: row.ly,
      revenueUsdM,
      note: row.bk ? `LOE bucket ${row.bk}` : undefined,
    });
    if (out.length >= 6) break;
  }
  return out;
}

/** Open external refs even when the host webview blocks target=_blank. */
function ExternalRef({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={(e) => {
        e.stopPropagation();
        // Some embedded browsers ignore target=_blank — force a tab/window.
        if (href.startsWith("http://") || href.startsWith("https://")) {
          e.preventDefault();
          window.open(href, "_blank", "noopener,noreferrer");
        }
      }}
    >
      {children}
    </a>
  );
}

type Top5Challenger = {
  name: string;
  co: string;
  mech: string;
  threat: string;
  note: string;
};
type Top5Area = { k: string; bnLabel: string; challengers: Top5Challenger[] };

type FoundersStartup = {
  name: string;
  role?: string;
  href?: string;
  note?: string;
};
type FoundersExpert = {
  id: string;
  name: string;
  title: string;
  focus?: string;
  areas?: string[];
  hIndex: number | null;
  publications: number | null;
  patents: number | null;
  startups?: FoundersStartup[];
  achievements?: string[];
  recentPublications?: Array<{
    year?: number | null;
    title: string;
    venue?: string;
    href?: string;
  }>;
  /** Optional inventor filings / Google Patents portfolio row from founders desk. */
  patentList?: NextGenEvidencePatent[];
  profileHref?: string;
  pubmedHref?: string;
};

function langList(
  v: { en?: string[]; it?: string[] } | string[] | undefined,
  lang: "en" | "it",
): string[] {
  if (!v) return [];
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  const arr = (v[lang] || v.en || []) as string[];
  return arr.map((s) => String(s).trim()).filter(Boolean);
}
type FoundersInstitute = {
  id: string;
  name: string;
  country: "uk" | "it";
  city: string;
  excellence: Array<{ area: string; strength: string }>;
  experts: FoundersExpert[];
};

const TOP5_BY_K = new Map(
  ((top5Raw as { areas: Top5Area[] }).areas ?? []).map((a) => [a.k, a]),
);
const CLIFF_BY_K = new Map(CLIFF.vc.cl.map((a) => [a.k, a]));
const LANE_BY_ID = new Map(SCOUT.lanes.map((l) => [l.id, l]));
const FOUNDERS_BY_NAME = new Map(
  ((foundersRaw as { institutes: FoundersInstitute[] }).institutes ?? []).map((i) => [
    i.name,
    i,
  ]),
);

/** Cross-institute lookup — OpenAlex stubs often sit under a different supply node. */
const FOUNDERS_BY_PERSON = (() => {
  const m = new Map<string, FoundersExpert>();
  for (const inst of (foundersRaw as { institutes: FoundersInstitute[] }).institutes ?? []) {
    for (const e of inst.experts ?? []) {
      const key = e.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
      if (!key) continue;
      const prev = m.get(key);
      const score = (e.hIndex ?? 0) + (e.publications ?? 0) / 100;
      const prevScore = (prev?.hIndex ?? 0) + (prev?.publications ?? 0) / 100;
      if (!prev || score >= prevScore) m.set(key, { ...e, startups: e.startups ?? [] });
    }
  }
  return m;
})();

function resolveFoundersExpert(
  personName: string,
  local?: Map<string, FoundersExpert> | null,
): FoundersExpert | null {
  const key = personName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return local?.get(key) ?? FOUNDERS_BY_PERSON.get(key) ?? null;
}

/**
 * Build a deep-dive person payload from founders desk when Scout evidence
 * has no people[] row (Top 20 can still list them via patent count).
 */
function evidencePersonFromFounders(
  name: string,
  fe: FoundersExpert | null,
  role = "",
  focus = "",
): NextGenEvidencePerson {
  const recent = fe?.recentPublications ?? [];
  const yearMin = new Date().getFullYear() - 2;
  const correspondingPapers: NextGenEvidencePaper[] = recent
    .filter((p) => (p.title || "").trim())
    .filter((p) => (p.year ?? 0) >= yearMin)
    .map((p) => ({
      title: p.title,
      year: p.year ?? null,
      href: p.href,
      by: fe?.name ?? name,
      venue: p.venue,
    }));
  const products: NextGenEvidenceProduct[] = correspondingPapers.map((paper) => ({
    name: paper.title || "Research project",
    evidenceOrigin: "unpublished_project",
    sourcePatents: [],
    sourcePmids: paper.pmid ? [String(paper.pmid)] : [],
    sourcePaperTitles: paper.pmid ? [] : paper.title ? [paper.title] : [],
    indication: {
      en: fe?.focus || focus || "",
      it: fe?.focus || focus || "",
    },
    technology: { en: "Academic / translational", it: "Accademico / traslazionale" },
    moa: { en: fe?.focus || focus || "", it: fe?.focus || focus || "" },
  }));
  const inventorPatents: NextGenEvidencePatent[] = (fe?.patentList ?? [])
    .filter((p) => (p.title || "").trim())
    .map((p) => ({
      ...p,
      by: fe?.name ?? name,
    }));
  const cvEn = [
    fe?.title || role,
    fe?.focus || focus,
    fe?.achievements?.slice(0, 2).join("; "),
  ]
    .filter(Boolean)
    .join(". ");
  return {
    name: fe?.name ?? name,
    role: fe?.title || role,
    focus: fe?.focus || focus,
    hIndex: fe?.hIndex ?? null,
    publications: fe?.publications ?? null,
    patents: fe?.patents ?? null,
    inventorPatents,
    correspondingPapers,
    products,
    startups: fe?.startups ?? [],
    achievements: fe?.achievements ?? [],
    cvSummary: cvEn
      ? { en: cvEn, it: cvEn }
      : undefined,
  };
}

function fmtBn(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return (v / 1000).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Some lane nodes (e.g. Alzheimer fillers) omit `platforms` — derive from evidence. */
function nodePlatforms(node: NextGenSupplyNode): NextGenPlatformId[] {
  if (Array.isArray(node.platforms) && node.platforms.length) return node.platforms;
  const fromEv = Object.keys(node.evidence ?? {}) as NextGenPlatformId[];
  return fromEv.filter(Boolean);
}

/** Cliff keys that are desk-only (no Patent Cliff row yet). */
const CLIFF_KEY_FALLBACK: Record<string, string> = {
  Alzheimer: "Neuroscience & Psychiatry",
};

function rankExperts(experts: FoundersExpert[]): FoundersExpert[] {
  return [...experts].sort((a, b) => {
    const ha = a.hIndex ?? -1;
    const hb = b.hIndex ?? -1;
    if (hb !== ha) return hb - ha;
    const pa = a.publications ?? -1;
    const pb = b.publications ?? -1;
    if (pb !== pa) return pb - pa;
    const pata = a.patents ?? -1;
    const patb = b.patents ?? -1;
    return patb - pata;
  });
}

/** People cited on this supply node, enriched with Founders CV metrics when available. */
function researchersForNode(
  node: NextGenSupplyNode,
  laneCtx?: LaneTopicContext | null,
): Array<{
  name: string;
  role: string;
  focus: string;
  platforms: NextGenPlatformId[];
  hIndex: number | null;
  publications: number | null;
  patents: number | null;
  profileHref?: string;
}> {
  const founders = FOUNDERS_BY_NAME.get(node.institute);
  const byNorm = new Map(
    (founders?.experts ?? []).map((e) => [normName(e.name), e]),
  );

  type Acc = {
    name: string;
    role: string;
    focus: string;
    platforms: Set<NextGenPlatformId>;
  };
  const fromEvidence = new Map<string, Acc>();

  const plats = nodePlatforms(node);
  for (const plat of plats) {
    const people = node.evidence?.[plat]?.people ?? [];
    for (const p of people) {
      const key = normName(p.name);
      const cur = fromEvidence.get(key);
      if (!cur) {
        fromEvidence.set(key, {
          name: p.name,
          role: p.role || "",
          focus: p.focus || "",
          platforms: new Set([plat]),
        });
      } else {
        cur.platforms.add(plat);
        if (!cur.role && p.role) cur.role = p.role;
        if (!cur.focus && p.focus) cur.focus = p.focus;
      }
    }
  }

  const rows: Array<{
    name: string;
    role: string;
    focus: string;
    platforms: NextGenPlatformId[];
    hIndex: number | null;
    publications: number | null;
    /** Numbered public filings when known; else desk estimate (screening only). */
    patents: number | null;
    /** True when `patents` is a founders desk estimate, not linked OPS filings. */
    patentsAreEstimate: boolean;
    profileHref?: string;
  }> = [];

  const linkedPatentCount = (person?: NextGenEvidencePerson | null, fe?: FoundersExpert | null) => {
    const recent = (p: NextGenEvidencePatent) =>
      p.title && !isPatentStub(p) && isRecentPublicPatent(p);
    const fromPerson = (person?.inventorPatents ?? []).filter(recent);
    if (fromPerson.length) return { n: fromPerson.length, estimate: false as const };
    const fromIndex = patentsForInventorName(person?.name || fe?.name || "").filter(recent);
    if (fromIndex.length) return { n: fromIndex.length, estimate: false as const };
    const fromFounders = (fe?.patentList ?? []).filter(
      (p) => p.title?.trim() && !isPatentStub(p) && isRecentPublicPatent(p),
    );
    if (fromFounders.length) return { n: fromFounders.length, estimate: false as const };
    const desk = fe?.patents ?? person?.patents ?? null;
    if (desk != null && desk > 0) return { n: desk, estimate: true as const };
    return { n: null, estimate: false as const };
  };

  // Evidence people with asset signal only (products / patents / disease-target papers)
  const personByNorm = new Map<string, NextGenEvidencePerson>();
  for (const plat of plats) {
    for (const p of node.evidence?.[plat]?.people ?? []) {
      const key = normName(p.name);
      if (!key) continue;
      const prev = personByNorm.get(key);
      if (!prev) personByNorm.set(key, p);
      else {
        // Prefer the copy that already has products / papers
        const score = (x: NextGenEvidencePerson) =>
          (x.products?.length ?? 0) * 10 +
          (x.correspondingPapers?.length ?? 0) +
          (x.inventorPatents?.length ?? 0);
        if (score(p) > score(prev)) personByNorm.set(key, p);
      }
    }
  }

  const used = new Set<string>();
  for (const [key, acc] of fromEvidence) {
    const fe = byNorm.get(key);
    const full = personByNorm.get(key);
    if (!full) continue;
    const foundersHint = fe
      ? { patents: fe.patents, recentPublications: fe.recentPublications }
      : null;
    const ok = laneCtx
      ? personFitsLaneDesk(full, laneCtx, foundersHint)
      : personHasAssetSignal(full, foundersHint);
    if (!ok) continue;
    used.add(key);
    const pat = linkedPatentCount(full, fe ?? null);
    rows.push({
      name: fe?.name ?? acc.name,
      role: fe?.title || acc.role,
      focus: fe?.focus || acc.focus,
      platforms: [...acc.platforms],
      hIndex: fe?.hIndex ?? null,
      publications: fe?.publications ?? null,
      patents: pat.n,
      patentsAreEstimate: pat.estimate,
      profileHref: fe?.profileHref,
    });
  }

  // Pad with founders when patents and/or recent high-IF papers + on-topic
  if (founders) {
    for (const fe of rankExperts(founders.experts)) {
      const key = normName(fe.name);
      if (used.has(key)) continue;
      const foundersHint = {
        patents: fe.patents,
        recentPublications: fe.recentPublications,
      };
      const stub = {
        name: fe.name,
        role: fe.title,
        focus: fe.focus || "",
      } as NextGenEvidencePerson;
      if (!personHasAssetSignal(stub, foundersHint)) continue;
      if (laneCtx && !personFitsLaneDesk(stub, laneCtx, foundersHint)) continue;
      const pat = linkedPatentCount(null, fe);
      rows.push({
        name: fe.name,
        role: fe.title,
        focus: fe.focus || "",
        platforms: [],
        hIndex: fe.hIndex,
        publications: fe.publications,
        patents: pat.n,
        patentsAreEstimate: pat.estimate,
        profileHref: fe.profileHref,
      });
    }
  }

  return rows.sort((a, b) => {
    const ha = a.hIndex ?? -1;
    const hb = b.hIndex ?? -1;
    if (hb !== ha) return hb - ha;
    const pa = a.publications ?? -1;
    const pb = b.publications ?? -1;
    if (pb !== pa) return pb - pa;
    return (b.patents ?? -1) - (a.patents ?? -1);
  });
}

function researchLinesForNode(node: NextGenSupplyNode, it: boolean): string[] {
  const founders = FOUNDERS_BY_NAME.get(node.institute);
  const lines: string[] = [];
  for (const g of node.groups ?? []) lines.push(g);
  for (const exc of founders?.excellence ?? []) {
    if (exc.strength) lines.push(exc.strength);
  }
  // Unique, keep order, cap
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lines) {
    const k = l.trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= 8) break;
  }
  if (!out.length) {
    out.push(
      it
        ? "Linee di ricerca da mappare su evidenze piattaforma."
        : "Research lines to map from platform evidence.",
    );
  }
  return out;
}

type TechTag = { label: string; color: string; stage?: string };
type TechTagGroup = { key: string; title: string; tags: TechTag[] };

/** Platforms / modality / targets / AI — shown on institute cards (not as page filters). */
function techTagGroupsForNode(
  node: NextGenSupplyNode,
  platLabel: Record<NextGenPlatformId, string>,
  lang: "en" | "it",
  it: boolean,
): TechTagGroup[] {
  const platforms: TechTag[] = nodePlatforms(node).map((p) => ({
    label: platLabel[p],
    color: NEXT_GEN_PLATFORM_COLOR[p],
    stage: node.evidence?.[p]?.stage?.label[lang] || undefined,
  }));
  const modalities: TechTag[] = (node.modalities ?? []).map((m) => ({
    label: NEXT_GEN_MODALITY_LABEL[m][lang],
    color: NEXT_GEN_MODALITY_COLOR[m],
  }));
  const targets: TechTag[] = (node.targets ?? []).map((t) => ({
    label: NEXT_GEN_TARGET_LABEL[t][lang],
    color: NEXT_GEN_TARGET_COLOR,
  }));
  const ai: TechTag[] = (node.aiTools ?? []).map((a) => ({
    label: NEXT_GEN_AI_TOOL_LABEL[a][lang],
    color: NEXT_GEN_AI_TOOL_COLOR[a],
  }));
  return [
    { key: "plat", title: it ? "Piattaforme" : "Platforms", tags: platforms },
    { key: "mod", title: "Modality", tags: modalities },
    { key: "tgt", title: "Targets", tags: targets },
    { key: "ai", title: "AI tools", tags: ai },
  ].filter((g) => g.tags.length > 0);
}

function technologiesForNode(
  node: NextGenSupplyNode,
  platLabel: Record<NextGenPlatformId, string>,
  lang: "en" | "it",
): TechTag[] {
  return techTagGroupsForNode(node, platLabel, lang, lang === "it").flatMap(
    (g) => g.tags,
  );
}

function kindLabel(kind: string, it: boolean): string {
  if (kind === "spinout") return it ? "Spin-out / venture" : "Spin-out / venture";
  if (kind === "patent") return it ? "Brevetti" : "Patents";
  if (kind === "tto") return "TTO";
  return it ? "Licenza / programma" : "License / programme";
}

function matchByAuthor(by: string | undefined, personName: string): boolean {
  if (!by) return false;
  return normName(by) === normName(personName) || normName(by).includes(normName(personName));
}

function pubmedHref(pmid: string | undefined, fallback?: string): string | undefined {
  if (fallback) return fallback;
  if (!pmid) return undefined;
  return `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
}

function patentMatchKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function isPatentStub(pat: NextGenEvidencePatent): boolean {
  return /google patents|espacenet search|inventor portfolio|filings reported/i.test(
    `${pat.title || ""} ${pat.note || ""} ${pat.number || ""}`,
  );
}

/** Cross-lane inventor filings index — fills stub-only person copies. */
const INVENTOR_PATENTS_BY_NAME: Map<string, NextGenEvidencePatent[]> = (() => {
  const by = new Map<string, NextGenEvidencePatent[]>();
  const seen = new Map<string, Set<string>>();
  const visit = (obj: unknown) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      obj.forEach(visit);
      return;
    }
    const rec = obj as Record<string, unknown>;
    const name = typeof rec.name === "string" ? rec.name : "";
    const patents = rec.inventorPatents;
    if (name && Array.isArray(patents) && typeof rec.role === "string") {
      const key = name.trim().toLowerCase();
      const list = by.get(key) ?? [];
      const keys = seen.get(key) ?? new Set<string>();
      for (const raw of patents) {
        const p = raw as NextGenEvidencePatent;
        if (!p?.title || isPatentStub(p)) continue;
        const k = `${(p.number || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}|${(p.title || "").toLowerCase()}`;
        if (keys.has(k)) continue;
        keys.add(k);
        list.push(p);
      }
      by.set(key, list);
      seen.set(key, keys);
    }
    Object.values(rec).forEach(visit);
  };
  visit(SCOUT);
  return by;
})();

function patentsForInventorName(name: string): NextGenEvidencePatent[] {
  return INVENTOR_PATENTS_BY_NAME.get(name.trim().toLowerCase()) ?? [];
}

/** Working Espacenet inventor search when we only have a desk stub. */
function espacenetInventorHref(personName: string): string {
  const q = encodeURIComponent(`inventor="${personName}"`);
  return `https://worldwide.espacenet.com/patent/search?q=${q}`;
}

/**
 * Patents for THIS product only.
 * Prefer explicit sourcePatents[]. Never dump the whole inventor portfolio
 * (that mixed TLR/CV filings onto a CRC nucleoside card).
 */
function resolveProductPatents(
  product: NextGenEvidenceProduct,
  inventorPatents: NextGenEvidencePatent[],
): NextGenEvidencePatent[] {
  const real = inventorPatents.filter((p) => p.title && !isPatentStub(p));
  if (!real.length) return [];

  // Explicit empty list = paper-only product (no covering patent linked yet).
  if (Array.isArray(product.sourcePatents) && product.sourcePatents.length === 0) {
    return [];
  }

  const cited = (product.sourcePatents ?? []).map(patentMatchKey).filter(Boolean);
  if (cited.length) {
    return real.filter((pat) => {
      const num = patentMatchKey(pat.number || "");
      const title = patentMatchKey(pat.title || "");
      return cited.some(
        (k) =>
          (num && (num.includes(k) || k.includes(num))) ||
          (title && (title.includes(k) || k.includes(title))),
      );
    });
  }

  // Strict fallback: product-name token (≥6 chars) must appear in patent title/abstract,
  // AND indication tokens must overlap (same therapeutic space).
  const nameTokens = (product.name || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 6);
  const indTokens = `${product.indication?.en || ""} ${product.indication?.it || ""}`
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t.length >= 5 &&
        !/^(disease|cancer|tumor|tumour|therapy|treatment|disorder|syndrome)$/.test(t),
    );
  if (!nameTokens.length) return [];
  return real
    .filter((pat) => {
      const hay =
        `${pat.title || ""} ${pat.abstract?.en || ""} ${pat.abstractSummary?.en || ""}`.toLowerCase();
      const nameHit = nameTokens.some((n) => hay.includes(n));
      if (!nameHit) return false;
      if (!indTokens.length) return true;
      return indTokens.some((t) => hay.includes(t));
    })
    .slice(0, 8);
}

const STAGE_PILL_COLOR: Record<string, string> = {
  discovery: "#64748b",
  preclinical: "#c98a0b",
  translational: "#0d9488",
  clinical: "#2f7d57",
  licensed: "#7c5cbf",
};

function stagePillColor(stageId?: string): string {
  if (!stageId) return "#64748b";
  const key = stageId.toLowerCase();
  for (const [k, c] of Object.entries(STAGE_PILL_COLOR)) {
    if (key.includes(k)) return c;
  }
  return "#64748b";
}

/** Infer a short modality label + color from product technology text. */
function modalityFromProduct(
  product: NextGenEvidenceProduct,
  lang: "en" | "it",
): { label: string; color: string } {
  const techField = product.technology;
  const techStr = `${techField?.en || ""} ${techField?.it || ""}`;
  const tech = `${techStr} ${product.name}`.toLowerCase();
  if (/\bfusion protein\b/i.test(tech)) {
    return {
      label: lang === "it" ? "Proteina di fusione" : "Fusion protein",
      color: "#7c5cbf",
    };
  }
  if (/\brecombinant\b/i.test(tech)) {
    return {
      label: lang === "it" ? "Proteina ricombinante" : "Recombinant protein",
      color: "#2a78d6",
    };
  }
  if (/\b(diagnostic assay|diagnosi|diagnostic method)\b/i.test(tech)) {
    return {
      label: lang === "it" ? "Saggio diagnostico" : "Diagnostic assay",
      color: "#475569",
    };
  }
  if (/\b(zebrafish|xenograft|xenotransplant|in vivo platform|in vivo model)\b/i.test(tech)) {
    return {
      label: lang === "it" ? "Piattaforma in vivo" : "In vivo platform",
      color: "#0d9488",
    };
  }
  if (/\b(computational|framework|software|algorithm|single-cell|lineage trac)\b/i.test(tech)) {
    return {
      label: lang === "it" ? "Software / analitica" : "Software / analytics",
      color: "#64748b",
    };
  }
  if (/\b(base edit|crispr|gene edit|high-throughput screen)\b/i.test(tech)) {
    return {
      label: lang === "it" ? "Gene editing / screen" : "Gene editing / screen",
      color: "#c2410c",
    };
  }
  const checks: Array<{ re: RegExp; id: NextGenModalityId }> = [
    { re: /\b(adc|conjugat|payload)\b/, id: "adc" },
    { re: /\b(bispecific|trispecific|tce|t[- ]cell engag)/, id: "bispecific" },
    { re: /\b(mab|antibody|nanobod|immunoglobulin|\bab\b)/, id: "mab" },
    { re: /\b(car-?t|cell therap|gene therap|aav|lentivir)/, id: "cell_gene" },
    { re: /\b(sirna|aso\b|antisense|oligonucleotide|rnai)\b/, id: "oligonucleotide" },
    { re: /\b(peptide|incretin|agonist peptide)\b/, id: "peptide" },
    { re: /\b(radioligand|radio[- ]?pharm|lutetium|actinium)\b/, id: "radioligand" },
    { re: /\b(small[- ]molecule|inhibitor|kinase|modulator|agonist|antagonist)\b/, id: "small_mol" },
  ];
  for (const { re, id } of checks) {
    if (re.test(tech)) {
      return { label: NEXT_GEN_MODALITY_LABEL[id][lang], color: NEXT_GEN_MODALITY_COLOR[id] };
    }
  }
  const raw = (techField?.[lang] || techField?.en || "").trim();
  if (!raw) {
    return {
      label: lang === "it" ? "Modality n/d" : "Modality n/a",
      color: "#475569",
    };
  }
  // Long technology blurbs belong in the Technology block — keep the pill short.
  if (raw.length > 56) {
    if (/\bgenetics?\b/i.test(raw)) {
      return {
        label: lang === "it" ? "Genetica / traslazionale" : "Genetics / translational",
        color: "#0d9488",
      };
    }
    if (/\bbiomarker|diagnostic|assay\b/i.test(raw)) {
      return {
        label: lang === "it" ? "Biomarker / diagnostica" : "Biomarker / diagnostics",
        color: "#475569",
      };
    }
    return {
      label: lang === "it" ? "Accademico / traslazionale" : "Academic / translational",
      color: "#475569",
    };
  }
  return { label: raw, color: "#475569" };
}

function Pill({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <span
      className="flex flex-col gap-0.5 rounded-md border px-2.5 py-2 min-w-0 h-full"
      style={{
        borderColor: `${color}55`,
        background: `${color}14`,
      }}
    >
      <span
        className="text-[9.5px] uppercase tracking-wide font-semibold leading-none shrink-0"
        style={{ color }}
      >
        {label}
      </span>
      <span className="text-[12px] font-semibold text-ink leading-snug whitespace-pre-wrap break-words">
        {value}
      </span>
    </span>
  );
}

function PatentLinkList({
  patents,
  emptyLabel,
}: {
  patents: NextGenEvidencePatent[];
  it?: boolean;
  emptyLabel: string;
}) {
  if (!patents.length) {
    return <p className="text-[11.5px] text-ink-muted m-0">{emptyLabel}</p>;
  }
  return (
    <ul className="m-0 p-0 list-none space-y-1.5">
      {patents.map((pat) => {
        const href =
          pat.publicationNumber
            ? `https://patents.google.com/patent/${encodeURIComponent(pat.publicationNumber)}/en`
            : pat.href && !/espacenet\.com\/patent\/search\?q=$/i.test(pat.href)
              ? pat.href
              : pat.number
                ? `https://patents.google.com/patent/${encodeURIComponent(pat.number)}/en`
                : undefined;
        return (
          <li
            key={`${pat.number ?? pat.href ?? pat.title}`}
            className="text-[12px] leading-snug"
          >
            {href ? (
              <ExternalRef
                href={href}
                className="text-[rgb(var(--accent))] hover:underline font-medium"
              >
                {pat.year ? `${pat.year} · ` : ""}
                {pat.title}
              </ExternalRef>
            ) : (
              <span className="text-ink font-medium">
                {pat.year ? `${pat.year} · ` : ""}
                {pat.title}
              </span>
            )}
            {pat.number && !isPatentStub(pat) ? (
              <span className="text-ink-muted text-[11px]"> · {pat.number}</span>
            ) : null}
            {pat.publicationNumber && pat.publicationNumber !== pat.number ? (
              <span className="text-ink-muted text-[11px]"> · {pat.publicationNumber}</span>
            ) : null}
            {pat.assignee ? (
              <div className="text-[10.5px] text-ink-muted mt-0.5">{pat.assignee}</div>
            ) : null}
            {pat.cpc && pat.cpc.length ? (
              <div className="text-[10.5px] text-ink-muted mt-0.5">
                CPC {pat.cpc.slice(0, 4).join(" · ")}
              </div>
            ) : null}
            {pat.note ? (
              <div className="text-[10.5px] text-ink-muted mt-0.5">{pat.note}</div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ProductCard({
  product,
  papers,
  patents,
  it,
  index,
  total,
}: {
  product: NextGenEvidenceProduct;
  papers: NextGenEvidencePaper[];
  patents: NextGenEvidencePatent[];
  it: boolean;
  index: number;
  total: number;
}) {
  const lang = it ? "it" : "en";
  const paperByPmid = new Map(
    papers
      .filter((p) => p.pmid)
      .map((p) => [String(p.pmid), p] as const),
  );
  const linkedPapers = (product.sourcePmids ?? []).map((id) => {
    const pmid = String(id);
    const hit = paperByPmid.get(pmid);
    return {
      pmid,
      title: hit?.title || `PMID ${pmid}`,
      year: hit?.year,
      href: pubmedHref(pmid, hit?.href),
      journal: hit?.journal,
    };
  });
  const titleKeys = (product.sourcePaperTitles ?? [])
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const titleMatched =
    titleKeys.length > 0
      ? papers.filter((p) => {
          const title = (p.title || "").trim().toLowerCase();
          return titleKeys.some((k) => title === k || title.includes(k) || k.includes(title));
        })
      : [];
  const shownPaperKeys = new Set(linkedPapers.map((p) => p.pmid));
  const extraFromTitles = titleMatched
    .filter((p) => !(p.pmid && shownPaperKeys.has(String(p.pmid))))
    .map((p) => ({
      key: `${p.pmid ?? p.href ?? p.title}`,
      title: p.title,
      year: p.year,
      href: pubmedHref(p.pmid, p.href),
      meta: p.pmid
        ? `PMID ${p.pmid}${p.journal ? ` · ${p.journal}` : ""}`
        : p.journal || "",
    }));
  const linkedPatents = resolveProductPatents(product, patents).filter(
    (p) => !isPatentStub(p),
  );
  const modality = modalityFromProduct(product, lang);
  const stageLabel =
    product.stage?.label[lang] ||
    product.stage?.label?.en ||
    (it ? "Stadio n/d" : "Stage n/a");
  const stageColor = stagePillColor(product.stage?.id || stageLabel);
  const langText = (v: unknown): string => {
    if (!v) return "";
    if (typeof v === "string") return v.trim();
    if (typeof v === "object" && v !== null) {
      const o = v as { en?: string; it?: string };
      return (o[lang] || o.en || "").trim();
    }
    return "";
  };
  const moa = langText(product.moa) || "—";
  const indication = langText(product.indication);
  const target = langText(product.targetProtein);
  const pathway = langText(product.pathway);
  const approach = classifyProductApproach(product);
  const approachColor = approachKindColor(approach);
  const approachWhy = approachKindReason(product, lang);
  const matter = product.matterKind;
  const matterColor = matter ? matterKindColor(matter) : approachColor;
  const vp = productValueProposition(product, lang);
  const stateOfArt = langText(product.stateOfArt);
  const techBlurb = productTechnologyBlurb(product, lang);
  const cliff = langText(product.cliffPosition);
  const composition = product.composition;
  const compositionDesc = langText(composition?.description);
  const abstractCandidates = [
    ...(product.sourcePmids ?? []).map((id) => {
      const hit = paperByPmid.get(String(id));
      return langText(hit?.abstract) || langText(hit?.abstractSummary);
    }),
    ...titleMatched.map(
      (p) => langText(p.abstract) || langText(p.abstractSummary),
    ),
    ...linkedPatents.map(
      (p) => langText(p.abstract) || langText(p.abstractSummary),
    ),
  ];
  const vpFull = resolveFullerProse(vp, abstractCandidates);
  const stateOfArtFull = resolveFullerProse(stateOfArt, abstractCandidates);
  const compositionFull = resolveFullerProse(compositionDesc, abstractCandidates);
  const cliffFull = resolveFullerProse(cliff, abstractCandidates);
  const techFull = resolveFullerProse(techBlurb, abstractCandidates);
  const patentEnHref = (() => {
    const pat = linkedPatents[0];
    if (pat?.publicationNumber) {
      return `https://patents.google.com/patent/${encodeURIComponent(pat.publicationNumber)}/en`;
    }
    if (pat?.number) {
      return `https://patents.google.com/patent/${encodeURIComponent(pat.number)}/en`;
    }
    const num = (product.sourcePatents ?? []).find(Boolean);
    return num
      ? `https://patents.google.com/patent/${encodeURIComponent(String(num))}/en`
      : undefined;
  })();
  const vpTitle = it ? "Caratteristica di innovazione" : "Innovation characteristic";
  const cliffRows: NextGenCliffAsset[] =
    product.cliffAssets && product.cliffAssets.length
      ? product.cliffAssets
      : cliffAssetsForIndication(indication, CLIFF);
  const paperRows = [
    ...linkedPapers.map((p) => ({
      key: p.pmid,
      title: p.title,
      year: p.year,
      href: p.href,
      meta: `PMID ${p.pmid}${p.journal ? ` · ${p.journal}` : ""}`,
    })),
    ...extraFromTitles,
  ];
  const isProject = product.evidenceOrigin === "unpublished_project";
  const noPaper =
    product.papersStatus === "none" || paperRows.length === 0;

  return (
    <article className="rounded-xl border-2 border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-3.5 py-3.5 flex flex-col gap-2.5 shadow-sm">
      <div className="rounded-md border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/8 px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-wide font-semibold text-ink-muted mb-1">
          {isProject
            ? it
              ? "Brevetto non ancora pubblico"
              : "Patent not yet public"
            : it
              ? "Brevetto di partenza"
              : "Starting patent"}
        </div>
        {isProject ? (
          <p className="text-[12px] text-ink m-0 leading-snug">
            {it
              ? "Il testo del brevetto non è pubblico (o è più vecchio di 5 anni). Il progetto sotto viene solo da paper degli ultimi 2 anni."
              : "The patent text is not public (or older than 5 years). The project below comes only from papers in the last 2 years."}
          </p>
        ) : linkedPatents.length ? (
          <PatentLinkList
            patents={linkedPatents}
            it={it}
            emptyLabel=""
          />
        ) : (
          <p className="text-[12px] text-ink m-0 leading-snug">
            {(product.sourcePatents ?? []).filter(Boolean).join(" · ") ||
              (it ? "Numero di pubblicazione non disponibile." : "Publication number unavailable.")}
          </p>
        )}
      </div>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wide text-ink-muted font-semibold m-0 mb-1">
            {isProject
              ? it
                ? `Progetto ${index} di ${total}`
                : `Project ${index} of ${total}`
              : it
                ? `Prodotto ${index} di ${total}`
                : `Product ${index} of ${total}`}
          </p>
          <h6 className="text-[15px] font-semibold m-0 text-ink leading-snug">
            {product.name}
          </h6>
        </div>
        <span
          className="inline-flex rounded-md px-2 py-1 text-[10.5px] font-semibold shrink-0"
          style={{ background: `${matterColor}22`, color: matterColor }}
          title={matter ? product.matterBasis || approachWhy : approachWhy}
        >
          {matter ? matterKindLabel(matter, lang) : approachKindLabel(approach, lang)}
        </span>
      </div>
      {product.matterBasis ? (
        <ExpandableText
          text={product.matterBasis}
          it={it}
          className="text-[12px] text-ink leading-snug"
        />
      ) : null}

      {compositionDesc ||
      composition?.chemicalFormula ||
      composition?.sequence ||
      composition?.vector ||
      composition?.chemicalName ? (
        <div className="text-[12px] leading-snug rounded-md border border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/25 px-2.5 py-2 flex flex-col gap-1">
          <div className="text-[10px] uppercase tracking-wide font-semibold text-ink-muted">
            {isProject
              ? it
                ? "Composizione descritta nel paper"
                : "Composition described in the paper"
              : matter === "repositioning"
                ? it
                  ? "Uso rivendicato"
                  : "Claimed use"
                : matter === "method"
                  ? it
                    ? "Metodo rivendicato"
                    : "Claimed method"
                  : it
                    ? "Cosa rivendica il brevetto"
                    : "What the patent claims"}
          </div>
          {compositionDesc ? (
            <ExpandableText
              text={compositionDesc}
              full={compositionFull}
              it={it}
              className="text-ink"
            />
          ) : null}
          {langText(composition?.chemicalName) ? (
            <div>
              <span className="text-ink-muted font-medium">
                {it ? "Nome chimico: " : "Chemical name: "}
              </span>
              <span className="text-ink">{langText(composition?.chemicalName)}</span>
            </div>
          ) : null}
          {composition?.chemicalFormula ? (
            <div>
              <span className="text-ink-muted font-medium">
                {it ? "Formula: " : "Formula: "}
              </span>
              <span className="text-ink font-mono text-[11.5px]">
                {composition.chemicalFormula}
              </span>
            </div>
          ) : null}
          {composition?.sequence ? (
            <div>
              <span className="text-ink-muted font-medium">
                {it ? "Sequenza: " : "Sequence: "}
              </span>
              <ExpandableText
                text={composition.sequence}
                it={it}
                className="text-ink font-mono text-[11px] break-all"
                previewChars={220}
              />
            </div>
          ) : null}
          {langText(composition?.vector) ? (
            <div>
              <span className="text-ink-muted font-medium">Vector: </span>
              <span className="text-ink">{langText(composition?.vector)}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {techBlurb ? (
        <div className="text-[12px] leading-snug rounded-md border border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/25 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wide font-semibold text-ink-muted mb-0.5">
            {it ? "Tecnologia / modality" : "Technology / modality"}
          </div>
          <ExpandableText
            text={techBlurb}
            full={techFull}
            it={it}
            className="text-ink"
            sourceHref={patentEnHref}
            title={it ? "Tecnologia / modality" : "Technology / modality"}
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
        <Pill label={it ? "Modality" : "Modality"} value={modality.label} color={modality.color} />
        <Pill label="MoA" value={moa} color="#7c5cbf" />
        <Pill label={it ? "Stadio" : "Stage"} value={stageLabel} color={stageColor} />
      </div>

      {(indication || target || pathway) && (
        <div className="flex flex-col gap-1 text-[12px] leading-snug rounded-md border border-[rgb(var(--border))]/40 px-2.5 py-2">
          {indication ? (
            <div>
              <span className="text-ink-muted font-medium">
                {matter
                  ? it
                    ? "Indicazioni dichiarate: "
                    : "Declared indications: "
                  : it
                    ? "Indicazione: "
                    : "Indication: "}
              </span>
              <span className="text-ink">{indication}</span>
            </div>
          ) : null}
          {target ? (
            <div>
              <span className="text-ink-muted font-medium">Target: </span>
              <span className="text-ink">{target}</span>
              {pathway ? <span className="text-ink-muted"> · {pathway}</span> : null}
            </div>
          ) : pathway ? (
            <div>
              <span className="text-ink-muted font-medium">Pathway: </span>
              <span className="text-ink">{pathway}</span>
            </div>
          ) : null}
        </div>
      )}

      {stateOfArt ? (
        <div className="text-[12px] leading-snug rounded-md border border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/25 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wide font-semibold text-ink-muted mb-0.5">
            {it ? "Come avanza lo stato dell'arte" : "How it advances the state of the art"}
          </div>
          <ExpandableText
            text={stateOfArt}
            full={stateOfArtFull}
            it={it}
            className="text-ink"
            sourceHref={patentEnHref}
            title={
              it
                ? "Come avanza lo stato dell'arte"
                : "How it advances the state of the art"
            }
          />
        </div>
      ) : null}

      {vp && vp !== stateOfArt ? (
        <div className="text-[12px] leading-snug rounded-md border border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/25 px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-wide font-semibold text-ink-muted mb-0.5">
            {vpTitle}
          </div>
          <ExpandableText
            text={vp}
            full={vpFull}
            it={it}
            className="text-ink"
            sourceHref={patentEnHref}
            title={vpTitle}
          />
        </div>
      ) : vp ? null : (
        <p className="text-[11px] text-ink-muted m-0 italic">
          {it
            ? "Value proposition: estrarre dall'abstract/claims del brevetto (o dal significance statement del paper) — non dai tag modality/MoA."
            : "Value proposition: extract from the patent abstract/claims (or paper significance statement) — not from modality/MoA tags."}
        </p>
      )}

      <div className="text-[12px] leading-snug rounded-md border border-[rgb(var(--accent))]/25 bg-[rgb(var(--accent))]/5 px-2.5 py-2 flex flex-col gap-1.5">
        <div className="text-[10px] uppercase tracking-wide font-semibold text-ink-muted">
          {it
            ? "Patent cliff — prodotti in indicazione che scadono"
            : "Patent cliff — products in indication going off exclusivity"}
        </div>
        {cliff ? (
          <ExpandableText
            text={cliff}
            full={cliffFull}
            it={it}
            className="text-ink"
          />
        ) : null}
        {cliffRows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="text-left text-ink-muted">
                  <th className="py-1 pr-2 font-semibold">{it ? "Brand" : "Brand"}</th>
                  <th className="py-1 pr-2 font-semibold">{it ? "Farma" : "Pharma"}</th>
                  <th className="py-1 pr-2 font-semibold">LOE</th>
                  <th className="py-1 font-semibold">
                    {it ? "Revenue a rischio" : "Revenue at risk"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {cliffRows.map((r) => (
                  <tr key={`${r.company}-${r.brand}`} className="border-t border-[rgb(var(--border))]/40">
                    <td className="py-1 pr-2 text-ink font-medium">{r.brand}</td>
                    <td className="py-1 pr-2 text-ink">{r.company}</td>
                    <td className="py-1 pr-2 text-ink tabular-nums">
                      {r.loeYear != null ? r.loeYear : it ? "n.d. / già generico" : "n/a / already generic"}
                    </td>
                    <td className="py-1 text-ink tabular-nums">
                      {r.revenueUsdM != null
                        ? `~$${Math.round(r.revenueUsdM).toLocaleString()}M`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !cliff ? (
          <p className="text-[11px] text-ink-muted m-0 italic">
            {it
              ? "Nessun brand LOE mappato per questa indicazione nel Patent Cliff desk — aggiungere cliffAssets o arricchire l'indicazione."
              : "No LOE brands mapped for this indication on the Patent Cliff desk — add cliffAssets or enrich the indication."}
          </p>
        ) : null}
      </div>

      <div className="border-t border-[rgb(var(--border))]/45 pt-2.5 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1">
            {isProject
            ? it
              ? "Paper degli ultimi 2 anni"
              : "Papers from the last 2 years"
            : it
              ? "Paper di questo prodotto · cross-check PubMed"
              : "Papers for this product · PubMed cross-check"}
            {!noPaper ? (
              <span className="normal-case font-medium text-ink tabular-nums ml-1">
                · {paperRows.length}
              </span>
            ) : null}
          </div>
          {!noPaper ? (
            <ul className="m-0 p-0 list-none space-y-1">
              {paperRows.map((p) => (
                <li key={p.key} className="text-[12px] leading-snug">
                  {p.href ? (
                    <ExternalRef
                      href={p.href}
                      className="text-[rgb(var(--accent))] hover:underline font-medium"
                    >
                      {p.year ? `${p.year} · ` : ""}
                      {p.title}
                    </ExternalRef>
                  ) : (
                    <span className="text-ink font-medium">
                      {p.year ? `${p.year} · ` : ""}
                      {p.title}
                    </span>
                  )}
                  {p.meta ? (
                    <span className="text-ink-muted text-[11px]"> · {p.meta}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-ink m-0">
              {it ? "Nessun paper trovato." : "No paper found."}
            </p>
          )}
        </div>

        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1">
            {it ? "Brevetti di questo prodotto" : "Patents for this product"}
            {linkedPatents.length ? (
              <span className="normal-case font-medium text-ink tabular-nums ml-1">
                · {linkedPatents.length}
              </span>
            ) : null}
          </div>
          <PatentLinkList
            patents={linkedPatents}
            it={it}
            emptyLabel={
              isProject
                ? it
                  ? "Brevetto non ancora pubblico: nessun numero di pubblicazione da collegare."
                  : "Patent not yet public: no publication number to link."
                : it
                  ? "Nessun brevetto di composizione collegato a questo prodotto."
                  : "No composition patent linked to this product."
            }
          />
        </div>
      </div>
    </article>
  );
}

function startupRoleLabel(role: string | undefined, it: boolean): string {
  const r = (role || "").toLowerCase();
  if (/founder|co-?founder|founding/.test(r)) {
    return it ? "Founder" : "Founder";
  }
  if (/board|sab|scientific/.test(r)) {
    return it ? "Scientific board" : "Scientific board";
  }
  if (/advisor|advisory/.test(r)) {
    return it ? "Advisor" : "Advisor";
  }
  if (/cso|cto|ceo|cmo/.test(r)) return role || (it ? "Ruolo" : "Role");
  return role?.trim() || (it ? "Affiliazione" : "Affiliation");
}

/**
 * Researcher deep dive — two visual boxes:
 * 1) CV / bio summary (metrics + startups)
 * 2) Products from papers/patents (modality · MoA · stage pills + refs)
 */
function ResearcherTechCard({
  person,
  platId,
  platName,
  platColor,
  platformIds,
  platLabel,
  papers,
  patents,
  foundersExpert,
  highlighted,
  it,
}: {
  person: NextGenEvidencePerson;
  platId: NextGenPlatformId;
  platName: string;
  platColor: string;
  /** All platforms this person is tagged on — show once, not one card per platform. */
  platformIds?: NextGenPlatformId[];
  platLabel?: Record<NextGenPlatformId, string>;
  papers: NextGenEvidencePaper[];
  patents: NextGenEvidencePatent[];
  foundersExpert?: FoundersExpert | null;
  highlighted?: boolean;
  it: boolean;
}) {
  const platformsShown = platformIds?.length ? platformIds : [platId];
  const lang = it ? "it" : "en";
  const cv =
    person.cvSummary?.[lang] ||
    `${person.role}${person.focus ? ` — ${person.focus}` : ""}`;

  const mergedFounders =
    foundersExpert ?? resolveFoundersExpert(person.name) ?? null;
  const inventorPatents = (() => {
    const fromPerson = person.inventorPatents ?? [];
    const fromIndex = patentsForInventorName(person.name);
    const fromEvidence = patents
      .filter((p) => matchByAuthor(p.by, person.name))
      .filter((p) => p.title && !isPatentStub(p));
    const fromFoundersReal = (mergedFounders?.patentList ?? []).filter(
      (p) => p.title?.trim() && !isPatentStub(p),
    );
    const mergedReal: NextGenEvidencePatent[] = [];
    const seen = new Set<string>();
    const push = (p: NextGenEvidencePatent) => {
      if (!p.title || isPatentStub(p)) return;
      const k = `${(p.number || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}|${p.title.toLowerCase()}`;
      if (seen.has(k)) return;
      seen.add(k);
      mergedReal.push(p);
    };
    fromPerson.forEach(push);
    fromIndex.forEach(push);
    fromEvidence.forEach(push);
    fromFoundersReal.forEach(push);
    if (mergedReal.length) return mergedReal;
    // Portfolio stubs — only as last resort, with a working Espacenet href.
    const stubs = [
      ...fromPerson.filter(isPatentStub),
      ...(mergedFounders?.patentList ?? []).filter((p) => p.title?.trim()),
    ].map((p) => ({
      ...p,
      href:
        p.href && !/espacenet\.com\/patent\/search\?q=$/i.test(p.href)
          ? p.href
          : espacenetInventorHref(person.name),
      note: p.note || "Espacenet inventor search (verify filings)",
    }));
    const stubSeen = new Set<string>();
    return stubs.filter((p) => {
      const k = `${p.href || ""}|${p.title || ""}`;
      if (stubSeen.has(k)) return false;
      stubSeen.add(k);
      return true;
    });
  })();
  const diveMode = deepDiveMode(person, inventorPatents);
  const products = selectDeepDiveProducts(person, inventorPatents);
  const corresponding = person.correspondingPapers?.length
    ? person.correspondingPapers
    : papers.filter((p) => matchByAuthor(p.by, person.name));

  const hIndex = mergedFounders?.hIndex ?? person.hIndex ?? null;
  const pubs =
    mergedFounders?.publications ??
    person.publications ??
    (person.correspondingPapers?.length
      ? person.correspondingPapers.length
      : null);
  const realPatents = inventorPatents.filter(
    (p) => !isPatentStub(p) && isRecentPublicPatent(p),
  );
  const realInventorCount = realPatents.length;
  const deskPatentCount = mergedFounders?.patents ?? person.patents ?? null;
  // Linked in-window filings only (≤5y) — never the desk "~25" estimate.
  const patentCount = realInventorCount > 0 ? realInventorCount : null;
  const startups = (
    mergedFounders?.startups ??
    person.startups ??
    []
  ).filter((s) => s.name?.trim());

  const hasRealPatents = realPatents.length > 0;
  const deskEstimateGap =
    !hasRealPatents && deskPatentCount != null && deskPatentCount > 0
      ? deskPatentCount
      : hasRealPatents && deskPatentCount != null && deskPatentCount > realInventorCount
        ? deskPatentCount
        : null;

  return (
    <article
      id={diveAnchorId(platId, person.name)}
      className={`rounded-xl border px-3.5 py-3.5 flex flex-col gap-4 scroll-mt-4 ${
        highlighted
          ? "border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/8 ring-2 ring-[rgb(var(--accent))]/25"
          : "border-[rgb(var(--border))]/70 bg-[rgb(var(--bg-deep))]/10"
      }`}
    >
      <section className="rounded-xl border border-[rgb(var(--border))]/70 border-l-4 border-l-[rgb(var(--accent))] bg-[rgb(var(--panel-lab-card-bg))] px-3.5 py-3.5 flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <p className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold m-0 mb-1">
              {it ? "A · Profilo ricercatore" : "A · Researcher profile"}
            </p>
            <h5 className="text-[16px] font-semibold m-0 text-ink leading-snug">
              {person.name}
            </h5>
            <div className="text-[12px] text-ink-muted mt-0.5">{person.role}</div>
            {person.email ? (
              <a
                href={`mailto:${person.email}`}
                className="inline-flex items-center gap-1 mt-1 text-[12px] font-medium text-[rgb(var(--accent))] hover:underline break-all"
              >
                {person.email}
              </a>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1 justify-end shrink-0 max-w-[14rem]">
            {platformsShown.map((pid) => {
              const label = platLabel?.[pid] ?? (pid === platId ? platName : pid);
              const color = NEXT_GEN_PLATFORM_COLOR[pid] ?? platColor;
              return (
                <span
                  key={pid}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-semibold"
                  style={{ background: `${color}22`, color }}
                  title={label}
                >
                  {label}
                </span>
              );
            })}
          </div>
        </div>

        <p className="text-[12.5px] text-ink m-0 leading-relaxed">{cv}</p>

        {(() => {
          const areas = [
            ...langList(person.focusAreas, lang),
            ...(mergedFounders?.areas ?? []),
            ...(person.focus
              ? person.focus.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
              : []),
            ...(mergedFounders?.focus
              ? mergedFounders.focus.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
              : []),
          ];
          const seen = new Set<string>();
          const uniq = areas.filter((a) => {
            const k = a.toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          if (!uniq.length) return null;
          return (
            <div>
              <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1">
                {it ? "Aree di interesse" : "Areas of interest"}
              </div>
              <div className="flex flex-wrap gap-1">
                {uniq.slice(0, 10).map((a) => (
                  <span
                    key={a}
                    className="inline-flex rounded-md border border-[rgb(var(--border))]/60 bg-[rgb(var(--bg-deep))]/30 px-2 py-0.5 text-[11px] text-ink"
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}

        {(() => {
          const ach = [
            ...langList(person.achievements, lang),
            ...(mergedFounders?.achievements ?? []),
          ];
          const seen = new Set<string>();
          const uniq = ach.filter((a) => {
            const k = a.toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          if (!uniq.length) return null;
          return (
            <div>
              <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1">
                {it ? "Achievements / perché conta" : "Achievements / why it matters"}
              </div>
              <ul className="m-0 p-0 list-none space-y-1">
                {uniq.slice(0, 6).map((a) => (
                  <li key={a} className="text-[12px] text-ink leading-snug">
                    · {a}
                  </li>
                ))}
              </ul>
            </div>
          );
        })()}

        <div className="flex flex-wrap gap-1.5">
          <Metric label="H-index" value={hIndex} />
          <Metric label={it ? "Pubs" : "Pubs"} value={pubs} />
          <Metric
            label={it ? "Brevetti linkati" : "Linked patents"}
            value={patentCount}
            hint={
              deskEstimateGap != null
              ? it
                ? `Stima desk ~${deskEstimateGap} — schede solo da filing pubblici ≤5 anni`
                : `Desk estimate ~${deskEstimateGap} — cards only from public filings ≤5 years`
                : undefined
            }
          />
          <Metric label={it ? "Start-up" : "Start-ups"} value={startups.length} />
          <Metric
            label={it ? "Schede prodotto" : "Product cards"}
            value={products.length || null}
            hint={
              it
                ? "1 scheda per brevetto pubblico (o progetto da paper recente)"
                : "1 card per public patent (or recent-paper project)"
            }
          />
        </div>
        {deskEstimateGap != null && !hasRealPatents ? (
          <p className="text-[11.5px] text-ink-muted m-0 leading-snug rounded-md border border-dashed border-[rgb(var(--border))] px-2.5 py-2">
            {it
              ? `Il desk stima ~${deskEstimateGap} brevetti, ma servono filing pubblici numerati degli ultimi 5 anni per le schede prodotto. Usa Espacenet/Google sotto, poi OPS enrichment.`
              : `Desk estimates ~${deskEstimateGap} patents, but product cards need numbered public filings from the last 5 years. Use Espacenet/Google below, then OPS enrichment.`}
          </p>
        ) : null}

        {startups.length ? (
          <div>
            <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1">
              {it
                ? "Associazioni start-up (founder / board / advisor)"
                : "Start-up associations (founder / board / advisor)"}
            </div>
            <ul className="m-0 p-0 list-none flex flex-col gap-1">
              {startups.map((s) => (
                <li
                  key={`${s.name}-${s.role ?? ""}`}
                  className="flex items-baseline gap-2 flex-wrap text-[12px] leading-snug"
                >
                  <span
                    className="inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0"
                    style={{
                      background: /founder/i.test(s.role || "") ? "#c2410c18" : "#2a78d618",
                      color: /founder/i.test(s.role || "") ? "#c2410c" : "#2a78d6",
                    }}
                  >
                    {startupRoleLabel(s.role, it)}
                  </span>
                  {s.href ? (
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[rgb(var(--accent))] hover:underline"
                    >
                      {s.name}
                    </a>
                  ) : (
                    <span className="font-medium text-ink">{s.name}</span>
                  )}
                  {s.note ? (
                    <span className="text-ink-muted text-[11px]">— {s.note}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[11.5px] text-ink-muted m-0">
            {it
              ? "Nessuna associazione start-up mappata nel desk."
              : "No start-up association mapped on the desk."}
          </p>
        )}

        <div className="border-t border-[rgb(var(--border))]/50 pt-2.5">
          <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1">
            {it ? "Portafoglio brevetti dell'inventore" : "Inventor patent portfolio"}
            <span className="normal-case font-medium text-ink tabular-nums ml-1">
              · {hasRealPatents ? realPatents.length : inventorPatents.length}
              {deskEstimateGap != null
                ? ` / ~${deskEstimateGap} ${it ? "(stima desk)" : "(desk estimate)"}`
                : ""}
            </span>
          </div>
          <PatentLinkList
            patents={hasRealPatents ? realPatents : inventorPatents}
            it={it}
            emptyLabel={
              it
                ? "Nessun brevetto con numero di pubblicazione collegato."
                : "No publication-number patents linked yet."
            }
          />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="px-0.5">
          <p className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold m-0 mb-0.5">
            {diveMode === "public_patent"
              ? it
                ? "B · Prodotti identificati dai brevetti pubblici"
                : "B · Products identified from public patents"
              : it
                ? "B · Progetti dai paper degli ultimi 2 anni"
                : "B · Projects from papers in the last 2 years"}
          </p>
          <p className="text-[12px] text-ink m-0 leading-snug">
            {diveMode === "public_patent"
              ? it
                ? "Ogni card parte da un brevetto pubblico ≤5 anni: prodotto, innovazione e indicazione. I paper compaiono solo se descrivono quel prodotto."
                : "Each card starts from a public patent ≤5 years old: product, innovation and indication. Papers appear only when they describe that product."
              : it
                ? "Nessun brevetto pubblico ≤5 anni: non si estrae un prodotto dal filing. Solo progetti da paper degli ultimi 2 anni."
                : "No public patent ≤5 years: no product from filing text. Only projects from papers in the last 2 years."}
          </p>
        </div>

        {products.length ? (
          <div className="flex flex-col gap-3">
            {products.map((prod, i) => (
              <ProductCard
                key={prod.name}
                product={prod}
                papers={corresponding}
                patents={inventorPatents}
                it={it}
                index={i + 1}
                total={products.length}
              />
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-ink-muted m-0 rounded-xl border border-dashed border-[rgb(var(--border))] px-3 py-5 text-center leading-relaxed">
            {diveMode === "public_patent"
              ? it
                ? "Nessun prodotto identificato nei brevetti pubblici di questo ricercatore."
                : "No product identified in this researcher's public patents."
              : hasUnpublishedPatentSignal(person)
                ? it
                  ? "Nessun brevetto pubblico ≤5 anni. Nessun progetto nei paper degli ultimi 2 anni."
                  : "No public patent ≤5 years. No project in papers from the last 2 years."
                : it
                  ? "Nessun brevetto pubblico ≤5 anni. Nessun progetto nei paper degli ultimi 2 anni."
                  : "No public patent ≤5 years. No project in papers from the last 2 years."}
          </p>
        )}
      </section>
    </article>
  );
}


function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | null;
  hint?: string;
}) {
  return (
    <span
      className="inline-flex flex-col items-center rounded-md border border-[rgb(var(--border))]/70 bg-[rgb(var(--bg-deep))]/35 px-2.5 py-1.5 min-w-[3.5rem]"
      title={hint}
    >
      <span className="text-[9.5px] uppercase tracking-wide text-ink-muted leading-none font-semibold">
        {label}
      </span>
      <span className="text-[15px] font-semibold tabular-nums text-ink leading-tight mt-1">
        {value == null ? "–" : value}
      </span>
    </span>
  );
}

type TechResearcherRow = {
  platformId: NextGenPlatformId;
  platformLabel: string;
  stage?: string;
  color: string;
  researcherName: string | null;
};

/** One row per technology: platform tag + lead researcher developing it. */
function techResearcherRows(
  node: NextGenSupplyNode,
  platLabel: Record<NextGenPlatformId, string>,
  lang: "en" | "it",
  laneCtx?: LaneTopicContext | null,
): TechResearcherRow[] {
  const ranked = researchersForNode(node, laneCtx);
  const hByName = new Map(ranked.map((r) => [normName(r.name), r.hIndex ?? -1]));
  const rows: TechResearcherRow[] = [];
  for (const p of nodePlatforms(node)) {
    const ev = node.evidence?.[p];
    const stage = ev?.stage?.label[lang];
    const color = NEXT_GEN_PLATFORM_COLOR[p];
    const people = ev?.people ?? [];
    let lead: string | null = null;
    if (people.length) {
      lead = [...people].sort(
        (a, b) =>
          (hByName.get(normName(b.name)) ?? -1) -
          (hByName.get(normName(a.name)) ?? -1),
      )[0]?.name ?? people[0].name;
    }
    rows.push({
      platformId: p,
      platformLabel: platLabel[p],
      stage,
      color,
      researcherName: lead,
    });
  }
  return rows;
}

function diveAnchorId(platformId: string, personName: string | null): string {
  const who = personName ? normName(personName).replace(/\s+/g, "-") : "platform";
  return `dive-${platformId}-${who}`;
}

function ThreatPill({ threat, it }: { threat: string; it: boolean }) {
  const t = threat.toLowerCase();
  const tone =
    t === "high"
      ? "bg-[#c2410c]/15 text-[#c2410c]"
      : t === "defence" || t === "defense"
        ? "bg-[#2f7d57]/15 text-[#2f7d57]"
        : "bg-[rgb(var(--border))]/60 text-ink-muted";
  const label =
    t === "high"
      ? it
        ? "Alta"
        : "High"
      : t === "medium"
        ? it
          ? "Media"
          : "Medium"
        : t === "defence" || t === "defense"
          ? it
            ? "Difesa"
            : "Defence"
          : threat;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-medium ${tone}`}>
      {label}
    </span>
  );
}

function InstituteCard({
  node,
  platLabel,
  laneCtx,
  it,
  selected,
  focusPlatformId,
  focusPerson,
  onOpenDeepDive,
}: {
  node: NextGenSupplyNode;
  platLabel: Record<NextGenPlatformId, string>;
  laneCtx: LaneTopicContext;
  it: boolean;
  selected: boolean;
  focusPlatformId?: NextGenPlatformId | null;
  focusPerson?: string | null;
  onOpenDeepDive: (platformId: NextGenPlatformId, researcherName: string | null) => void;
}) {
  const lang = it ? "it" : "en";
  const rows = useMemo(
    () => techResearcherRows(node, platLabel, lang, laneCtx),
    [node, platLabel, lang, laneCtx],
  );
  const focusNorm = focusPerson ? normName(focusPerson) : "";
  const chrome = ukItCountryChrome(node.country);

  return (
    <div
      className={`w-full rounded-lg border px-3.5 py-3 ${
        selected
          ? `border-[rgb(var(--accent))] ${chrome.headerOpen}`
          : chrome.card
      }`}
    >
      <div className="flex items-start justify-between gap-2 flex-wrap mb-2.5">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-ink leading-snug">
            {node.institute}
          </div>
          <div className="text-[11px] text-ink-muted mt-0.5">
            <span
              className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold uppercase tracking-wide ${chrome.badge}`}
            >
              {node.country === "uk" ? "United Kingdom" : "Italia"}
            </span>
          </div>
        </div>
        <span className="text-[11px] text-ink-muted shrink-0">
          {it ? "Tecnologia · ricercatore" : "Technology · researcher"}
        </span>
      </div>

      {rows.length ? (
        <ul className="m-0 p-0 list-none flex flex-col gap-1">
          {rows.map((row) => {
            const active =
              selected &&
              focusPlatformId === row.platformId &&
              (row.researcherName
                ? focusNorm === normName(row.researcherName)
                : !focusPerson);
            return (
              <li key={`${row.platformId}-${row.researcherName ?? "none"}`}>
                <button
                  type="button"
                  onClick={() => onOpenDeepDive(row.platformId, row.researcherName)}
                  className={`w-full text-left flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 transition-colors ${
                    active
                      ? "border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/12"
                      : "border-transparent hover:border-[rgb(var(--border))] hover:bg-[rgb(var(--bg-deep))]/25"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0 flex-wrap">
                    <i
                      className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: row.color }}
                    />
                    <span className="text-[12px] font-medium text-ink leading-snug">
                      {row.platformLabel}
                    </span>
                    {row.stage ? (
                      <span className="text-[10.5px] text-ink-muted">· {row.stage}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold text-[rgb(var(--accent))] leading-snug">
                    {row.researcherName ?? (it ? "—" : "—")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[12px] text-ink-muted m-0">
          {it ? "Nessuna tecnologia mappata." : "No technologies mapped."}
        </p>
      )}
    </div>
  );
}

function InstituteDetail({
  node,
  platLabel,
  indicationLabel,
  laneCtx,
  focusPlatformId,
  focusPerson,
  focusTick = 0,
  it,
}: {
  node: NextGenSupplyNode;
  platLabel: Record<NextGenPlatformId, string>;
  indicationLabel: string;
  laneCtx: LaneTopicContext;
  focusPlatformId?: NextGenPlatformId | null;
  focusPerson?: string | null;
  focusTick?: number;
  it: boolean;
}) {
  const lang = it ? "it" : "en";
  const detailRef = useRef<HTMLElement>(null);
  const researchers = useMemo(
    () => researchersForNode(node, laneCtx),
    [node, laneCtx],
  );
  const lines = useMemo(() => researchLinesForNode(node, it), [node, it]);
  const techOverview = useMemo(
    () => technologiesForNode(node, platLabel, lang),
    [node, platLabel, lang],
  );
  const founders = FOUNDERS_BY_NAME.get(node.institute);
  const foundersByName = useMemo(() => {
    const m = new Map<string, FoundersExpert>();
    for (const e of founders?.experts ?? []) m.set(normName(e.name), e);
    return m;
  }, [founders]);
  const platformDossiers = useMemo(() => {
    return nodePlatforms(node)
      .map((p) => ({ id: p, evidence: node.evidence?.[p] }))
      .filter((x): x is { id: NextGenPlatformId; evidence: NextGenPlatformEvidence } =>
        Boolean(x.evidence),
      );
  }, [node]);

  const TOP_N = 20;
  const topResearchers = useMemo(
    () => researchers.slice(0, TOP_N),
    [researchers],
  );
  const topPeopleNorm = useMemo(
    () => new Set(topResearchers.map((r) => normName(r.name))),
    [topResearchers],
  );

  /**
   * One dossier per researcher across all platforms (Dejana was cloned onto
   * protein_eng + multi_ab + ai_redesign → 3 identical cards).
   * Also cover Top-20 / focus people who only exist on the founders desk
   * (patent count in A, but no evidence.people row → empty B before).
   */
  const personDossiers = useMemo(() => {
    const focusNorm = focusPerson ? normName(focusPerson) : "";
    type Row = {
      key: string;
      person: NextGenEvidencePerson;
      platforms: NextGenPlatformId[];
      papers: NextGenEvidencePaper[];
      patents: NextGenEvidencePatent[];
      score: number;
    };
    const byName = new Map<string, Row>();
    const personScore = (p: NextGenEvidencePerson) =>
      selectDeepDiveProducts(p).length * 10 +
      (p.inventorPatents?.filter((x) => x.number && !/portfolio|espacenet|google patents/i.test(x.title || "")).length ?? 0) * 3 +
      (p.correspondingPapers?.length ?? 0) +
      ((p.cvSummary?.en || "").length > 120 ? 5 : 0);

    const mergeRow = (
      key: string,
      person: NextGenEvidencePerson,
      platformId: NextGenPlatformId | null,
      papers: NextGenEvidencePaper[],
      patents: NextGenEvidencePatent[],
    ) => {
      const score = personScore(person);
      const prev = byName.get(key);
      if (!prev) {
        byName.set(key, {
          key,
          person,
          platforms: platformId ? [platformId] : [],
          papers: [...papers],
          patents: [...patents],
          score,
        });
        return;
      }
      if (platformId && !prev.platforms.includes(platformId)) {
        prev.platforms.push(platformId);
      }
      if (score > prev.score) {
        prev.person = person;
        prev.score = score;
      }
      const paperKeys = new Set(
        prev.papers.map((p) => `${p.pmid || ""}|${(p.title || "").toLowerCase()}`),
      );
      for (const p of papers) {
        const k = `${p.pmid || ""}|${(p.title || "").toLowerCase()}`;
        if (paperKeys.has(k)) continue;
        paperKeys.add(k);
        prev.papers.push(p);
      }
      const patKeys = new Set(
        prev.patents.map(
          (p) =>
            `${(p.number || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}|${(p.title || "").toLowerCase()}`,
        ),
      );
      for (const p of patents) {
        const k = `${(p.number || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}|${(p.title || "").toLowerCase()}`;
        if (patKeys.has(k)) continue;
        patKeys.add(k);
        prev.patents.push(p);
      }
    };

    for (const { id, evidence } of platformDossiers) {
      for (const person of evidence.people ?? []) {
        const key = normName(person.name);
        if (!key) continue;
        // Keep Top-20 dossiers visible; focus only sorts/highlights (never blanks B).
        if (!topPeopleNorm.has(key) && key !== focusNorm) continue;
        mergeRow(key, person, id, evidence.papers ?? [], evidence.patents ?? []);
      }
    }

    const defaultPlat =
      (nodePlatforms(node)[0] as NextGenPlatformId | undefined) ??
      ("protein_eng" as NextGenPlatformId);

    const ensureDossier = (
      name: string,
      platforms: NextGenPlatformId[],
      role = "",
      focus = "",
    ) => {
      const key = normName(name);
      if (!key || byName.has(key)) return;
      const fe = foundersByName.get(key) ?? resolveFoundersExpert(name);
      const person = evidencePersonFromFounders(name, fe, role, focus);
      mergeRow(
        key,
        person,
        platforms[0] ?? defaultPlat,
        person.correspondingPapers ?? [],
        person.inventorPatents ?? [],
      );
      const row = byName.get(key);
      if (row) {
        for (const p of platforms) {
          if (!row.platforms.includes(p)) row.platforms.push(p);
        }
        if (!row.platforms.length) row.platforms.push(defaultPlat);
      }
    };

    for (const r of topResearchers) {
      ensureDossier(r.name, r.platforms, r.role, r.focus);
    }
    if (focusPerson) {
      ensureDossier(focusPerson, focusPlatformId ? [focusPlatformId] : []);
    }

    const rows = [...byName.values()];
    rows.sort((a, b) => {
      if (focusNorm && a.key === focusNorm) return -1;
      if (focusNorm && b.key === focusNorm) return 1;
      const ha = foundersByName.get(a.key)?.hIndex ?? a.person.hIndex ?? -1;
      const hb = foundersByName.get(b.key)?.hIndex ?? b.person.hIndex ?? -1;
      return hb - ha;
    });
    return rows;
  }, [
    platformDossiers,
    topPeopleNorm,
    topResearchers,
    focusPerson,
    focusPlatformId,
    foundersByName,
    node,
  ]);

  useEffect(() => {
    const scroll = () => {
      if (!focusPlatformId) {
        detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const id = diveAnchorId(focusPlatformId, focusPerson ?? null);
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const platEl = document.getElementById(diveAnchorId(focusPlatformId, null));
      (platEl ?? detailRef.current)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    };
    const t = window.setTimeout(scroll, 40);
    return () => window.clearTimeout(t);
  }, [node.institute, focusPlatformId, focusPerson, focusTick]);

  return (
    <section
      ref={detailRef}
      className="rounded-[10px] border border-[rgb(var(--accent))]/40 bg-[rgb(var(--panel-lab-card-bg))] p-4 flex flex-col gap-4"
    >
      <header>
        <p className="text-[11px] uppercase tracking-wide text-ink-muted m-0 mb-1">
          {it
            ? "Deep dive — tecnologia · ricercatore"
            : "Deep dive — technology · researcher"}
        </p>
        <h2 className="text-[18px] font-semibold m-0 text-ink">{node.institute}</h2>
        <p className="text-[12px] text-ink-muted mt-1 mb-0">
          {node.country === "uk" ? "UK" : "IT"}
          {founders?.city ? ` · ${founders.city}` : ""} · {researchers.length}{" "}
          {it ? "ricercatori mappati" : "researchers mapped"}
        </p>
        <p className="text-[13px] text-ink mt-2 mb-0 leading-relaxed">{node.why[lang]}</p>
      </header>

      {/* A — Top 20 researchers by profile */}
      <div>
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink m-0 mb-1">
          {it
            ? "A. Top 20 ricercatori (screening profilo)"
            : "A. Top 20 researchers (profile screening)"}
        </h3>
        <p className="text-[11.5px] text-ink-muted m-0 mb-2 leading-snug">
          {it
            ? "Selezione per h-index → papers → brevetti (fino a 20 per istituto). Su ciascuno: bio → prodotti in development (dettaglio + link papers/brevetti) → papers con abstract (prodotto anticipato) → brevetti."
            : "Only researchers with patents, products, or disease-target papers. Per person: bio → products → product/target papers only → patents."}
        </p>
        <div className="overflow-x-auto rounded-lg border border-[rgb(var(--border))]/70 mb-4">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-[rgb(var(--bg-deep))]/40">
                {(it
                  ? ["#", "Ricercatore", "Ruolo / focus", "H-idx", "Pubs", "Patents"]
                  : ["#", "Researcher", "Role / focus", "H-idx", "Pubs", "Patents"]
                ).map((h) => (
                  <th
                    key={h}
                    className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold px-2.5 py-2 border-b border-[rgb(var(--border))] text-left whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topResearchers.map((r, idx) => (
                <tr
                  key={r.name}
                  className="border-b border-[rgb(var(--border))]/40 align-top"
                >
                  <td className="px-2.5 py-2 tabular-nums text-ink-muted">{idx + 1}</td>
                  <td className="px-2.5 py-2">
                    {r.profileHref ? (
                      <a
                        href={r.profileHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[rgb(var(--accent))] hover:underline"
                      >
                        {r.name}
                      </a>
                    ) : (
                      <span className="font-semibold text-ink">{r.name}</span>
                    )}
                    {r.platforms.length ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {r.platforms.map((p) => (
                          <span
                            key={p}
                            className="text-[9.5px] rounded px-1 py-px text-white"
                            style={{ background: NEXT_GEN_PLATFORM_COLOR[p] }}
                          >
                            {platLabel[p]}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2 text-ink-muted leading-snug max-w-[36ch]">
                    <div className="text-ink text-[12px]">{r.role || "—"}</div>
                    {r.focus ? (
                      <div className="text-[11.5px] mt-0.5">{r.focus}</div>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2 tabular-nums font-semibold text-ink">
                    {r.hIndex ?? "–"}
                  </td>
                  <td className="px-2.5 py-2 tabular-nums text-ink">
                    {r.publications ?? "–"}
                  </td>
                  <td
                    className="px-2.5 py-2 tabular-nums text-ink"
                    title={
                      r.patentsAreEstimate
                        ? it
                          ? "Stima desk — non ancora filing pubblici linkati (schede prodotto solo da numeri OPS)"
                          : "Desk estimate — no numbered public filings linked yet (product cards need OPS numbers)"
                        : undefined
                    }
                  >
                    {r.patents == null
                      ? "–"
                      : r.patentsAreEstimate
                        ? `~${r.patents}`
                        : r.patents}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!topResearchers.length ? (
          <p className="text-[13px] text-ink-muted m-0 mt-2">
            {it ? "Nessun ricercatore mappato." : "No researchers mapped."}
          </p>
        ) : null}
      </div>

      {/* B — Technology × researcher deep dives */}
      <div>
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink m-0 mb-1">
          {it
            ? "B. Deep dive — prodotti · papers · brevetti"
            : "B. Deep dive — products · papers · patents"}
        </h3>
        <p className="text-[11.5px] text-ink-muted m-0 mb-2.5 leading-snug">
          {it
            ? "Solo top 20. Una scheda = un brevetto pubblico ≤5 anni (OPS), altrimenti progetti da paper ≤2 anni. La stima desk (~N) non genera N schede."
            : "Top 20 only. One card = one public patent ≤5 years (OPS), else projects from papers ≤2 years. Desk estimate (~N) does not create N cards."}
        </p>
        {techOverview.length ? (
          <div className="flex flex-wrap gap-1 mb-3">
            {techOverview.map((t) => (
              <span
                key={`${t.label}-${t.stage ?? ""}`}
                className="inline-flex items-center gap-1 text-[10.5px] rounded-full border border-[rgb(var(--border))] px-2 py-0.5 text-ink"
                title={t.stage}
              >
                <i
                  className="inline-block w-1.5 h-1.5 rounded-full"
                  style={{ background: t.color }}
                />
                {t.label}
                {t.stage ? (
                  <span className="text-ink-muted">· {t.stage}</span>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
        <p className="text-[11.5px] text-ink-muted m-0 mb-2 leading-snug">
          {it
            ? "Un dossier per ricercatore (non ripetuto su ogni piattaforma). I tag tech in alto a destra elencano le piattaforme su cui è mappato."
            : "One dossier per researcher (not repeated on every platform). Tech tags top-right list the platforms they are mapped to."}
        </p>
        <div className="flex flex-col gap-3">
          {personDossiers.map((row) => {
            const primary =
              (focusPlatformId && row.platforms.includes(focusPlatformId)
                ? focusPlatformId
                : row.platforms[0]) ?? ("protein_eng" as NextGenPlatformId);
            return (
              <ResearcherTechCard
                key={row.key}
                person={row.person}
                platId={primary}
                platName={platLabel[primary]}
                platColor={NEXT_GEN_PLATFORM_COLOR[primary]}
                platformIds={row.platforms}
                platLabel={platLabel}
                papers={row.papers}
                patents={row.patents}
                foundersExpert={resolveFoundersExpert(row.person.name, foundersByName)}
                highlighted={Boolean(
                  focusPerson && normName(focusPerson) === row.key,
                )}
                it={it}
              />
            );
          })}
          {!personDossiers.length ? (
            <p className="text-[13px] text-ink-muted m-0 rounded-lg border border-dashed border-[rgb(var(--border))] px-3 py-4 text-center">
              {it
                ? "Nessun dossier ricercatore mappato per questo istituto su questa indicazione."
                : "No researcher dossiers mapped for this institute on this indication."}
            </p>
          ) : null}
        </div>
      </div>

      {/* C — Research lines */}
      <div className="rounded-lg border border-[rgb(var(--border))]/70 px-3.5 py-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-2">
          {it ? "C. Linee di ricerca" : "C. Research lines"}
        </h3>
        <ul className="m-0 p-0 list-none space-y-1.5">
          {lines.map((l) => (
            <li key={l} className="text-[12.5px] text-ink leading-snug">
              · {l}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function NextGenScoutPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  // Peek only — clear after apply in useEffect (Strict Mode safe).
  const seedFocus = peekNextGenScoutFocus();
  const skipLaneResetRef = useRef(Boolean(seedFocus?.laneId));
  const focusAppliedRef = useRef(false);

  const [laneId, setLaneId] = useState(() =>
    seedFocus?.laneId && LANE_BY_ID.has(seedFocus.laneId)
      ? seedFocus.laneId
      : (SCOUT.lanes[0]?.id ?? ""),
  );
  const [country, setCountry] = useState<"all" | "uk" | "it">("all");
  const [selectedInstitute, setSelectedInstitute] = useState<string | null>(null);
  const [focusPlatformId, setFocusPlatformId] = useState<NextGenPlatformId | null>(
    null,
  );
  const [focusPerson, setFocusPerson] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [indicationName, setIndicationName] = useState<string | null>(
    () => seedFocus?.indicationName ?? null,
  );

  const platLabel = useMemo(() => {
    const m = {} as Record<NextGenPlatformId, string>;
    for (const p of SCOUT.platforms) m[p.id] = p.label[lang];
    return m;
  }, [lang]);

  const lane = LANE_BY_ID.get(laneId) ?? SCOUT.lanes[0];
  const cliffKeyResolved = lane
    ? CLIFF_KEY_FALLBACK[lane.cliffKey] ?? lane.cliffKey
    : "";
  const cliff: PatentCliffVcArea | undefined = cliffKeyResolved
    ? CLIFF_BY_K.get(cliffKeyResolved)
    : undefined;
  const top5 = lane ? TOP5_BY_K.get(lane.top5Area) : undefined;

  const lanesRanked = useMemo(() => {
    return [...SCOUT.lanes].sort((a, b) => {
      const ka = CLIFF_KEY_FALLBACK[a.cliffKey] ?? a.cliffKey;
      const kb = CLIFF_KEY_FALLBACK[b.cliffKey] ?? b.cliffKey;
      const ra = CLIFF_BY_K.get(ka)?.risk ?? 0;
      const rb = CLIFF_BY_K.get(kb)?.risk ?? 0;
      return rb - ra;
    });
  }, []);

  const laneCtx: LaneTopicContext | null = useMemo(() => {
    if (!lane) return null;
    return {
      laneId: lane.id,
      top5Area: lane.top5Area,
      cliffKey: lane.cliffKey,
      labelEn: lane.label?.en,
      indicationName: indicationName ?? undefined,
    };
  }, [lane, indicationName]);

  const supply = useMemo(() => {
    if (!lane || !laneCtx) return [] as NextGenSupplyNode[];
    let rows = [...lane.supply];
    if (country !== "all") rows = rows.filter((r) => r.country === country);
    // Rank institutes by best on-topic researcher h-index
    return [...rows].sort((a, b) => {
      const ha = researchersForNode(a, laneCtx)[0]?.hIndex ?? -1;
      const hb = researchersForNode(b, laneCtx)[0]?.hIndex ?? -1;
      return hb - ha;
    });
  }, [lane, laneCtx, country]);

  const applyFocus = (focus: NextGenScoutFocus, rows: NextGenSupplyNode[]) => {
    if (focus.laneId && LANE_BY_ID.has(focus.laneId)) {
      setLaneId(focus.laneId);
    }
    if (focus.indicationName) setIndicationName(focus.indicationName);
    const resolved =
      resolveInstituteInSupply(focus.institute, rows) ??
      resolveInstituteInSupply(
        focus.institute,
        (LANE_BY_ID.get(focus.laneId)?.supply ?? []) as NextGenSupplyNode[],
      );
    if (resolved) setSelectedInstitute(resolved);
    else if (rows[0]) setSelectedInstitute(rows[0].institute);
    if (focus.platformId) setFocusPlatformId(focus.platformId);
    if (focus.person) setFocusPerson(focus.person);
    setFocusTick((n) => n + 1);
    focusAppliedRef.current = true;
    skipLaneResetRef.current = true;
  };

  // Apply desk → Scout handoff once supply for the seeded lane is ready.
  useEffect(() => {
    const pending = peekNextGenScoutFocus();
    if (!pending?.laneId) return;
    const targetLane = LANE_BY_ID.get(pending.laneId);
    if (!targetLane) {
      clearNextGenScoutFocus();
      return;
    }
    if (laneId !== pending.laneId) {
      setLaneId(pending.laneId);
      skipLaneResetRef.current = true;
      return;
    }
    applyFocus(pending, supply.length ? supply : targetLane.supply);
    // Delay clear so React Strict Mode remount can still peek the same focus.
    const t = window.setTimeout(() => clearNextGenScoutFocus(), 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply while pending stash exists
  }, [laneId, supply]);

  // Lane / country change: pick a default institute so deep dive is never empty.
  // Do not depend on `supply` identity — only laneId/country — so handoff isn't wiped.
  useEffect(() => {
    if (skipLaneResetRef.current) {
      skipLaneResetRef.current = false;
      return;
    }
    focusAppliedRef.current = false;
    const rows = (() => {
      if (!lane) return [] as NextGenSupplyNode[];
      let list = [...lane.supply];
      if (country !== "all") list = list.filter((r) => r.country === country);
      return list;
    })();
    setSelectedInstitute(rows[0]?.institute ?? null);
    setFocusPlatformId(null);
    setFocusPerson(null);
    setIndicationName(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: only lane/country
  }, [laneId, country]);

  // If handoff set an institute that isn't in the filtered supply, resolve it.
  useEffect(() => {
    if (!selectedInstitute || !supply.length) return;
    if (supply.some((n) => n.institute === selectedInstitute)) return;
    const resolved = resolveInstituteInSupply(selectedInstitute, supply);
    if (resolved) setSelectedInstitute(resolved);
  }, [selectedInstitute, supply]);

  const selectedNode = useMemo(
    () => supply.find((n) => n.institute === selectedInstitute) ?? null,
    [supply, selectedInstitute],
  );

  const challengers = top5?.challengers ?? [];

  return (
    <DeskPageScroll data-page="nextGenScout" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-5 py-5 pb-12 flex flex-col gap-4">
        <header>
          <h1 className="text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight m-0 text-ink">
            {SCOUT.title[lang]}
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] text-ink-muted max-w-[90ch] leading-relaxed">
            {SCOUT.lead[lang]}{" "}
            <span className="text-ink-muted/80">
              {it ? `Aggiornato ${SCOUT.asof}.` : `As of ${SCOUT.asof}.`}
            </span>
          </p>

          {/* Priority legend */}
          <ol className="mt-3 mb-0 flex flex-wrap gap-2 list-none p-0">
            {[
              it
                ? "1 · Area / indicazione (Top 6 cliff)"
                : "1 · Area / indication (Top 6 cliff)",
              it
                ? "2 · Istituti di riferimento"
                : "2 · Reference institutes",
              it
                ? "3 · Ricercatori · linee · tecnologie"
                : "3 · Researchers · lines · technologies",
            ].map((step, i) => (
              <li
                key={step}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wide ${
                  i === 0
                    ? "border-[rgb(var(--accent))]/40 bg-[rgb(var(--accent))]/10 text-ink"
                    : "border-[rgb(var(--border))] text-ink-muted"
                }`}
              >
                {step}
              </li>
            ))}
          </ol>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(230px,260px)_1fr] gap-4 items-start">
          {/* Step 1 — Area / indication */}
          <aside className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-3 flex flex-col gap-1.5 lg:sticky lg:top-2 lg:max-h-[calc(100vh-5rem)] min-h-0">
            <h2 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 px-1.5 mb-1 shrink-0">
              {it ? "1. Area / indicazione Top 6" : "1. Top 6 area / indication"}
            </h2>
            <div className="flex flex-col gap-1 overflow-y-auto overscroll-contain min-h-0 pr-0.5">
              {lanesRanked.map((l) => {
                const ck = CLIFF_KEY_FALLBACK[l.cliffKey] ?? l.cliffKey;
                const risk = CLIFF_BY_K.get(ck)?.risk ?? 0;
                const active = l.id === lane?.id;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setLaneId(l.id)}
                    className={`text-left rounded-md px-2.5 py-2 transition-colors ${
                      active
                        ? "bg-[rgb(var(--accent))] text-white"
                        : "hover:bg-[rgb(var(--bg-deep))]/50 text-ink"
                    }`}
                  >
                    <div className="text-[13px] font-semibold leading-snug">
                      {l.label[lang]}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 tabular-nums ${
                        active ? "text-white/80" : "text-ink-muted"
                      }`}
                    >
                      ${fmtBn(risk)}bn · Top6 {l.top5Area}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="flex flex-col gap-3.5 min-w-0">
            {/* Indication context — compact */}
            <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-3.5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <h2 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1">
                    {it
                      ? "Cosa scade · cosa cerca la pharma"
                      : "What expires · what pharma seeks"}
                  </h2>
                  <h3 className="text-[17px] font-semibold m-0 text-ink">
                    {lane?.label[lang]}
                  </h3>
                </div>
                {cliff ? (
                  <div className="text-right text-[12px] text-ink-muted">
                    <div>
                      <b className="text-ink font-mono tabular-nums">
                        ${fmtBn(cliff.risk)}bn
                      </b>{" "}
                      {it ? "a rischio 26–32" : "at risk 26–32"}
                    </div>
                    <div>
                      {cliff.bb} BB · {cliff.n} {it ? "farmaci" : "drugs"}
                    </div>
                  </div>
                ) : null}
              </div>
              {cliff ? (
                <p className="text-[13px] text-ink mt-2 mb-0 leading-relaxed">
                  <span className="text-ink-muted font-medium">
                    {it ? "Next-gen: " : "Next-gen: "}
                  </span>
                  {cliff.next}
                </p>
              ) : null}

              {challengers.length ? (
                <div className="mt-3 overflow-x-auto">
                  <div className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold mb-1.5">
                    {it
                      ? "Top 6 — chi attacca / approaching"
                      : "Top 6 — attackers / approaching"}
                  </div>
                  <table className="w-full border-collapse text-[12.5px]">
                    <thead>
                      <tr>
                        {(it
                          ? ["Prodotto", "Azienda", "Meccanismo", "Threat"]
                          : ["Product", "Company", "Mechanism", "Threat"]
                        ).map((h) => (
                          <th
                            key={h}
                            className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold px-2 py-1.5 border-b border-[rgb(var(--border))] text-left whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {challengers.slice(0, 6).map((c) => (
                        <tr
                          key={`${c.co}-${c.name}`}
                          className="border-b border-[rgb(var(--border))]/40 align-top"
                        >
                          <td className="px-2 py-1.5 font-semibold text-ink">{c.name}</td>
                          <td className="px-2 py-1.5 text-ink-muted whitespace-nowrap">
                            {c.co}
                          </td>
                          <td className="px-2 py-1.5 text-[12px] text-ink">{c.mech}</td>
                          <td className="px-2 py-1.5">
                            <ThreatPill threat={c.threat} it={it} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>

            {/* Step 2 — Related institutes (with tech tags on each card) */}
            <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0">
                  {it
                    ? "2. Università / istituti correlati"
                    : "2. Related universities / institutes"}
                  <span className="ml-2 tabular-nums normal-case tracking-normal text-ink">
                    {supply.length}
                  </span>
                </h2>
                <div className="flex items-center gap-1.5">
                  {(["all", "uk", "it"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCountry(c)}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] border transition-colors ${
                        country === c
                          ? "border-[rgb(var(--accent))] bg-[rgb(var(--accent))] text-white"
                          : "border-[rgb(var(--border))] text-ink-muted hover:text-ink"
                      }`}
                    >
                      {c === "all" ? (it ? "Tutti" : "All") : c === "uk" ? "UK" : "IT"}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[12px] text-ink-muted m-0 leading-relaxed">
                {it
                  ? "Su ogni card: tecnologia sviluppata + ricercatore. Clicca su uno dei due per aprire il deep dive sotto."
                  : "On each card: technology in development + researcher. Click either to open the deep dive below."}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {laneCtx
                  ? supply.map((node) => (
                      <InstituteCard
                        key={`${lane?.id}-${node.institute}`}
                        node={node}
                        platLabel={platLabel}
                        laneCtx={laneCtx}
                        it={it}
                        selected={selectedInstitute === node.institute}
                        focusPlatformId={
                          selectedInstitute === node.institute ? focusPlatformId : null
                        }
                        focusPerson={
                          selectedInstitute === node.institute ? focusPerson : null
                        }
                        onOpenDeepDive={(platformId, researcherName) => {
                          setSelectedInstitute(node.institute);
                          setFocusPlatformId(platformId);
                          setFocusPerson(researcherName);
                          setFocusTick((n) => n + 1);
                        }}
                      />
                    ))
                  : null}
              </div>
              {!supply.length ? (
                <p className="text-[13px] text-ink-muted m-0 text-center py-6">
                  {it
                    ? "Nessun istituto per questa indicazione / paese."
                    : "No institutes for this indication / country."}
                </p>
              ) : null}
            </section>

            {selectedNode && laneCtx ? (
              <InstituteDetail
                node={selectedNode}
                platLabel={platLabel}
                indicationLabel={lane?.label[lang] ?? ""}
                laneCtx={laneCtx}
                focusPlatformId={focusPlatformId}
                focusPerson={focusPerson}
                focusTick={focusTick}
                it={it}
              />
            ) : (
              <section className="rounded-[10px] border border-dashed border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-5 py-8 text-center">
                <h2 className="text-[15px] font-semibold m-0 text-ink">
                  {it
                    ? "Clicca una tecnologia o un ricercatore"
                    : "Click a technology or researcher"}
                </h2>
                <p className="text-[13px] text-ink-muted mt-2 mb-0 max-w-[52ch] mx-auto leading-relaxed">
                  {it
                    ? "Si apre qui il deep dive: MoA, pathway, VP, papers e brevetti del ricercatore sulla tecnologia scelta."
                    : "The deep dive opens here: MoA, pathway, VP, papers and patents for the researcher on the chosen technology."}
                </p>
              </section>
            )}
          </div>
        </div>

        <footer className="text-[12px] text-ink-muted max-w-[100ch] leading-relaxed">
          {SCOUT.disclaimer[lang]}
        </footer>
      </div>
    </DeskPageScroll>
  );
}
