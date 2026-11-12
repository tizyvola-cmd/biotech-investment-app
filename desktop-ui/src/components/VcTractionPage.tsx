/**
 * VC Traction — recent pharma/biotech M&A and partnerships.
 * Flags overlap with SuperNova patent-cliff clinical spaces.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  fetchVcTraction,
  refreshVcTraction,
  type VcTractionDeal,
  type VcTractionDealType,
  type VcTractionSnapshot,
} from "../api/supernova";
import { DeskPageScroll } from "./DeskPageScroll";
import {
  tractionStageBucketOf,
  VcTractionCharts,
  type TractionStageBucket,
} from "./VcTractionCharts";
import { VcTractionInterestPanel } from "./VcTractionInterestPanel";
import {
  dealMatchesInterestTheme,
  type InterestTheme,
} from "../sheet/tractionInterestMap";

const DEAL_TYPE_ORDER: VcTractionDealType[] = [
  "m_and_a",
  "partnership",
  "licensing",
  "option",
  "jv",
  "asset_purchase",
  "other",
];

const DEAL_TYPE_LABEL: Record<VcTractionDealType, { en: string; it: string }> = {
  m_and_a: { en: "M&A", it: "M&A" },
  partnership: { en: "Partnership", it: "Partnership" },
  licensing: { en: "Licensing", it: "Licensing" },
  option: { en: "Option", it: "Option" },
  jv: { en: "JV", it: "JV" },
  asset_purchase: { en: "Asset purchase", it: "Asset purchase" },
  other: { en: "Other", it: "Altro" },
};

const STAGE_LABEL: Record<string, { en: string; it: string }> = {
  discovery: { en: "Discovery", it: "Discovery" },
  preclinical: { en: "Preclinical", it: "Preclinico" },
  phase1: { en: "Phase 1", it: "Fase 1" },
  phase2: { en: "Phase 2", it: "Fase 2" },
  phase3: { en: "Phase 3", it: "Fase 3" },
  filed: { en: "Filed", it: "Filing" },
  approved: { en: "Approved", it: "Approvato" },
  commercial: { en: "Commercial", it: "Commerciale" },
  mixed: { en: "Mixed", it: "Misto" },
  unknown: { en: "n/a", it: "n.d." },
};

const STAGE_CODE_LABEL: Record<string, { en: string; it: string }> = {
  D: { en: "D · Discovery", it: "D · Discovery" },
  P: { en: "P · Preclinical", it: "P · Preclinico" },
  C: { en: "C · Clinical", it: "C · Clinica" },
  A: { en: "A · Approved", it: "A · Approvato" },
  "?": { en: "? · n/a", it: "? · n.d." },
};

const MODALITY_LABEL: Record<string, { en: string; it: string }> = {
  small_mol: { en: "Small mol", it: "Small mol" },
  peptide: { en: "Peptide", it: "Peptide" },
  antibody: { en: "Antibody", it: "Antibody" },
  adc: { en: "ADC", it: "ADC" },
  bispecific: { en: "Bispecific", it: "Bispecific" },
  cell_therapy: { en: "Cell therapy", it: "Cell therapy" },
  gene_therapy: { en: "Gene therapy", it: "Gene therapy" },
  rna: { en: "RNA", it: "RNA" },
  protac: { en: "PROTAC", it: "PROTAC" },
  degrader: { en: "Degrader", it: "Degrader" },
  radioligand: { en: "Radioligand", it: "Radioligand" },
  vaccine: { en: "Vaccine", it: "Vaccine" },
  platform: { en: "Platform", it: "Platform" },
  other: { en: "Other", it: "Altro" },
};

function fmtUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(n % 1e9 === 0 ? 0 : 1)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function fmtDate(iso: string | null | undefined, it: boolean): string {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(it ? "it-IT" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function parties(deal: VcTractionDeal): string {
  const bits = [deal.buyer, deal.target, deal.partner].filter(Boolean);
  return bits.join(" · ") || "—";
}

function modalityLabel(key: string, lang: "it" | "en"): string {
  return MODALITY_LABEL[key]?.[lang] || key;
}

/** Query aliases → modality keys. */
const MODALITY_ALIASES: Record<string, string> = {
  adc: "adc",
  adcs: "adc",
  antibody: "antibody",
  antibodies: "antibody",
  mab: "antibody",
  mabs: "antibody",
  "small mol": "small_mol",
  smallmol: "small_mol",
  "small molecule": "small_mol",
  "small molecules": "small_mol",
  peptide: "peptide",
  peptides: "peptide",
  bispecific: "bispecific",
  "cell therapy": "cell_therapy",
  car: "cell_therapy",
  "car-t": "cell_therapy",
  cart: "cell_therapy",
  "gene therapy": "gene_therapy",
  gene: "gene_therapy",
  rna: "rna",
  mrna: "rna",
  sirna: "rna",
  aso: "rna",
  protac: "protac",
  degrader: "degrader",
  radioligand: "radioligand",
  rlt: "radioligand",
  vaccine: "vaccine",
  platform: "platform",
};

/** Canonical biological target → aliases (normalized lowercase, no punctuation). */
const TARGET_CANON: Array<{ id: string; label: string; aliases: string[] }> = [
  { id: "pd-l1", label: "PD-L1", aliases: ["pdl1", "pd-l1", "pd_l1", "cd274"] },
  { id: "pd-1", label: "PD-1", aliases: ["pd1", "pd-1", "pd_1", "pd1checkpoint", "pd-1checkpoint"] },
  { id: "her2", label: "HER2", aliases: ["her2", "erbb2", "neu"] },
  { id: "trop2", label: "TROP2", aliases: ["trop2", "tacstd2"] },
  { id: "bcma", label: "BCMA", aliases: ["bcma", "tnfrsf17"] },
  { id: "egfr", label: "EGFR", aliases: ["egfr"] },
  { id: "braf", label: "BRAF", aliases: ["braf"] },
  { id: "mek", label: "MEK", aliases: ["mek", "map2k1", "map2k2"] },
  { id: "kras", label: "KRAS", aliases: ["kras", "krasg12c", "g12c"] },
  { id: "btk", label: "BTK", aliases: ["btk"] },
  { id: "psma", label: "PSMA", aliases: ["psma"] },
  { id: "fcrn", label: "FcRn", aliases: ["fcrn"] },
  { id: "glp-1", label: "GLP-1", aliases: ["glp1", "glp-1", "glp_1"] },
  { id: "gip", label: "GIP", aliases: ["gip"] },
  { id: "tl1a", label: "TL1A", aliases: ["tl1a"] },
  { id: "cgrp", label: "CGRP", aliases: ["cgrp"] },
  { id: "fgfr2b", label: "FGFR2b", aliases: ["fgfr2b", "fgfr2"] },
  { id: "frα", label: "FRα", aliases: ["fra", "frα", "folatereceptor", "folate receptor"] },
  { id: "baff", label: "BAFF", aliases: ["baff"] },
  { id: "ctla-4", label: "CTLA-4", aliases: ["ctla4", "ctla-4"] },
  { id: "smn1", label: "SMN1", aliases: ["smn1"] },
  { id: "ros1", label: "ROS1", aliases: ["ros1"] },
  { id: "ntrk", label: "NTRK", aliases: ["ntrk", "trk"] },
];

function normToken(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9αβγ]+/gi, "")
    .replace(/α/g, "a")
    .replace(/β/g, "b")
    .replace(/γ/g, "g");
}

function resolveTargetId(raw: string): string | null {
  const n = normToken(raw);
  if (!n || n.length < 2) return null;
  for (const t of TARGET_CANON) {
    if (t.aliases.some((a) => normToken(a) === n)) return t.id;
  }
  return null;
}

function targetLabel(id: string): string {
  return TARGET_CANON.find((t) => t.id === id)?.label || id.toUpperCase();
}

/** Whole-token match so "pd1" does not hit inside "pdl1". */
function textHasTargetId(text: string, targetId: string): boolean {
  const t = TARGET_CANON.find((x) => x.id === targetId);
  const aliases = t ? [t.id, t.label, ...t.aliases] : [targetId];
  const blob = String(text || "");
  for (const a of aliases) {
    const esc = String(a)
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/[-_\s]+/g, "[-_\\s]*");
    if (!esc) continue;
    if (new RegExp(`(^|[^A-Za-z0-9])${esc}(?=[^A-Za-z0-9]|$)`, "i").test(blob)) return true;
  }
  return false;
}

function dealHasTarget(deal: VcTractionDeal, targetId: string): boolean {
  const focus = [
    ...(deal.technologies || []),
    ...(deal.pipeline || []),
    deal.title,
    deal.description,
    ...(deal.indications || []),
  ]
    .filter(Boolean)
    .join(" ");
  return textHasTargetId(focus, targetId);
}

function dealHasModality(deal: VcTractionDeal, modId: string): boolean {
  const want = modId.toLowerCase();
  if ((deal.modality || []).some((m) => String(m).toLowerCase() === want)) return true;
  // Allow clear tech-token cues only (not the whole marketing description).
  const techBlob = [...(deal.technologies || []), ...(deal.pipeline || [])].join(" ");
  if (!techBlob.trim()) return false;
  const label = modalityLabel(modId, "en");
  for (const [alias, id] of Object.entries(MODALITY_ALIASES)) {
    if (id !== want) continue;
    const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s_-]*");
    if (new RegExp(`(^|[^A-Za-z0-9])${esc}(?=[^A-Za-z0-9]|$)`, "i").test(techBlob)) return true;
  }
  return new RegExp(
    `(^|[^A-Za-z0-9])${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^A-Za-z0-9]|$)`,
    "i",
  ).test(techBlob);
}

type SpaceQuery = {
  modalities: string[];
  targets: string[];
  free: string[];
  raw: string;
};

function parseSpaceQuery(space: string): SpaceQuery {
  const raw = space.trim();
  if (!raw) return { modalities: [], targets: [], free: [], raw: "" };
  // Split on spaces / + / , / & / "and" / "con"
  const parts = raw
    .split(/\s*(?:,|\+|\/|&|\band\b|\bcon\b|\be\b)\s*|\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const modalities: string[] = [];
  const targets: string[] = [];
  const free: string[] = [];
  for (const part of parts) {
    const low = part.toLowerCase().replace(/[_-]+/g, " ").trim();
    const compact = low.replace(/\s+/g, "");
    const mod =
      MODALITY_ALIASES[low] ||
      MODALITY_ALIASES[compact] ||
      (Object.prototype.hasOwnProperty.call(MODALITY_LABEL, compact) ? compact : null) ||
      (Object.prototype.hasOwnProperty.call(MODALITY_LABEL, low.replace(/\s+/g, "_"))
        ? low.replace(/\s+/g, "_")
        : null);
    if (mod) {
      if (!modalities.includes(mod)) modalities.push(mod);
      continue;
    }
    const tid = resolveTargetId(part) || resolveTargetId(compact);
    if (tid) {
      if (!targets.includes(tid)) targets.push(tid);
      continue;
    }
    // Multi-word alias miss: try "small mol" already handled; keep free text
    if (!free.includes(low)) free.push(low);
  }
  return { modalities, targets, free, raw };
}

/** Biological / MoA targets inferred from deal text (not M&A company target). */
function dealBioTargets(deal: VcTractionDeal): string[] {
  const found = new Set<string>();
  for (const t of TARGET_CANON) {
    if (dealHasTarget(deal, t.id)) found.add(t.id);
  }
  // Also pick uppercase-ish tech tokens that look like targets (TROP2, HER2, …)
  for (const tech of deal.technologies || []) {
    for (const tok of String(tech).split(/[^A-Za-z0-9αβγ+-]+/)) {
      const tid = resolveTargetId(tok);
      if (tid) found.add(tid);
      else if (/^[A-Z][A-Z0-9]{1,8}[0-9]?[a-z]?$/.test(tok) && tok.length >= 3 && tok.length <= 10) {
        found.add(tok.toLowerCase());
      }
    }
  }
  return [...found];
}

function dealSpaceHaystack(deal: VcTractionDeal, lang: "it" | "en"): string {
  const bits = [
    ...(deal.modality || []).flatMap((m) => [m, modalityLabel(m, lang)]),
    deal.therapeuticArea,
    ...(deal.indications || []),
    ...(deal.technologies || []),
    ...(deal.pipeline || []),
    deal.title,
    deal.description,
    deal.buyer,
    deal.partner,
    deal.target,
    ...dealBioTargets(deal).flatMap((t) => [t, targetLabel(t)]),
    ...(deal.patentCliff?.areas || []).flatMap((a) => [a.k, a.ta]),
  ];
  return bits.filter(Boolean).join(" ").toLowerCase();
}

function dealMatchesSpace(deal: VcTractionDeal, space: string, lang: "it" | "en"): boolean {
  const parsed = parseSpaceQuery(space);
  if (!parsed.raw) return true;

  for (const m of parsed.modalities) {
    if (!dealHasModality(deal, m)) return false;
  }
  for (const t of parsed.targets) {
    if (!dealHasTarget(deal, t)) return false;
  }
  if (parsed.free.length) {
    const hay = dealSpaceHaystack(deal, lang);
    const hayNorm = normToken(hay);
    for (const f of parsed.free) {
      if (!hay.includes(f) && !hayNorm.includes(normToken(f))) return false;
    }
  }
  return true;
}

function parseDealDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Monday 00:00 UTC of the ISO week containing `d`. */
function startOfIsoWeekUtc(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay(); // 0 Sun … 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  x.setUTCDate(x.getUTCDate() + diff);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

function endOfIsoWeekUtc(start: Date): Date {
  const x = new Date(start);
  x.setUTCDate(x.getUTCDate() + 6);
  x.setUTCHours(23, 59, 59, 999);
  return x;
}

function dealInRange(deal: VcTractionDeal, start: Date, end: Date): boolean {
  const d = parseDealDate(deal.date);
  if (!d) return false;
  const t = d.getTime();
  return t >= start.getTime() && t <= end.getTime();
}

/** UTC calendar date `months` before `d` (same day-of-month when possible). */
function monthsAgoUtc(d: Date, months: number): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCMonth(x.getUTCMonth() - months);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

function fmtWeekRange(start: Date, end: Date, it: boolean): string {
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  const loc = it ? "it-IT" : "en-GB";
  return `${start.toLocaleDateString(loc, opts)} – ${end.toLocaleDateString(loc, opts)}`;
}

function DealCard({ deal, it }: { deal: VcTractionDeal; it: boolean }) {
  const lang = it ? "it" : "en";
  const onCliff = Boolean(deal.patentCliff?.onCliff);
  const typeKey = (deal.dealType || "other") as VcTractionDealType;
  const typeLabel = DEAL_TYPE_LABEL[typeKey]?.[lang] || String(deal.dealType || "other");
  const stageKey = String(deal.stage || "unknown");
  const stageLabel = STAGE_LABEL[stageKey]?.[lang] || stageKey;
  const stageCode = String(deal.stageCode || "?");
  const codeLabel = STAGE_CODE_LABEL[stageCode]?.[lang] || `${stageCode} · ${stageLabel}`;
  return (
    <article
      className={`rounded-lg border bg-white px-4 py-3 shadow-sm ${
        onCliff ? "border-pink-300/80" : "border-black/10"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <Chip tone="deal">{typeLabel}</Chip>
            <Chip tone="stage">{codeLabel}</Chip>
            {(deal.modality || []).map((m) => (
              <Chip key={m}>{MODALITY_LABEL[m]?.[lang] || m}</Chip>
            ))}
            {dealBioTargets(deal).slice(0, 4).map((t) => (
              <Chip key={`t-${t}`}>{targetLabel(t)}</Chip>
            ))}
            {deal.therapeuticArea ? <Chip>{deal.therapeuticArea}</Chip> : null}
            {onCliff ? <Chip tone="cliff">Patent cliff</Chip> : null}
          </div>
          <h2 className="m-0 text-[15px] font-semibold leading-snug text-ink">{deal.title}</h2>
          <p className="mb-0 mt-1 text-[12px] text-ink-muted">
            {fmtDate(deal.date, it)} · {parties(deal)}
            {deal.upfrontUsd != null || deal.milestonesUsd != null ? (
              <>
                {" · "}
                Upfront {fmtUsd(deal.upfrontUsd)}
                {" / "}
                Milestones {fmtUsd(deal.milestonesUsd)}
                {deal.valueUsd != null ? ` · Σ ${fmtUsd(deal.valueUsd)}` : ""}
              </>
            ) : deal.valueUsd != null ? (
              <> · {fmtUsd(deal.valueUsd)}</>
            ) : null}
            {deal.valueNote ? ` (${deal.valueNote})` : ""}
          </p>
        </div>
      </div>

      {deal.description ? (
        <p className="mb-0 mt-2 text-[13px] leading-relaxed text-ink/90">{deal.description}</p>
      ) : null}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
            {it ? "Tecnologie" : "Technologies"}
          </div>
          <p className="mb-0 mt-0.5 text-[12px] text-ink">
            {(deal.technologies || []).join(" · ") || "—"}
          </p>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
            Pipeline
          </div>
          <p className="mb-0 mt-0.5 text-[12px] text-ink">
            {(deal.pipeline || []).join(" · ") || "—"}
          </p>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
            {it ? "Indicazioni" : "Indications"}
          </div>
          <p className="mb-0 mt-0.5 text-[12px] text-ink">
            {(deal.indications || []).join(" · ") || "—"}
          </p>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
            {it ? "Spazi patent cliff" : "Patent-cliff spaces"}
          </div>
          {onCliff ? (
            <ul className="mb-0 mt-0.5 list-none space-y-0.5 p-0 text-[12px] font-normal text-rose-800">
              {(deal.patentCliff?.areas || []).map((a) => (
                <li key={a.k}>
                  <span className="font-normal">{a.k}</span>
                  {a.ta ? <span className="text-ink-muted"> · {a.ta}</span> : null}
                  {a.risk != null ? (
                    <span className="text-ink-muted">
                      {" "}
                      · LOE risk ~${Math.round(Number(a.risk)).toLocaleString("en-US")}M
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-0 mt-0.5 text-[12px] text-ink-muted">
              {it ? "Nessuna sovrapposizione rilevata" : "No cliff overlap detected"}
            </p>
          )}
        </div>
      </div>

      {(deal.sources || []).length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {(deal.sources || []).map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-medium text-violet-700 underline-offset-2 hover:underline"
            >
              {s.title || s.url}
            </a>
          ))}
        </div>
      ) : null}
    </article>
  );
}

function Chip({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "cliff" | "deal" | "stage";
}) {
  const cls =
    tone === "cliff"
      ? "border-pink-300/80 bg-pink-50 font-normal text-rose-800"
      : tone === "deal"
        ? "border-violet-300/80 bg-violet-50 font-medium text-violet-950"
        : tone === "stage"
          ? "border-sky-300/70 bg-sky-50 font-medium text-sky-950"
          : "border-black/10 bg-black/[0.03] font-medium text-ink";
  return (
    <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] ${cls}`}>
      {children}
    </span>
  );
}

export function VcTractionPage({
  it = false,
  mode = "desk",
}: {
  it?: boolean;
  /** Sidebar tabs: News feed vs Traction interest map / desk. */
  mode?: "news" | "desk";
}) {
  const lang = it ? "it" : "en";
  const [data, setData] = useState<VcTractionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<"all" | VcTractionDealType>("all");
  const [cliffOnly, setCliffOnly] = useState(false);
  const [stageFilter, setStageFilter] = useState<TractionStageBucket[]>([]);
  /** Unified free-text search (modality / target / indication / company / tech). */
  const [search, setSearch] = useState("");
  const [modalityPick, setModalityPick] = useState("");
  const [targetPick, setTargetPick] = useState("");
  const [areaPick, setAreaPick] = useState("");
  /** BD interest-map chip → filters desk lists + charts below. */
  const [interestTheme, setInterestTheme] = useState<InterestTheme | null>(null);
  const focusYear = new Date().getFullYear();
  /** Default all years so the cliff-vs-unrelated year chart shows the full series. */
  const [yearFilter, setYearFilter] = useState<"all" | number>("all");
  /** News screen only: modality / target / indication query (independent of desk search). */
  const [newsSearch, setNewsSearch] = useState("");

  const selectCls =
    "min-w-[9.5rem] rounded-md border border-[rgb(var(--border))] bg-white px-2.5 py-2 text-[13px] font-normal text-ink outline-none ring-[rgb(var(--accent))]/30 focus:ring-2";

  const toggleStage = useCallback((stage: TractionStageBucket) => {
    setStageFilter((prev) =>
      prev.includes(stage) ? prev.filter((s) => s !== stage) : [...prev, stage],
    );
  }, []);

  const clearStages = useCallback(() => {
    setStageFilter([]);
    setCliffOnly(false);
  }, []);

  const load = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const snap = force ? await refreshVcTraction() : await fetchVcTraction();
      if (!snap?.ok && snap?.error) {
        setError(String(snap.error));
      }
      setData(snap);
    } catch (exc) {
      setError(exc instanceof Error ? exc.message : String(exc));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const deals = data?.deals ?? [];

  const yearScopedDeals = useMemo(() => {
    if (yearFilter === "all") return deals;
    return deals.filter((d) => (d.date || "").slice(0, 4) === String(yearFilter));
  }, [deals, yearFilter]);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: yearScopedDeals.length };
    for (const t of DEAL_TYPE_ORDER) counts[t] = 0;
    for (const d of yearScopedDeals) {
      const t = String(d.dealType || "other");
      counts[t] = (counts[t] || 0) + 1;
    }
    return counts;
  }, [yearScopedDeals]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    for (const d of deals) {
      const y = (d.date || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(Number(y));
    }
    years.add(focusYear);
    return [...years].sort((a, b) => b - a);
  }, [deals, focusYear]);

  const filterOptions = useMemo(() => {
    const modalityCounts = new Map<string, { label: string; n: number }>();
    const areaCounts = new Map<string, number>();
    const targetCounts = new Map<string, { label: string; n: number }>();
    for (const d of yearScopedDeals) {
      for (const m of d.modality || []) {
        const label = modalityLabel(m, lang);
        const prev = modalityCounts.get(m);
        modalityCounts.set(m, { label, n: (prev?.n || 0) + 1 });
      }
      const areas = new Set<string>();
      if (d.therapeuticArea) areas.add(d.therapeuticArea);
      for (const ind of d.indications || []) if (ind) areas.add(ind);
      for (const a of d.patentCliff?.areas || []) {
        const ta = a.ta || a.k.split("(")[0]!.trim();
        if (ta) areas.add(ta);
      }
      for (const a of areas) areaCounts.set(a, (areaCounts.get(a) || 0) + 1);
      for (const t of dealBioTargets(d)) {
        const label = targetLabel(t);
        const prev = targetCounts.get(t);
        targetCounts.set(t, { label, n: (prev?.n || 0) + 1 });
      }
    }
    return {
      modalities: [...modalityCounts.entries()]
        .map(([key, v]) => ({ key, label: v.label, n: v.n }))
        .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)),
      areas: [...areaCounts.entries()]
        .map(([label, n]) => ({ key: label, label, n }))
        .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)),
      targets: [...targetCounts.entries()]
        .map(([key, v]) => ({ key, label: v.label, n: v.n }))
        .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)),
    };
  }, [yearScopedDeals, lang]);

  const dealMatchesUnifiedSearch = useCallback(
    (d: VcTractionDeal, qRaw: string) => {
      const q = qRaw.trim();
      if (!q) return true;
      const parsed = parseSpaceQuery(q);
      // Known modality / target tokens → strict involvement only (no loose OR).
      if (parsed.modalities.length || parsed.targets.length) {
        return dealMatchesSpace(d, q, lang);
      }
      // Free-text company / tech / indication search.
      if (parsed.free.length) {
        return dealMatchesSpace(d, q, lang);
      }
      const hay = dealSpaceHaystack(d, lang);
      return hay.includes(q.toLowerCase());
    },
    [lang],
  );

  const dealMatchesDropdownPicks = useCallback(
    (d: VcTractionDeal) => {
      if (modalityPick && !dealHasModality(d, modalityPick)) return false;
      if (targetPick && !dealHasTarget(d, targetPick)) return false;
      if (areaPick) {
        const areas = new Set<string>();
        if (d.therapeuticArea) areas.add(d.therapeuticArea);
        for (const ind of d.indications || []) if (ind) areas.add(ind);
        for (const a of d.patentCliff?.areas || []) {
          const ta = a.ta || a.k.split("(")[0]!.trim();
          if (ta) areas.add(ta);
        }
        if (![...areas].some((a) => a.toLowerCase() === areaPick.toLowerCase())) return false;
      }
      return true;
    },
    [modalityPick, targetPick, areaPick],
  );

  const filtered = useMemo(() => {
    return deals.filter((d) => {
      if (yearFilter !== "all") {
        const y = (d.date || "").slice(0, 4);
        if (y !== String(yearFilter)) return false;
      }
      if (typeFilter !== "all" && d.dealType !== typeFilter) return false;
      if (cliffOnly && !d.patentCliff?.onCliff) return false;
      if (stageFilter.length > 0) {
        const bucket = tractionStageBucketOf(d);
        if (bucket === "unknown" || !stageFilter.includes(bucket)) return false;
      }
      if (interestTheme && !dealMatchesInterestTheme(d, interestTheme)) return false;
      if (!dealMatchesDropdownPicks(d)) return false;
      return dealMatchesUnifiedSearch(d, search);
    });
  }, [
    deals,
    yearFilter,
    typeFilter,
    cliffOnly,
    stageFilter,
    interestTheme,
    search,
    dealMatchesDropdownPicks,
    dealMatchesUnifiedSearch,
  ]);

  const cliffHits = useMemo(
    () => filtered.filter((d) => d.patentCliff?.onCliff).length,
    [filtered],
  );

  /** News tab: last 12 months from the full corpus (optional modality/target/indication search). */
  const newsRecentDeals = useMemo(() => {
    const end = new Date();
    const start = monthsAgoUtc(end, 12);
    return deals
      .filter((d) => dealInRange(d, start, end) && dealMatchesUnifiedSearch(d, newsSearch))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }, [deals, newsSearch, dealMatchesUnifiedSearch]);

  const spaceLabel = useMemo(() => {
    const bits = [
      interestTheme ? interestTheme.label : "",
      modalityPick ? modalityLabel(modalityPick, lang) : "",
      targetPick ? targetLabel(targetPick) : "",
      areaPick,
      search.trim(),
    ].filter(Boolean);
    return bits.length ? bits.join(" · ") : null;
  }, [interestTheme, modalityPick, targetPick, areaPick, search, lang]);

  const chartDeals = useMemo(
    () =>
      deals.filter((d) => {
        if (yearFilter !== "all" && (d.date || "").slice(0, 4) !== String(yearFilter)) return false;
        if (typeFilter !== "all" && d.dealType !== typeFilter) return false;
        if (interestTheme && !dealMatchesInterestTheme(d, interestTheme)) return false;
        if (!dealMatchesDropdownPicks(d)) return false;
        return dealMatchesUnifiedSearch(d, search);
      }),
    [
      deals,
      yearFilter,
      typeFilter,
      interestTheme,
      search,
      dealMatchesDropdownPicks,
      dealMatchesUnifiedSearch,
    ],
  );

  const weekBox = useMemo(() => {
    const weekStart = startOfIsoWeekUtc(new Date());
    const weekEnd = endOfIsoWeekUtc(weekStart);
    const list = deals
      .filter(
        (d) => dealInRange(d, weekStart, weekEnd) && dealMatchesUnifiedSearch(d, newsSearch),
      )
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const cliff = list.filter((d) => d.patentCliff?.onCliff).length;
    return { deals: list, weekStart, weekEnd, cliff };
  }, [deals, newsSearch, dealMatchesUnifiedSearch]);

  const newsQueryHint = useMemo(() => {
    const parsed = parseSpaceQuery(newsSearch);
    if (!parsed.raw) return null;
    const bits: string[] = [];
    for (const m of parsed.modalities) bits.push(modalityLabel(m, lang));
    for (const t of parsed.targets) bits.push(targetLabel(t));
    for (const f of parsed.free) bits.push(f);
    return bits.length ? bits.join(" · ") : parsed.raw;
  }, [newsSearch, lang]);

  return (
    <DeskPageScroll
      data-page={mode === "news" ? "vcNews" : "vcTraction"}
      className="bg-[rgb(var(--bg-deep))]"
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-5 pb-12 sm:px-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
              {mode === "news" ? "News" : "Traction"}
            </h1>
            <p className="mb-0 mt-1.5 max-w-[92ch] text-[13px] leading-relaxed text-ink-muted">
              {mode === "news"
                ? it
                  ? "Deal della settimana e ultimi 12 mesi (M&A, partnership, licensing…). Cerca per modality, target o indicazione."
                  : "This week’s deals and the last 12 months (M&A, partnerships, licensing…). Search by modality, target or indication."
                : it
                  ? `Focus ${focusYear}: cosa è stato acquisito (modality, area terapeutica, stadio), quanto pagato (upfront + milestones) e se l'area è in patent cliff. Aggiornamento automatico settimanale.`
                  : `Focus ${focusYear}: what was acquired (modality, therapeutic area, stage), total paid (upfront + milestones), and whether the space sits on a patent cliff. Automatic weekly refresh.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-ink-muted">
              {data?.updated_at
                ? `${it ? "Aggiornato" : "Updated"} ${fmtDate(data.updated_at, it)}${
                    data.cached ? ` · ${it ? "cache" : "cached"}` : ""
                  } · ${it ? "cadenza settimanale" : "weekly cadence"}`
                : it
                  ? "Cadenza settimanale"
                  : "Weekly cadence"}
            </span>
            <button
              type="button"
              className="rounded-md border border-black/15 bg-white px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-black/[0.03] disabled:opacity-50"
              disabled={loading || refreshing}
              onClick={() => void load(true)}
              title={
                it
                  ? "Forza un refresh immediato (di norma è settimanale)"
                  : "Force an immediate refresh (normally weekly)"
              }
            >
              {refreshing
                ? it
                  ? "Aggiorno…"
                  : "Refreshing…"
                : it
                  ? "Aggiorna ora"
                  : "Refresh now"}
            </button>
          </div>
        </header>

        {mode === "news" ? (
          <>
            <section className="rounded-lg border border-black/10 bg-white px-3 py-3 shadow-sm">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <label
                    className="m-0 text-[12px] font-semibold text-ink"
                    htmlFor="traction-news-search"
                  >
                    {it ? "Cerca nelle news" : "Search news"}
                  </label>
                  <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">
                    {it
                      ? "Modality (es. ADC, Bispecific), target (es. PD-L1, HER2) o indicazione (es. melanoma, NASH)."
                      : "Modality (e.g. ADC, Bispecific), target (e.g. PD-L1, HER2) or indication (e.g. melanoma, NASH)."}
                  </p>
                </div>
                {newsSearch.trim() ? (
                  <button
                    type="button"
                    className="rounded-md border border-black/15 bg-black/[0.03] px-2.5 py-1 text-[11px] font-normal text-ink hover:bg-black/[0.06]"
                    onClick={() => setNewsSearch("")}
                  >
                    {it ? "Pulisci" : "Clear"}
                  </button>
                ) : null}
              </div>
              <input
                id="traction-news-search"
                type="search"
                value={newsSearch}
                onChange={(e) => setNewsSearch(e.target.value)}
                placeholder={
                  it
                    ? "Es. Bispecific, ADC PD-L1, melanoma, GLP-1…"
                    : "E.g. Bispecific, ADC PD-L1, melanoma, GLP-1…"
                }
                className="mt-2 w-full rounded-md border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] px-3 py-2.5 text-[14px] font-normal text-ink outline-none ring-[rgb(var(--accent))]/30 placeholder:text-ink-muted focus:ring-2"
              />
              {newsQueryHint ? (
                <p className="mb-0 mt-2 text-[12px] text-ink-muted">
                  {it ? "Filtro attivo:" : "Active filter:"}{" "}
                  <span className="font-medium text-ink">{newsQueryHint}</span>
                  <span className="ml-1.5">
                    · {weekBox.deals.length + newsRecentDeals.length}{" "}
                    {it ? "risultati (settimana + 12 mesi)" : "hits (week + 12 months)"}
                  </span>
                </p>
              ) : null}
            </section>

            <section
              className="rounded-xl border border-sky-300/80 px-3 py-3 shadow-sm sm:px-4"
              style={{
                background:
                  "linear-gradient(135deg, #dbeafe 0%, #e0f2fe 38%, #fef3c7 72%, #fde68a 100%)",
              }}
            >
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="m-0 text-[15px] font-semibold text-slate-900">
                    {it ? "Deals della settimana" : "Deals of the week"}
                  </h2>
                  <p className="mb-0 mt-0.5 text-[12px] text-slate-700">
                    {fmtWeekRange(weekBox.weekStart, weekBox.weekEnd, it)}
                    {it ? " · settimana corrente" : " · current week"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-md border border-sky-400/70 bg-white/90 px-2 py-1 font-semibold text-sky-950">
                    {weekBox.deals.length} {it ? "deal" : "deals"}
                  </span>
                  <span className="rounded-md border border-amber-500/70 bg-amber-50 px-2 py-1 font-semibold text-amber-950">
                    Patent cliff · {weekBox.cliff}
                  </span>
                </div>
              </div>
              {weekBox.deals.length === 0 ? (
                <p className="mb-0 mt-3 text-[13px] font-medium text-slate-800">
                  {newsSearch.trim()
                    ? it
                      ? "Nessun deal questa settimana per questa ricerca."
                      : "No deals this week for this search."
                    : it
                      ? "Nessun deal in questa settimana."
                      : "No deals this week."}
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-2.5">
                  {weekBox.deals.map((deal) => (
                    <DealCard key={`week-${deal.id}`} deal={deal} it={it} />
                  ))}
                </div>
              )}
            </section>

            {loading && !data ? (
              <p className="text-[13px] text-ink-muted">
                {it ? "Carico traction…" : "Loading traction…"}
              </p>
            ) : null}
            {error ? (
              <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-900">
                {error}
              </p>
            ) : null}

            <div className="flex flex-col gap-2">
              <h2 className="m-0 text-[15px] font-semibold text-ink">
                {it ? "Deal recenti" : "Recent deals"}
                <span className="ml-2 text-[12px] font-normal text-ink-muted">
                  ({newsRecentDeals.length})
                </span>
              </h2>
              <p className="mb-0 text-[12px] text-ink-muted">
                {it ? "Ultimi 12 mesi." : "Last 12 months."}
                {newsQueryHint ? (
                  <span>
                    {" "}
                    · {it ? "filtrati per" : "filtered by"} {newsQueryHint}
                  </span>
                ) : null}
              </p>
            </div>

            <div className="flex flex-col gap-3">
              {newsRecentDeals.map((deal) => (
                <DealCard key={deal.id} deal={deal} it={it} />
              ))}
              {!loading && newsRecentDeals.length === 0 ? (
                <p className="text-[13px] text-ink-muted">
                  {newsSearch.trim()
                    ? it
                      ? "Nessun deal negli ultimi 12 mesi per questa ricerca."
                      : "No deals in the last 12 months for this search."
                    : it
                      ? "Nessun deal negli ultimi 12 mesi."
                      : "No deals in the last 12 months."}
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <>
            {deals.length > 0 ? (
              <VcTractionInterestPanel
                deals={deals}
                it={it}
                focusYear={focusYear}
                selectedTheme={interestTheme}
                onSelectTheme={(theme) => {
                  setInterestTheme(theme);
                  // Interest-map space owns the filter; clear competing desk picks.
                  setSearch("");
                  setModalityPick("");
                  setTargetPick("");
                  setAreaPick("");
                }}
              />
            ) : null}

            <section className="rounded-lg border border-black/10 bg-white px-3 py-3 shadow-sm">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <label className="m-0 text-[12px] font-semibold text-ink" htmlFor="traction-search">
                    {it ? "Cerca" : "Search"}
                  </label>
                  <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">
                    {it
                      ? "Cerca un target (es. PD-L1) o una modality (es. ADC): restano solo i deal che li coinvolgono. Oppure usa i menu Target / Modality."
                      : "Search a target (e.g. PD-L1) or modality (e.g. ADC): only matching deals remain. Or use the Target / Modality menus."}
                  </p>
                </div>
                {spaceLabel ? (
                  <button
                    type="button"
                    className="rounded-md border border-black/15 bg-black/[0.03] px-2.5 py-1 text-[11px] font-normal text-ink hover:bg-black/[0.06]"
                    onClick={() => {
                      setInterestTheme(null);
                      setSearch("");
                      setModalityPick("");
                      setTargetPick("");
                      setAreaPick("");
                    }}
                  >
                    {it ? "Pulisci filtri" : "Clear filters"}
                  </button>
                ) : null}
              </div>
              <input
                id="traction-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  it
                    ? "Es. ADC PD-L1, Pfizer, melanoma, antibody HER2…"
                    : "E.g. ADC PD-L1, Pfizer, melanoma, antibody HER2…"
                }
                className="mt-2 w-full rounded-md border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] px-3 py-2.5 text-[14px] font-normal text-ink outline-none ring-[rgb(var(--accent))]/30 placeholder:text-ink-muted focus:ring-2"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                <label className="flex min-w-[9.5rem] flex-col gap-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                  {it ? "Anno" : "Year"}
                  <select
                    className={selectCls}
                    value={yearFilter === "all" ? "all" : String(yearFilter)}
                    onChange={(e) => {
                      const v = e.target.value;
                      setYearFilter(v === "all" ? "all" : Number(v));
                    }}
                  >
                    <option value="all">{it ? "Tutti gli anni" : "All years"}</option>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[9.5rem] flex-col gap-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                  {it ? "Tipo deal" : "Deal type"}
                  <select
                    className={selectCls}
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as "all" | VcTractionDealType)}
                  >
                    <option value="all">
                      {it ? "Tutti i tipi" : "All types"} ({typeCounts.all || 0})
                    </option>
                    {DEAL_TYPE_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {DEAL_TYPE_LABEL[id][lang]} ({typeCounts[id] || 0})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[9.5rem] flex-col gap-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                  Modality
                  <select
                    className={selectCls}
                    value={modalityPick}
                    onChange={(e) => setModalityPick(e.target.value)}
                  >
                    <option value="">{it ? "Tutte" : "All"}</option>
                    {filterOptions.modalities.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label} ({m.n})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[9.5rem] flex-col gap-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                  Target
                  <select
                    className={selectCls}
                    value={targetPick}
                    onChange={(e) => setTargetPick(e.target.value)}
                  >
                    <option value="">{it ? "Tutti" : "All"}</option>
                    {filterOptions.targets.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label} ({t.n})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[11rem] flex-1 flex-col gap-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                  {it ? "Area / indicazione" : "Area / indication"}
                  <select
                    className={selectCls}
                    value={areaPick}
                    onChange={(e) => setAreaPick(e.target.value)}
                  >
                    <option value="">{it ? "Tutte" : "All"}</option>
                    {filterOptions.areas.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label} ({a.n})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-[9.5rem] flex-col gap-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                  Patent cliff
                  <select
                    className={selectCls}
                    value={cliffOnly ? "cliff" : "all"}
                    onChange={(e) => setCliffOnly(e.target.value === "cliff")}
                    style={cliffOnly ? { color: "#9f1239" } : undefined}
                  >
                    <option value="all">{it ? "Tutti" : "All"}</option>
                    <option value="cliff">
                      {it ? "Solo patent cliff" : "Patent cliff only"} ({cliffHits})
                    </option>
                  </select>
                </label>
              </div>
            </section>

            {loading && !data ? (
              <p className="text-[13px] text-ink-muted">
                {it ? "Carico traction…" : "Loading traction…"}
              </p>
            ) : null}
            {error ? (
              <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-900">
                {error}
              </p>
            ) : null}

            <div className="text-[12px] text-ink-muted">
              {it
                ? `${filtered.length} deal · fonte ${data?.source || "—"}`
                : `${filtered.length} deals · source ${data?.source || "—"}`}
              {spaceLabel
                ? it
                  ? ` · filtro «${spaceLabel}»`
                  : ` · filter “${spaceLabel}”`
                : ""}
              {data?.gemini && data.gemini.ok === false && data.gemini.error
                ? ` · Gemini: ${data.gemini.error}`
                : ""}
            </div>

            {filtered.length > 0 || stageFilter.length > 0 || cliffOnly ? (
              <VcTractionCharts
                deals={chartDeals}
                it={it}
                year={yearFilter === "all" ? "all" : yearFilter}
                spaceLabel={spaceLabel}
                focusModality={
                  interestTheme?.axis === "modality"
                    ? interestTheme.key
                    : modalityPick || null
                }
                focusArea={
                  interestTheme?.axis === "area"
                    ? interestTheme.label
                    : areaPick || null
                }
                stageFilter={stageFilter}
                onToggleStage={toggleStage}
                onClearStages={clearStages}
                cliffOnly={cliffOnly}
                onToggleCliff={() => setCliffOnly((v) => !v)}
              />
            ) : (
              <p className="rounded-md border border-black/10 bg-white px-3 py-4 text-[13px] text-ink-muted">
                {spaceLabel
                  ? it
                    ? `Nessun deal per «${spaceLabel}» con i filtri attuali.`
                    : `No deals for “${spaceLabel}” with the current filters.`
                  : it
                    ? "Nessun deal con i filtri attuali."
                    : "No deals with the current filters."}
              </p>
            )}
          </>
        )}
      </div>
    </DeskPageScroll>
  );
}
