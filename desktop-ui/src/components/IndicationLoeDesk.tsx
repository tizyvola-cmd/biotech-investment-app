/**
 * After clicking a Top-5 sunburst indication: LOE drugs (revenue, tech, eligibility,
 * efficacy, safety) → clinical/preclinical second-gen competitors → UK/IT institutes
 * and on-topic researchers for the same indication / target / technology.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import top5Raw from "../sheet/vi26Top5Dataset.json";
import detailsRaw from "../sheet/vi26Top5ProductDetails.json";
import indicationProductMapRaw from "../sheet/top5IndicationProductMap.json";
import indicationLaneMapRaw from "../sheet/top5IndicationLaneMap.json";
import treatmentShareRaw from "../sheet/top5IndicationTreatmentShare.json";
import indicationTargetMapRaw from "../sheet/top5IndicationTargetMap.json";
import scoutRaw from "../sheet/nextGenScoutDataset.json";
import foundersRaw from "../sheet/vi26FoundersDataset.json";
import {
  NEXT_GEN_PLATFORM_COLOR,
  ukItCountryChrome,
  type NextGenApproachKind,
  type NextGenPlatformId,
  type NextGenScoutDataset,
} from "../sheet/nextGenScoutMeta";
import {
  approachKindColor,
  approachKindLabel,
  classifyProductApproach,
  personFitsLaneDesk,
  productValueProposition,
  type LaneTopicContext,
} from "../sheet/nextGenAssetSignal";
import {
  resolveInstituteInSupply,
  stashNextGenScoutFocus,
} from "../sheet/nextGenScoutFocus";

type TargetStage = "discovery" | "in_vivo" | "clinical_human";
type TargetDeskLink = {
  name: string;
  institute: string;
  country?: string;
  openalexId?: string;
  focus?: string;
  works?: number;
};
type IndicationTarget = {
  id: string;
  name: string;
  pathway: string;
  stage: TargetStage;
  status: "used" | "in_development";
  note?: string;
  /** OpenAlex UK/IT literature synthesis for pipeline targets. */
  summary?: string;
  source?: string;
  keywords: string[];
  deskLinks?: TargetDeskLink[];
};
type TargetMapFile = {
  disclaimer: { en: string; it: string };
  stageLabels: Record<TargetStage, { en: string; it: string }>;
  byIndication: Record<string, { targets: IndicationTarget[] }>;
};

const TARGET_MAP = indicationTargetMapRaw as TargetMapFile;

type DeskDevStage = "discovery" | "preclinical" | "clinical";

type DeskPerson = {
  name: string;
  role: string;
  focus: string;
  hIndex: number | null;
  platformId: NextGenPlatformId;
  productNames: string[];
  topicBlob: string;
  /** Drug / platform modality shown in target pie panel. */
  modality: string;
  /** Normalised development stage for the pie panel. */
  devStage: DeskDevStage;
  /** Lead product / programme name for target list cards. */
  productName: string;
  moa: string;
  targetProtein: string;
  /** Count of inventor patents (real filings); null = unknown. */
  patentCount: number | null;
  /** Short patent titles for the card (max a few). */
  patentTitles: string[];
  /** Importance / value proposition of the lead product. */
  valueProposition: string;
  /** Approach vs SoC / market tech. */
  approachKind: NextGenApproachKind | null;
};

type TargetWithPeople = IndicationTarget & {
  links: { institute: string; country: string; person: DeskPerson }[];
  institutes: string[];
};

function mapToDeskStage(
  raw: string | null | undefined,
  fallback: TargetStage | DeskDevStage = "discovery",
): DeskDevStage {
  const s = (raw || fallback || "").toLowerCase();
  if (
    s.includes("clinical") ||
    s.includes("clinic") ||
    s.includes("phase") ||
    s === "licensed" ||
    s === "clinical_human"
  ) {
    return "clinical";
  }
  if (
    s.includes("preclinical") ||
    s.includes("pre-clinical") ||
    s.includes("in_vivo") ||
    s.includes("in vivo") ||
    s.includes("translational") ||
    s.includes("vivo")
  ) {
    return "preclinical";
  }
  return "discovery";
}

function deskStageLabel(stage: DeskDevStage, _it: boolean): string {
  if (stage === "clinical") return "Clinical";
  if (stage === "preclinical") return "Preclinical";
  return "Discovery";
}

function personMatchesTarget(blob: string, keywords: string[]): boolean {
  if (!blob || !keywords?.length) return false;
  const text = blob.toLowerCase();
  return keywords.some((k) => {
    const key = k.toLowerCase().trim();
    return key.length >= 3 && text.includes(key);
  });
}

type TreatmentSlice = {
  name: string;
  sharePct: number;
  relapse5yPct: number;
  modality?: string;
  moa?: string;
  target?: string;
  sideEffects?: string;
  patentExpiry?: string;
  indications?: string[];
  focal?: boolean;
};

type CompDeskRow = {
  name: string;
  co: string;
  phase: string;
  modality: string;
  moa: string;
  target: string;
  efficacy: string;
  safety: string;
  indications: string[];
  note: string;
};

type PhaseBucket = "ph3" | "ph2" | "ph1";
type TreatmentLandscape = {
  scope: string;
  relapseMetric: string;
  treatments: TreatmentSlice[];
};

const TREATMENT_SHARE = treatmentShareRaw as {
  disclaimer: { en: string; it: string };
  byIndication: Record<string, TreatmentLandscape>;
};

const PIE_COLORS = [
  "#1d4ed8",
  "#0f766e",
  "#b45309",
  "#7c3aed",
  "#be123c",
  "#475569",
  "#0369a1",
  "#a16207",
];

type Threat = string;
type Incumbent = {
  co: string;
  p: string;
  bn: string;
  expiry: string;
  ind: string;
  mech: string;
};
type Challenger = {
  name: string;
  co: string;
  mech: string;
  threat: Threat;
  note: string;
};
type Area = {
  k: string;
  incumbents: Incumbent[];
  challengers: Challenger[];
};
type IndicationDetail = {
  name: string;
  line: string;
  eligiblePct: string;
  efficacy: string;
  sideEffects: string;
};
type PipelineComp = {
  name: string;
  co: string;
  modality: string;
  moa: string;
  phase: string;
  note?: string;
};
type ProductDetail = {
  id: string;
  brand: string;
  inn: string;
  co: string;
  role: string;
  modality: string;
  moa: string;
  target: string;
  summary?: string;
  indications: IndicationDetail[];
  competitorsPh2: PipelineComp[];
  competitorsPh3: PipelineComp[];
};

function phaseBucket(phase: string): PhaseBucket {
  const p = phase.toLowerCase();
  if (/preclin|discovery/.test(p)) return "ph1";
  if (/ph\s*3|phase\s*3|approv|registrat/.test(p)) return "ph3";
  if (/ph\s*1\s*\/\s*2|ph1\/2|phase\s*1\/2/.test(p)) return "ph2";
  if (/ph\s*2|phase\s*2/.test(p)) return "ph2";
  if (/ph\s*1|phase\s*1/.test(p)) return "ph1";
  if (/clinical/.test(p)) return "ph3";
  return "ph3";
}

function indicationsFromDetail(detail: ProductDetail | null): string[] {
  return (detail?.indications ?? []).map((i) => i.name).filter(Boolean);
}

function efficacyFromDetail(detail: ProductDetail | null, fallback = ""): string {
  const bits = (detail?.indications ?? [])
    .map((i) => (i.efficacy ? `${i.name}: ${i.efficacy}` : ""))
    .filter(Boolean);
  return bits.length ? bits.join(" · ") : fallback;
}

function safetyFromDetail(detail: ProductDetail | null, fallback = ""): string {
  const bits = (detail?.indications ?? []).map((i) => i.sideEffects).filter(Boolean);
  const uniq = [...new Set(bits)];
  return uniq.length ? uniq.join(" · ") : fallback;
}

const D = top5Raw as { areas: Area[]; legend: { area: string; items: { name: string; bn: string }[] }[] };
const DETAILS = detailsRaw as {
  disclaimer: { en: string; it: string };
  byId: Record<string, ProductDetail>;
  nameToId: Record<string, string>;
};
const PRODUCT_MAP = indicationProductMapRaw as Record<
  string,
  { incumbents: string[]; challengers: string[] }
>;
const LANE_MAP = indicationLaneMapRaw as Record<string, string[]>;
const SCOUT = scoutRaw as NextGenScoutDataset;
const FOUNDERS = (
  foundersRaw as { institutes: { name: string; experts: { name: string; hIndex?: number | null; title?: string; focus?: string; patents?: number | null }[] }[] }
).institutes;
const FOUNDERS_BY = new Map(FOUNDERS.map((i) => [i.name, i]));

function langField(
  v: { en?: string; it?: string } | string | undefined,
  lang: "en" | "it",
): string {
  if (!v) return "";
  if (typeof v === "string") return v.trim();
  return (v[lang] || v.en || "").trim();
}

function modalityFromPerson(
  person: {
    products?: Array<{
      technology?: { en?: string; it?: string } | string;
      stage?: { id?: string; label?: { en?: string } };
    }>;
  },
  platformId: NextGenPlatformId,
  lang: "en" | "it",
  fallbackStage?: TargetStage,
): { modality: string; devStage: DeskDevStage } {
  const prod = person.products?.[0];
  const tech =
    typeof prod?.technology === "string"
      ? prod.technology
      : prod?.technology?.[lang] || prod?.technology?.en || "";
  const platLab =
    (SCOUT.platforms ?? []).find((p) => p.id === platformId)?.label?.[lang] ||
    (SCOUT.platforms ?? []).find((p) => p.id === platformId)?.label?.en ||
    "";
  const modality = tech.trim() || platLab || "Academic / translational";
  const stageId = prod?.stage?.id || prod?.stage?.label?.en || fallbackStage || "";
  return { modality, devStage: mapToDeskStage(stageId, fallbackStage) };
}

function productFieldsFromPerson(
  person: {
    products?: Array<{
      name?: string;
      moa?: { en?: string; it?: string } | string;
      targetProtein?: { en?: string; it?: string } | string;
      pathway?: { en?: string; it?: string } | string;
      technology?: { en?: string; it?: string } | string;
      indication?: { en?: string; it?: string } | string;
      biologicalProcess?: { en?: string; it?: string } | string;
      valueProposition?: { en?: string; it?: string } | string;
      approachKind?: NextGenApproachKind;
    }>;
    inventorPatents?: Array<{ title?: string; number?: string }>;
  },
  lang: "en" | "it",
  foundersPatents?: number | null,
): Pick<
  DeskPerson,
  | "productName"
  | "moa"
  | "targetProtein"
  | "patentCount"
  | "patentTitles"
  | "valueProposition"
  | "approachKind"
> {
  const prod = person.products?.[0];
  const productName = (prod?.name || "").trim();
  const moa = langField(prod?.moa, lang);
  const targetProtein =
    langField(prod?.targetProtein, lang) || langField(prod?.pathway, lang);
  const realPatents = (person.inventorPatents ?? []).filter((p) => {
    const title = p.title || "";
    if (/google patents inventor search/i.test(title)) return false;
    return Boolean(title || p.number);
  });
  const patentTitles = realPatents
    .slice(0, 2)
    .map((p) => (p.number ? `${p.number} · ${p.title || ""}` : p.title || "").trim())
    .filter(Boolean);
  let patentCount: number | null = null;
  if (realPatents.length > 0) patentCount = realPatents.length;
  else if (foundersPatents != null && foundersPatents > 0) patentCount = foundersPatents;
  else if (person.inventorPatents != null) patentCount = 0;

  let valueProposition = "";
  let approachKind: NextGenApproachKind | null = null;
  if (prod?.name) {
    const asProduct = prod as Parameters<typeof productValueProposition>[0];
    valueProposition = productValueProposition(asProduct, lang);
    approachKind = classifyProductApproach(asProduct);
  }

  return {
    productName,
    moa,
    targetProtein,
    patentCount,
    patentTitles,
    valueProposition,
    approachKind,
  };
}

function ResearcherAssetLines({
  person,
  fallbackTarget,
  it,
}: {
  person: DeskPerson;
  /** Pie / table target name when the person record has no product target yet. */
  fallbackTarget?: string;
  it: boolean;
}) {
  const product = person.productName || person.productNames[0] || "";
  const target = person.targetProtein || fallbackTarget || "";
  const moa = person.moa || "";
  const stage = deskStageLabel(person.devStage, it);
  const hasPatents = person.patentCount != null && person.patentCount > 0;
  const vp = (person.valueProposition || "").trim();
  const approach = person.approachKind;
  const lang = it ? "it" : "en";

  // Stage lives in the modality/stage pills above — do not repeat it here.
  void stage;
  return (
    <div className="mt-1.5 flex flex-col gap-0.5 text-[11px] leading-snug text-ink">
      <div className="min-w-0">
        <span className="font-semibold text-ink">
          {product || (it ? "Prodotto n/d" : "Product n/a")}
        </span>
        {target ? (
          <span className="text-ink-muted"> · {target}</span>
        ) : fallbackTarget ? (
          <span className="text-ink-muted"> · {fallbackTarget}</span>
        ) : null}
      </div>
      {approach ? (
        <div className="min-w-0">
          <span
            className="inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              background: `${approachKindColor(approach)}22`,
              color: approachKindColor(approach),
            }}
          >
            {approachKindLabel(approach, lang)}
          </span>
        </div>
      ) : null}
      {vp ? (
        <div className="min-w-0 text-ink-muted">
          <span className="font-semibold uppercase tracking-wide text-[9.5px] text-ink-muted/80">
            {it ? "Importance / VP " : "Importance / VP "}
          </span>
          {vp.length > 280 ? `${vp.slice(0, 277)}…` : vp}
        </div>
      ) : moa ? (
        <div className="min-w-0 text-ink-muted">
          <span className="font-semibold uppercase tracking-wide text-[9.5px] text-ink-muted/80">
            MoA{" "}
          </span>
          {moa.length > 220 ? `${moa.slice(0, 217)}…` : moa}
        </div>
      ) : null}
      <div className="min-w-0">
        <span className="font-semibold uppercase tracking-wide text-ink-muted text-[9.5px]">
          {it ? "Brevetti" : "Patents"}
          {hasPatents ? (
            <span className="normal-case font-medium text-ink tabular-nums">
              {" "}
              · {person.patentCount}
            </span>
          ) : null}
        </span>
        <div className="text-ink">
          {hasPatents ? (
            person.patentTitles.length ? (
              <span className="text-ink-muted">{person.patentTitles.join(" · ")}</span>
            ) : null
          ) : person.patentCount === 0 ? (
            <span className="text-ink-muted">{it ? "Nessuno mappato" : "None mapped"}</span>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
        </div>
      </div>
    </div>
  );
}

function lookupDetail(name: string): ProductDetail | null {
  const id = DETAILS.nameToId[name];
  return id ? DETAILS.byId[id] ?? null : null;
}

function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function TreatmentSharePie({
  landscape,
  it,
}: {
  landscape: TreatmentLandscape;
  it: boolean;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const chartData = landscape.treatments.map((t, i) => ({
    ...t,
    fill: PIE_COLORS[i % PIE_COLORS.length]!,
  }));

  return (
    <div className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-black/60 m-0">
            {it ? "Quota di trattamento · relapse a 5 anni" : "Treatment share · 5-year relapse"}
          </p>
          <p className="text-[11.5px] text-black/70 m-0 mt-0.5 leading-snug">{landscape.scope}</p>
        </div>
        <span className="text-[10.5px] text-black/55 shrink-0">{landscape.relapseMetric}</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,200px)_minmax(0,1fr)] gap-3 items-start mt-1">
        <div className="min-w-0 h-[200px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="sharePct"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={78}
                paddingAngle={1.4}
                onMouseEnter={(_, i) => setActiveIdx(i)}
                onMouseLeave={() => setActiveIdx(null)}
              >
                {chartData.map((entry, i) => (
                  <Cell
                    key={entry.name}
                    fill={entry.fill}
                    stroke="#fff"
                    strokeWidth={activeIdx === i ? 2 : 1}
                    opacity={activeIdx == null || activeIdx === i ? 1 : 0.5}
                  />
                ))}
              </Pie>
              <Tooltip
                formatter={(value: number, _name, item) => {
                  const p = item?.payload as TreatmentSlice | undefined;
                  const rel = Number(p?.relapse5yPct ?? 0);
                  const bits = [`${value}% share · ${rel}% 5y relapse`];
                  if (p?.modality) bits.push(`Modality: ${p.modality}`);
                  if (p?.target) bits.push(`Target: ${p.target}`);
                  if (p?.moa) bits.push(`MoA: ${p.moa}`);
                  if (p?.sideEffects) bits.push(`Side effects: ${p.sideEffects}`);
                  if (p?.patentExpiry) bits.push(`Patent expiry: ${p.patentExpiry}`);
                  return [bits.join("\n"), String(p?.name ?? "")];
                }}
                contentStyle={{
                  fontSize: 11,
                  borderRadius: 8,
                  border: "1px solid #d4d4d8",
                  color: "#111",
                  whiteSpace: "pre-line",
                  maxWidth: 320,
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="m-0 p-0 list-none space-y-2.5 text-[11.5px] text-black">
          {chartData.map((t) => (
            <li key={t.name} className="flex items-start gap-2">
              <span
                className="mt-1.5 w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ background: t.fill }}
                aria-hidden
              />
              <div className="min-w-0 flex-1 leading-snug">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className={t.focal ? "font-semibold" : "font-medium"}>{t.name}</span>
                  <span className="tabular-nums text-black/70">{t.sharePct}%</span>
                  <span className="tabular-nums text-black/70">
                    · {it ? "relapse 5y" : "5y relapse"} {t.relapse5yPct}%
                  </span>
                </div>
                <div className="mt-0.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-x-3 gap-y-0.5 text-[11px] text-black">
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-black/55 text-[9.5px]">
                      Modality
                    </span>
                    <div>{t.modality || "—"}</div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-black/55 text-[9.5px]">
                      Target/s
                    </span>
                    <div>{t.target || "—"}</div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-black/55 text-[9.5px]">
                      MoA
                    </span>
                    <div>{t.moa || "—"}</div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-black/55 text-[9.5px]">
                      {it ? "Effetti collaterali" : "Side effects"}
                    </span>
                    <div>{t.sideEffects || "—"}</div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-black/55 text-[9.5px]">
                      {it ? "Scadenza patent" : "Patent expiry"}
                    </span>
                    <div>{t.patentExpiry || "—"}</div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-black/55 text-[9.5px]">
                      {it ? "Indicazioni" : "Indications"}
                    </span>
                    <div>
                      {(t.indications ?? []).length
                        ? (t.indications ?? []).join(" · ")
                        : "—"}
                    </div>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function TargetCoveragePies({
  targets,
  it,
  onOpenScout,
  laneId,
}: {
  targets: TargetWithPeople[];
  it: boolean;
  onOpenScout: (
    institute: string,
    person: string,
    platformId: NextGenPlatformId,
  ) => void;
  laneId: string;
}) {
  const [metric, setMetric] = useState<"researchers" | "institutes">("researchers");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const withLinks = targets.filter((t) => t.links.length > 0);
  const totalRes = withLinks.reduce((s, t) => s + t.links.length, 0) || 1;
  const totalInst = withLinks.reduce((s, t) => s + t.institutes.length, 0) || 1;

  const chartData = withLinks.map((t, i) => {
    const value = metric === "researchers" ? t.links.length : t.institutes.length;
    const denom = metric === "researchers" ? totalRes : totalInst;
    const pct = Math.round((value / denom) * 1000) / 10;
    return {
      id: t.id,
      name: t.name,
      value,
      pct,
      fill: PIE_COLORS[i % PIE_COLORS.length]!,
      stage: t.stage,
      status: t.status,
      links: t.links,
      institutes: t.institutes,
    };
  });

  const selected = chartData.find((d) => d.id === selectedId) ?? null;

  if (!chartData.length) return null;

  return (
    <div className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3 mb-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-black/60 m-0">
            {it
              ? "Copertura per target · istituti / ricercatori"
              : "Coverage by target · institutes / researchers"}
          </p>
          <p className="text-[11.5px] text-black/70 m-0 mt-0.5 leading-snug">
            {it
              ? "Clicca una fetta per la lista completa (modality · istituto · stadio) → deep dive."
              : "Click a slice for the full list (modality · institute · stage) → deep dive."}
          </p>
        </div>
        <div className="flex gap-1 shrink-0">
          {(
            [
              ["researchers", it ? "Ricercatori %" : "Researchers %"],
              ["institutes", it ? "Istituti %" : "Institutes %"],
            ] as const
          ).map(([k, lab]) => (
            <button
              key={k}
              type="button"
              className={`text-[11px] rounded-md border px-2 py-1 font-semibold ${
                metric === k
                  ? "border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/12 text-ink"
                  : "border-[rgb(var(--border))] text-ink-muted hover:bg-black/5"
              }`}
              onClick={() => setMetric(k)}
            >
              {lab}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-3 items-start">
        <div className="min-w-0 h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={84}
                paddingAngle={1.4}
                style={{ cursor: "pointer" }}
                onClick={(_, idx) => {
                  const row = chartData[idx];
                  if (!row) return;
                  setSelectedId((prev) => (prev === row.id ? null : row.id));
                }}
              >
                {chartData.map((entry) => (
                  <Cell
                    key={entry.id}
                    fill={entry.fill}
                    stroke="#fff"
                    strokeWidth={selectedId === entry.id ? 2.5 : 1}
                    opacity={selectedId == null || selectedId === entry.id ? 1 : 0.45}
                  />
                ))}
              </Pie>
              <Tooltip
                formatter={(value: number, _n, item) => {
                  const p = item?.payload as (typeof chartData)[0] | undefined;
                  return [
                    `${value} · ${p?.pct ?? 0}%`,
                    p?.name || "",
                  ];
                }}
                contentStyle={{
                  fontSize: 11,
                  borderRadius: 8,
                  border: "1px solid #d4d4d8",
                  color: "#111",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <ul className="m-0 p-0 list-none space-y-1.5 text-[11.5px] text-black max-h-[220px] overflow-y-auto">
          {chartData.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className={`w-full text-left flex items-start gap-2 rounded-md px-1.5 py-1 border ${
                  selectedId === t.id
                    ? "border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/8"
                    : "border-transparent hover:bg-black/[0.03]"
                }`}
                onClick={() => setSelectedId((prev) => (prev === t.id ? null : t.id))}
              >
                <span
                  className="mt-1.5 w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ background: t.fill }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="font-medium">{t.name}</span>
                  <span className="tabular-nums text-black/65 ml-1.5">
                    {t.pct}% · {t.value}{" "}
                    {metric === "researchers"
                      ? it
                        ? "ric"
                        : "res"
                      : it
                        ? "ist"
                        : "inst"}
                  </span>
                  <span className="block text-[10.5px] text-black/55 mt-0.5">
                    {deskStageLabel(mapToDeskStage(t.stage), it)}
                    {t.status === "used" ? " · SoC" : " · pipeline"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {selected ? (
        <div className="mt-3 rounded-lg border border-[rgb(var(--accent))]/35 bg-[rgb(var(--accent))]/5 px-3 py-2.5">
          <div className="flex items-start justify-between gap-2 flex-wrap mb-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0">
                {it ? "Lista ricercatori sul target" : "Researchers on this target"}
              </p>
              <h4 className="text-[14px] font-semibold m-0 text-ink mt-0.5">{selected.name}</h4>
              <p className="text-[11.5px] text-ink-muted m-0 mt-0.5">
                {selected.institutes.length} {it ? "istituti" : "institutes"} ·{" "}
                {selected.links.length} {it ? "ricercatori" : "researchers"} ·{" "}
                {deskStageLabel(mapToDeskStage(selected.stage), it)}
              </p>
            </div>
            <button
              type="button"
              className="text-[11px] border border-[rgb(var(--border))] rounded-md px-2 py-0.5 text-ink-muted hover:bg-white"
              onClick={() => setSelectedId(null)}
            >
              {it ? "Chiudi" : "Close"}
            </button>
          </div>
          <ul className="m-0 p-0 list-none space-y-1.5 max-h-[320px] overflow-y-auto">
            {selected.links.map((l) => {
              const chrome = ukItCountryChrome(l.country);
              return (
                <li
                  key={`${selected.id}-${l.institute}-${l.person.name}`}
                  className={`flex items-start justify-between gap-2 flex-wrap rounded-md border px-2.5 py-2 ${chrome.card}`}
                >
                  <div className="min-w-0 text-[12px] leading-snug flex-1">
                    <div className="font-semibold text-ink">{l.person.name}</div>
                    <div className="text-ink-muted mt-0.5">
                      <span
                        className={`inline-block rounded px-1 py-0 text-[10px] font-semibold mr-1 ${chrome.badge}`}
                      >
                        {l.country.toUpperCase()}
                      </span>
                      {l.institute}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10.5px]">
                      <span className="inline-flex rounded px-1.5 py-0.5 font-semibold bg-[#2a78d618] text-[#1e4f8c]">
                        {it ? "Modality" : "Modality"}: {l.person.modality || "—"}
                      </span>
                      <span className="inline-flex rounded px-1.5 py-0.5 font-semibold bg-[rgb(var(--accent))]/15 text-ink">
                        {it ? "Stadio" : "Stage"}:{" "}
                        {deskStageLabel(l.person.devStage, it)}
                      </span>
                    </div>
                    <ResearcherAssetLines
                      person={l.person}
                      fallbackTarget={selected.name}
                      it={it}
                    />
                  </div>
                  <button
                    type="button"
                    className="shrink-0 text-[11px] font-semibold rounded-md border border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/10 text-[rgb(var(--accent))] px-2 py-1"
                    onClick={() =>
                      onOpenScout(l.institute, l.person.name, l.person.platformId)
                    }
                  >
                    Deep dive →
                  </button>
                </li>
              );
            })}
          </ul>
          {!laneId ? (
            <p className="text-[11px] text-ink-muted m-0 mt-2">
              {it
                ? "Lane Scout non mappata — deep dive potrebbe non aprire il focus."
                : "Scout lane not mapped — deep dive may not focus correctly."}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CompetitionPhaseTable({
  title,
  rows,
  it,
  empty,
}: {
  title: string;
  rows: CompDeskRow[];
  it: boolean;
  empty: string;
}) {
  return (
    <div>
      <h3 className="text-[14px] font-semibold m-0 text-ink mb-1">{title}</h3>
      <div className="overflow-x-auto rounded-lg border border-[rgb(var(--border))]/60">
        <table className="w-full text-left text-[12px] border-collapse min-w-[980px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-ink-muted border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/40">
              <th className="px-2.5 py-1.5 font-medium">Asset</th>
              <th className="px-2.5 py-1.5 font-medium">{it ? "Società" : "Company"}</th>
              <th className="px-2.5 py-1.5 font-medium">Modality</th>
              <th className="px-2.5 py-1.5 font-medium">Target/s</th>
              <th className="px-2.5 py-1.5 font-medium">MoA</th>
              <th className="px-2.5 py-1.5 font-medium">
                {it ? "Efficacia" : "Efficacy"}
              </th>
              <th className="px-2.5 py-1.5 font-medium">Safety</th>
              <th className="px-2.5 py-1.5 font-medium">
                {it ? "Indicazioni valutate" : "Indications evaluated"}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r) => (
                <tr
                  key={`${r.name}-${r.co}-${r.phase}`}
                  className="border-b border-[rgb(var(--border))]/25 last:border-0 align-top"
                >
                  <td className="px-2.5 py-2 font-medium text-ink">
                    {r.name}
                    <div className="mt-0.5">
                      <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[rgb(var(--accent))]/15 text-black">
                        {r.phase}
                      </span>
                    </div>
                  </td>
                  <td className="px-2.5 py-2 text-ink-muted whitespace-nowrap">{r.co}</td>
                  <td className="px-2.5 py-2 text-ink-muted">{r.modality}</td>
                  <td className="px-2.5 py-2 text-ink-muted">{r.target}</td>
                  <td className="px-2.5 py-2 text-ink-muted leading-snug">{r.moa}</td>
                  <td className="px-2.5 py-2 text-ink-muted leading-snug">
                    {r.efficacy || r.note || "—"}
                  </td>
                  <td className="px-2.5 py-2 text-ink-muted leading-snug">{r.safety || "—"}</td>
                  <td className="px-2.5 py-2 text-ink-muted leading-snug">
                    {r.indications.length ? r.indications.join(" · ") : "—"}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={8} className="px-2.5 py-3 text-ink-muted">
                  {empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function IndicationLoeDesk({
  indicationName,
  loeBn,
  areaName,
  it = false,
  onClose,
  onOpenScout,
}: {
  indicationName: string;
  loeBn: string;
  areaName: string;
  it?: boolean;
  onClose: () => void;
  onOpenScout?: () => void;
}) {
  const lang = it ? "it" : "en";
  const rootRef = useRef<HTMLElement>(null);
  const [openInst, setOpenInst] = useState<string | null>(null);
  const [openTargetId, setOpenTargetId] = useState<string | null>(null);
  const [expandedSummaryKeys, setExpandedSummaryKeys] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setOpenInst(null);
    setOpenTargetId(null);
  }, [indicationName]);

  const indicationTargets = TARGET_MAP.byIndication[indicationName]?.targets ?? [];

  const area = D.areas.find((a) => a.k === areaName);
  const map = PRODUCT_MAP[indicationName] ?? { incumbents: [], challengers: [] };

  const loeDrugs = useMemo(() => {
    const names = map.incumbents.length
      ? map.incumbents
      : (area?.incumbents ?? []).map((i) => i.p);
    return names.map((name) => {
      const row = area?.incumbents.find((i) => i.p === name);
      const detail = lookupDetail(name);
      return { name, row, detail };
    });
  }, [map.incumbents, area]);

  /** Curated pie for every Top-5 indication; revenue-weighted fallback if a key is missing. */
  const treatmentLandscape = useMemo((): TreatmentLandscape | null => {
    const curated = TREATMENT_SHARE.byIndication[indicationName];
    if (curated?.treatments?.length) return curated;

    const parseBn = (bn: string | undefined): number => {
      if (!bn) return 0;
      const n = Number(String(bn).replace(/[^0-9.]/g, ""));
      return Number.isFinite(n) ? n : 0;
    };
    const rows = loeDrugs
      .map((d) => ({ name: d.name, bn: parseBn(d.row?.bn) }))
      .filter((d) => d.bn > 0);
    if (!rows.length) return null;
    const total = rows.reduce((s, r) => s + r.bn, 0) || 1;
    const focalShare = Math.min(85, Math.round((rows.reduce((s, r) => s + r.bn, 0) / total) * 100));
    const treatments: TreatmentSlice[] = rows.map((r) => {
      const det = loeDrugs.find((d) => d.name === r.name)?.detail;
      return {
        name: r.name,
        sharePct: Math.max(1, Math.round((r.bn / total) * focalShare)),
        relapse5yPct: 50,
        modality: det?.modality,
        moa: det?.moa,
        target: det?.target,
        sideEffects: det?.indications?.[0]?.sideEffects,
        patentExpiry: loeDrugs.find((d) => d.name === r.name)?.row?.expiry,
        focal: true,
      };
    });
    const used = treatments.reduce((s, t) => s + t.sharePct, 0);
    const rest = Math.max(0, 100 - used);
    if (rest > 0) {
      treatments.push({
        name: it ? "Altri trattamenti / SoC" : "Other treatments / SoC",
        sharePct: rest,
        relapse5yPct: 60,
        modality: it ? "Mix SoC" : "SoC mix",
        moa: it ? "Varie" : "Various",
        target: "—",
        sideEffects: it
          ? "Profilo AE misto SoC — dipende dagli agenti"
          : "Mixed SoC AE profile — agent-dependent",
        patentExpiry: it ? "n/a / misto" : "n/a / mixed",
      });
    }
    return {
      scope: it
        ? `Mix stimato da revenue LOE su «${indicationName}»`
        : `Estimated mix from LOE revenue on “${indicationName}”`,
      relapseMetric: it
        ? "Relapse/evento a 5 anni — stime desk (fallback)"
        : "5y relapse/event — desk estimates (fallback)",
      treatments,
    };
  }, [indicationName, loeDrugs, it]);

  const competitionByPhase = useMemo(() => {
    const buckets: Record<PhaseBucket, CompDeskRow[]> = { ph3: [], ph2: [], ph1: [] };
    const seen = new Set<string>();

    const pushRow = (row: CompDeskRow) => {
      const key = normName(row.name);
      if (seen.has(key)) return;
      seen.add(key);
      buckets[phaseBucket(row.phase)].push(row);
    };

    const fromParts = (opts: {
      name: string;
      co?: string;
      phase?: string;
      modality?: string;
      moa?: string;
      target?: string;
      note?: string;
      detail: ProductDetail | null;
    }) => {
      const det = opts.detail;
      pushRow({
        name: opts.name,
        co: opts.co || det?.co || "—",
        phase: opts.phase || "Clinical",
        modality: opts.modality || det?.modality || "—",
        moa: opts.moa || det?.moa || "—",
        target: opts.target || det?.target || "—",
        efficacy: efficacyFromDetail(det, opts.note || det?.summary || ""),
        safety: safetyFromDetail(det),
        indications: indicationsFromDetail(det).length
          ? indicationsFromDetail(det)
          : indicationName
            ? [indicationName]
            : [],
        note: opts.note || det?.summary || "",
      });
    };

    for (const name of map.challengers) {
      const ch = area?.challengers.find((c) => c.name === name);
      const detail = lookupDetail(name);
      fromParts({
        name,
        co: ch?.co || detail?.co,
        phase: "Ph3",
        modality: detail?.modality || ch?.mech,
        moa: detail?.moa || ch?.mech,
        target: detail?.target,
        note: ch?.note || detail?.summary,
        detail,
      });
    }

    for (const d of loeDrugs) {
      for (const c of d.detail?.competitorsPh3 ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Ph3",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
      for (const c of d.detail?.competitorsPh2 ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Ph2",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
    }

    for (const name of map.challengers) {
      const det = lookupDetail(name);
      for (const c of det?.competitorsPh2 ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Ph2",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
      for (const c of det?.competitorsPh3 ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Ph3",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
    }

    return buckets;
  }, [map.challengers, area, loeDrugs, indicationName]);

  const laneIds = LANE_MAP[indicationName] ?? [];
  const lanes = SCOUT.lanes.filter((l) => laneIds.includes(l.id));
  const laneCtx: LaneTopicContext | null = lanes[0]
    ? {
        laneId: lanes[0].id,
        top5Area: lanes[0].top5Area,
        cliffKey: lanes[0].cliffKey,
        labelEn: lanes[0].label.en,
        indicationName,
      }
    : null;

  const instituteBlocks = useMemo(() => {
    if (!laneCtx) return [];
    const byInst = new Map<
      string,
      {
        institute: string;
        country: string;
        why: string;
        people: DeskPerson[];
      }
    >();
    for (const lane of lanes) {
      const ctx: LaneTopicContext = {
        laneId: lane.id,
        top5Area: lane.top5Area,
        cliffKey: lane.cliffKey,
        labelEn: lane.label.en,
        indicationName,
      };
      for (const node of lane.supply) {
        let block = byInst.get(node.institute);
        if (!block) {
          block = {
            institute: node.institute,
            country: node.country,
            why: node.why?.[lang] || "",
            people: [],
          };
          byInst.set(node.institute, block);
        }
        const founders = FOUNDERS_BY.get(node.institute);
        const expertBy = new Map(
          (founders?.experts ?? []).map((e) => [normName(e.name), e] as const),
        );
        const defaultPlat = (Object.keys(node.evidence || {})[0] ||
          "protein_eng") as NextGenPlatformId;
        for (const platId of Object.keys(node.evidence || {}) as NextGenPlatformId[]) {
          for (const person of node.evidence?.[platId]?.people ?? []) {
            const fe = expertBy.get(normName(person.name));
            if (!personFitsLaneDesk(person, ctx, fe ?? null)) continue;
            if (block.people.some((p) => normName(p.name) === normName(person.name))) continue;
            const focus = person.focus || fe?.focus || "";
            const productNames = (person.products ?? []).map((p) => p.name).filter(Boolean);
            const topicBlob = [
              focus,
              person.role || "",
              fe?.focus || "",
              ...productNames,
              ...(person.products ?? []).flatMap((p) => [
                p.targetProtein?.en || "",
                p.pathway?.en || "",
                p.indication?.en || "",
                p.moa?.en || "",
              ]),
            ]
              .filter(Boolean)
              .join(" · ");
            const { modality, devStage } = modalityFromPerson(person, platId, lang);
            const asset = productFieldsFromPerson(person, lang, fe?.patents ?? null);
            block.people.push({
              name: person.name,
              role: person.role || fe?.title || "",
              focus,
              hIndex: fe?.hIndex ?? person.hIndex ?? null,
              platformId: platId,
              productNames,
              topicBlob,
              modality,
              devStage,
              ...asset,
            });
          }
        }
        // Also surface on-topic founders with patents (same rule as Top-6 coverage counts).
        for (const fe of founders?.experts ?? []) {
          if (!(fe.patents != null && fe.patents > 0)) continue;
          if (block.people.some((p) => normName(p.name) === normName(fe.name))) continue;
          const stub = {
            name: fe.name,
            role: fe.title || "",
            focus: fe.focus || "",
            products: [],
            correspondingPapers: [],
            inventorPatents: [],
          } as Parameters<typeof personFitsLaneDesk>[0];
          if (!personFitsLaneDesk(stub, ctx, fe)) continue;
          const focus = fe.focus || "";
          const { modality, devStage } = modalityFromPerson(stub, defaultPlat, lang);
          const asset = productFieldsFromPerson(stub, lang, fe.patents ?? null);
          block.people.push({
            name: fe.name,
            role: fe.title || "",
            focus,
            hIndex: fe.hIndex ?? null,
            platformId: defaultPlat,
            productNames: [],
            topicBlob: `${focus} · ${fe.title || ""}`,
            modality,
            devStage,
            ...asset,
          });
        }
        block.people.sort((a, b) => (b.hIndex ?? -1) - (a.hIndex ?? -1));
      }
    }
    return [...byInst.values()]
      .filter((b) => b.people.length > 0)
      .sort((a, b) => a.country.localeCompare(b.country) || a.institute.localeCompare(b.institute));
  }, [lanes, laneCtx, lang, indicationName]);

  const targetsWithPeople = useMemo(() => {
    const defaultPlat = "protein_eng" as NextGenPlatformId;
    return indicationTargets.map((t) => {
      const links: { institute: string; country: string; person: DeskPerson }[] = [];
      const seen = new Set<string>();

      // 1) Explicit OpenAlex desk links stored on the target
      for (const dl of t.deskLinks ?? []) {
        const key = `${normName(dl.name)}::${normName(dl.institute)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const fromInst = instituteBlocks
          .flatMap((inst) =>
            inst.people
              .filter((p) => normName(p.name) === normName(dl.name))
              .map((p) => ({ institute: inst.institute, country: inst.country, person: p })),
          )[0];
        if (fromInst) {
          links.push(fromInst);
          continue;
        }
        const platLab =
          (SCOUT.platforms ?? []).find((p) => p.id === defaultPlat)?.label?.[lang] ||
          "Protein engineering";
        links.push({
          institute: dl.institute,
          country: (dl.country || "uk").toLowerCase(),
          person: {
            name: dl.name,
            role: "Researcher (OpenAlex)",
            focus: dl.focus || t.name,
            hIndex: null,
            platformId: defaultPlat,
            productNames: [],
            topicBlob: `${dl.focus || ""} · ${t.name} · ${(t.keywords || []).join(" ")}`,
            modality: platLab,
            devStage: mapToDeskStage(t.stage),
            productName: "",
            moa: "",
            targetProtein: t.name,
            patentCount: null,
            patentTitles: [],
            valueProposition: "",
            approachKind: null,
          },
        });
      }

      // 2) Keyword match against on-topic lane researchers
      for (const inst of instituteBlocks) {
        for (const person of inst.people) {
          const key = `${normName(person.name)}::${normName(inst.institute)}`;
          if (seen.has(key)) continue;
          if (!personMatchesTarget(person.topicBlob, t.keywords)) continue;
          seen.add(key);
          links.push({ institute: inst.institute, country: inst.country, person });
        }
      }

      links.sort(
        (a, b) =>
          (b.person.hIndex ?? -1) - (a.person.hIndex ?? -1) ||
          a.institute.localeCompare(b.institute),
      );
      const institutes = [...new Set(links.map((l) => l.institute))];
      return { ...t, links, institutes };
    });
  }, [indicationTargets, instituteBlocks]);

  const openScout = (
    laneId: string,
    institute: string,
    person: string,
    platformId: NextGenPlatformId,
  ) => {
    const lane = SCOUT.lanes.find((l) => l.id === laneId);
    const resolved =
      (lane ? resolveInstituteInSupply(institute, lane.supply) : null) ?? institute;
    stashNextGenScoutFocus({
      laneId,
      institute: resolved,
      person,
      platformId,
      indicationName,
    });
    onOpenScout?.();
  };

  return (
    <section
      ref={rootRef}
      id="indication-loe-desk"
      className="rounded-[10px] border border-[rgb(var(--accent))]/40 bg-[rgb(var(--panel-lab-card-bg))] p-4 flex flex-col gap-5 scroll-mt-3"
    >
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-ink-muted m-0 font-semibold">
            {it ? "Brief indicazione LOE" : "LOE indication brief"}
          </p>
          <h2 className="text-[20px] font-semibold m-0 text-ink mt-0.5">{indicationName}</h2>
          <p className="text-[13px] text-ink-muted mt-1 mb-0">
            {areaName}
            <span className="mx-1.5">·</span>
            <span className="font-mono text-ink font-medium">
              {loeBn.startsWith("$") ? loeBn : `$${loeBn}`} bn LOE
            </span>
          </p>
        </div>
        <button
          type="button"
          className="text-[12px] border border-[rgb(var(--border))] rounded-md px-2.5 py-1 text-ink hover:bg-[rgb(var(--accent))]/10 shrink-0"
          onClick={onClose}
        >
          {it ? "Chiudi" : "Close"}
        </button>
      </header>

      {/* A — Treatment share pie */}
      <div>
        <h3 className="text-[14px] font-semibold m-0 text-ink mb-1">
          {it
            ? "A · Quota di trattamento attuale — share, relapse 5y, MoA, target, side effects, scadenza patent, indicazioni"
            : "A · Current treatment share — share, 5y relapse, MoA, target, side effects, patent expiry, indications"}
        </h3>
        <p className="text-[12px] text-ink-muted mt-0 mb-3 leading-relaxed">
          {it
            ? "Come si ripartisce oggi la popolazione trattata sull'indicazione; sotto si passa direttamente alla competition in pipeline."
            : "How today’s treated population splits on this indication; competition pipeline tables follow directly below."}
        </p>
        {treatmentLandscape ? (
          <div>
            <TreatmentSharePie landscape={treatmentLandscape} it={it} />
            <p className="text-[10.5px] text-black/55 m-0 mt-1.5 leading-snug">
              {TREATMENT_SHARE.disclaimer[lang]}
            </p>
          </div>
        ) : (
          <p className="text-[12px] text-ink-muted m-0">
            {it
              ? "Torta share/relapse non ancora mappata per questa slice."
              : "Treatment-share pie not yet mapped for this slice."}
          </p>
        )}
      </div>

      {/* A2 — Targets used & in development */}
      <div>
        <h3 className="text-[14px] font-semibold m-0 text-ink mb-1">
          {it
            ? "A2 · Target usati e in sviluppo — OpenAlex UK/IT (summary + ricercatori)"
            : "A2 · Targets used & in development — OpenAlex UK/IT (summary + researchers)"}
        </h3>
        <p className="text-[12px] text-ink-muted mt-0 mb-3 leading-relaxed">
          {it
            ? "In uso = SoC labelled. In sviluppo = target pipeline arricchiti da OpenAlex (sintesi paper UK/IT + nomi ricercatori) → deep dive."
            : "Used = labelled SoC. In development = pipeline targets enriched from OpenAlex (UK/IT paper synthesis + researcher names) → deep dive."}
        </p>
        {targetsWithPeople.length ? (
          <div className="flex flex-col gap-3">
            <TargetCoveragePies
              targets={targetsWithPeople as TargetWithPeople[]}
              it={it}
              laneId={laneCtx?.laneId ?? lanes[0]?.id ?? ""}
              onOpenScout={(institute, person, platformId) =>
                openScout(
                  laneCtx?.laneId ?? lanes[0]?.id ?? "",
                  institute,
                  person,
                  platformId,
                )
              }
            />
            {(
              [
                {
                  key: "used" as const,
                  title: it ? "In uso (SoC labelled)" : "Used (labelled SoC)",
                  rows: targetsWithPeople.filter((t) => t.status === "used"),
                },
                {
                  key: "in_development" as const,
                  title: it
                    ? "In sviluppo — sintesi OpenAlex UK/IT"
                    : "In development — OpenAlex UK/IT synthesis",
                  rows: targetsWithPeople.filter((t) => t.status === "in_development"),
                },
              ] as const
            ).map((section) =>
              section.rows.length ? (
                <div
                  key={section.key}
                  className={`overflow-x-auto rounded-lg border ${
                    section.key === "in_development"
                      ? "border-[rgb(var(--accent))]/35 bg-[rgb(var(--accent))]/4"
                      : "border-[rgb(var(--border))]/60"
                  }`}
                >
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink border-b border-[rgb(var(--border))]/40">
                    {section.title}
                    <span className="ml-2 font-mono font-normal text-ink-muted normal-case">
                      {section.rows.length}
                    </span>
                  </div>
                  <table className="w-full text-left text-[12px] border-collapse min-w-[920px]">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wide text-ink-muted border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/40">
                        <th className="px-2.5 py-1.5 font-medium">Target</th>
                        <th className="px-2.5 py-1.5 font-medium">
                          {it ? "Pathway" : "Pathway"}
                        </th>
                        <th className="px-2.5 py-1.5 font-medium">
                          {it ? "Stadio" : "Stage"}
                        </th>
                        <th className="px-2.5 py-1.5 font-medium">
                          {it ? "Istituti / ricercatori" : "Institutes / researchers"}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {section.rows.map((t) => {
                        const rowKey = `${t.id}::${t.name}`;
                        const open = openTargetId === rowKey;
                        const stageLab =
                          TARGET_MAP.stageLabels[t.stage]?.[lang] || t.stage;
                        const pathway = (t.pathway || "").trim();
                        const note = (t.summary || t.note || "").trim();
                        // One body: prefer the longer OpenAlex note; avoid duplicating pathway
                        // when the summary already starts with it.
                        const mergedBody = (() => {
                          if (!note) return pathway || "—";
                          if (!pathway) return note;
                          const noteLower = note.toLowerCase();
                          const pathLower = pathway.toLowerCase();
                          if (
                            noteLower.startsWith(pathLower) ||
                            noteLower.includes(pathLower)
                          ) {
                            return note;
                          }
                          return `${pathway}. ${note}`;
                        })();
                        const summaryLong = mergedBody.length > 320;
                        const summaryOpen = expandedSummaryKeys.has(rowKey);
                        return (
                          <tr
                            key={rowKey}
                            className="border-b border-[rgb(var(--border))]/25 last:border-0 align-top"
                          >
                            <td className="px-2.5 py-2 min-w-[160px]">
                              <div className="font-semibold text-ink">{t.name}</div>
                              {t.source === "openalex" || section.key === "in_development" ? (
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-[rgb(var(--accent))] mt-0.5">
                                  OpenAlex
                                </div>
                              ) : null}
                            </td>
                            <td className="px-2.5 py-2 text-ink leading-snug max-w-[520px]">
                              <div
                                className={
                                  summaryOpen
                                    ? "whitespace-pre-wrap max-h-[420px] overflow-y-auto pr-1 text-[12px]"
                                    : "text-[12px]"
                                }
                              >
                                {summaryLong && !summaryOpen
                                  ? `${mergedBody.slice(0, 320)}…`
                                  : mergedBody}
                              </div>
                              {summaryLong ? (
                                <button
                                  type="button"
                                  className="mt-1 text-[11px] font-semibold text-[rgb(var(--accent))] hover:underline"
                                  onClick={() =>
                                    setExpandedSummaryKeys((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(rowKey)) next.delete(rowKey);
                                      else next.add(rowKey);
                                      return next;
                                    })
                                  }
                                  aria-expanded={summaryOpen}
                                >
                                  {summaryOpen
                                    ? it
                                      ? "Chiudi ▲"
                                      : "Collapse ▲"
                                    : it
                                      ? "Apri e leggi tutto ▼"
                                      : "Open and read all ▼"}
                                </button>
                              ) : null}
                            </td>
                            <td className="px-2.5 py-2">
                              <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[rgb(var(--accent))]/15 text-black">
                                {stageLab}
                              </span>
                            </td>
                            <td className="px-2.5 py-2">
                              <button
                                type="button"
                                className="text-[11.5px] font-semibold rounded-md border border-[rgb(var(--accent))]/45 bg-[rgb(var(--accent))]/8 text-ink px-2 py-1 hover:bg-[rgb(var(--accent))]/15"
                                onClick={() => setOpenTargetId(open ? null : rowKey)}
                                aria-expanded={open}
                              >
                                {t.institutes.length} {it ? "ist" : "inst"} · {t.links.length}{" "}
                                {it ? "ric" : "res"}
                                <span className="ml-1 text-ink-muted">{open ? "▲" : "▼"}</span>
                              </button>
                              {open ? (
                                t.links.length ? (
                                  <ul className="m-0 mt-2 p-0 list-none space-y-1.5 max-h-[260px] overflow-y-auto">
                                    {t.links.map((l) => {
                                      const laneId = laneCtx?.laneId ?? lanes[0]?.id ?? "";
                                      const chrome = ukItCountryChrome(l.country);
                                      return (
                                        <li
                                          key={`${rowKey}-${l.institute}-${l.person.name}`}
                                          className={`flex items-start justify-between gap-2 flex-wrap rounded-md border px-2 py-1.5 ${chrome.card}`}
                                        >
                                          <div className="min-w-0 text-[11.5px] leading-snug">
                                            <div className="font-medium text-ink">{l.person.name}</div>
                                            <div className="text-ink-muted">
                                              <span
                                                className={`inline-block rounded px-1 py-0 text-[10px] font-semibold mr-1 ${chrome.badge}`}
                                              >
                                                {l.country.toUpperCase()}
                                              </span>
                                              {l.institute}
                                            </div>
                                            <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                                              <span className="rounded px-1 py-0.5 font-semibold bg-[#2a78d618] text-[#1e4f8c]">
                                                {l.person.modality || "—"}
                                              </span>
                                              <span className="rounded px-1 py-0.5 font-semibold bg-[rgb(var(--accent))]/15 text-ink">
                                                {deskStageLabel(
                                                  l.person.devStage || mapToDeskStage(t.stage),
                                                  it,
                                                )}
                                              </span>
                                            </div>
                                            <ResearcherAssetLines
                                              person={{
                                                ...l.person,
                                                devStage:
                                                  l.person.devStage || mapToDeskStage(t.stage),
                                              }}
                                              fallbackTarget={t.name}
                                              it={it}
                                            />
                                          </div>
                                          <button
                                            type="button"
                                            className="shrink-0 text-[11px] font-semibold rounded-md border border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/10 text-[rgb(var(--accent))] px-2 py-0.5"
                                            onClick={() =>
                                              openScout(
                                                laneId,
                                                l.institute,
                                                l.person.name,
                                                l.person.platformId,
                                              )
                                            }
                                          >
                                            Deep dive →
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : (
                                  <p className="text-[11px] text-ink-muted m-0 mt-1.5">
                                    {it
                                      ? "Nessun ricercatore UK/IT linkato a questo target."
                                      : "No UK/IT researcher linked to this target."}
                                  </p>
                                )
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null,
            )}
            <p className="text-[10.5px] text-ink-muted m-0 leading-snug">
              {TARGET_MAP.disclaimer[lang]}
            </p>
          </div>
        ) : (
          <p className="text-[12px] text-ink-muted m-0">
            {it
              ? "Nessun target mappato ancora per questa indicazione."
              : "No targets mapped yet for this indication."}
          </p>
        )}
      </div>

      {/* B — Competition by phase */}
      <div className="flex flex-col gap-4">
        <div>
          <h3 className="text-[14px] font-semibold m-0 text-ink mb-1">
            {it
              ? "B · Competition in pipeline — Ph III · Ph II · Ph I"
              : "B · Pipeline competition — Ph III · Ph II · Ph I"}
          </h3>
          <p className="text-[12px] text-ink-muted mt-0 mb-0 leading-relaxed">
            {it
              ? "Stesso framework della torta: modality, target, MoA, efficacia e safety disponibili, indicazioni in cui l'asset è valutato."
              : "Same framework as the pie: modality, target, MoA, available efficacy and safety, indications under evaluation."}
          </p>
        </div>
        <CompetitionPhaseTable
          title={it ? "Ph III (e approved / late-stage)" : "Ph III (and approved / late-stage)"}
          rows={competitionByPhase.ph3}
          it={it}
          empty={it ? "Nessun asset Ph III mappato." : "No Ph III asset mapped."}
        />
        <CompetitionPhaseTable
          title="Ph II"
          rows={competitionByPhase.ph2}
          it={it}
          empty={it ? "Nessun asset Ph II mappato." : "No Ph II asset mapped."}
        />
        <CompetitionPhaseTable
          title="Ph I"
          rows={competitionByPhase.ph1}
          it={it}
          empty={it ? "Nessun asset Ph I / preclinico mappato." : "No Ph I / preclinical asset mapped."}
        />
      </div>

      {/* C — Institutes & researchers */}
      <div>
        <h3 className="text-[14px] font-semibold m-0 text-ink mb-1">
          {it
            ? "C · Istituti UK/IT e ricercatori sulla stessa indicazione / target / tecnologia"
            : "C · UK/IT institutes and researchers on the same indication / target / technology"}
        </h3>
        <p className="text-[12px] text-ink-muted mt-0 mb-3">
          {it
            ? "Solo ricercatori on-topic (non H-index generico dell'istituto). Deep dive → prodotti, papers asset-linked, brevetti."
            : "On-topic researchers only (not generic institute H-index). Deep dive → products, asset-linked papers, patents."}
        </p>
        {instituteBlocks.length ? (
          <div className="flex flex-col gap-2">
            {instituteBlocks.map((inst) => {
              const key = inst.institute;
              const open = openInst === key;
              const chrome = ukItCountryChrome(inst.country);
              return (
                <div
                  key={key}
                  className={`rounded-lg border overflow-hidden ${chrome.card}`}
                >
                  <button
                    type="button"
                    className={`w-full text-left px-3 py-2.5 flex items-start justify-between gap-2 ${
                      open ? chrome.headerOpen : chrome.header
                    }`}
                    onClick={() => setOpenInst(open ? null : key)}
                    aria-expanded={open}
                  >
                    <span className="min-w-0">
                      <span className="text-[13px] font-semibold text-ink block">
                        {inst.institute}
                      </span>
                      <span className="text-[11.5px] text-ink-muted">
                        <span
                          className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold mr-1 ${chrome.badge}`}
                        >
                          {inst.country.toUpperCase()}
                        </span>
                        {inst.why ? ` · ${inst.why}` : ""}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-ink-muted shrink-0 pt-0.5">
                      {inst.people.length} {it ? "ricercatori" : "researchers"}
                    </span>
                  </button>
                  {open ? (
                    <ul className="m-0 p-0 list-none border-t border-[rgb(var(--border))]/40">
                      {inst.people.map((row) => {
                        const color = NEXT_GEN_PLATFORM_COLOR[row.platformId];
                        const laneId = laneCtx?.laneId ?? lanes[0]?.id ?? "";
                        return (
                          <li
                            key={row.name}
                            className="px-3 py-2 border-b border-[rgb(var(--border))]/20 last:border-0 flex items-start justify-between gap-2 flex-wrap"
                          >
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-ink">
                                {row.name}
                                {row.hIndex != null ? (
                                  <span className="text-[11px] font-mono font-normal text-ink-muted ml-1.5">
                                    H {row.hIndex}
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[11.5px] text-ink-muted mt-0.5">
                                {row.role}
                                {row.focus ? ` — ${row.focus}` : ""}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                <span
                                  className="inline-flex rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                                  style={{ background: `${color}22`, color }}
                                >
                                  {row.platformId}
                                </span>
                                {row.productNames.slice(0, 3).map((n) => (
                                  <span
                                    key={n}
                                    className="inline-block rounded px-1.5 py-0.5 text-[10.5px] bg-[rgb(var(--bg-deep))]/40"
                                  >
                                    {n}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="shrink-0 text-[11.5px] font-semibold rounded-md border border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/10 text-[rgb(var(--accent))] px-2.5 py-1"
                              onClick={() =>
                                openScout(laneId, inst.institute, row.name, row.platformId)
                              }
                            >
                              {it ? "Deep dive →" : "Deep dive →"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-[13px] text-ink-muted m-0">
            {it
              ? "Nessun ricercatore on-topic mappato per questa indicazione nel desk UK/IT."
              : "No on-topic researchers mapped for this indication in the UK/IT desk."}
          </p>
        )}
      </div>

      <p className="text-[11px] text-ink-muted/80 m-0 leading-relaxed">
        {DETAILS.disclaimer[lang]}
      </p>
    </section>
  );
}
