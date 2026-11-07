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
import ukItMapRaw from "../sheet/vi26UkItalyMapDataset.json";
import {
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
  selectDeepDiveProducts,
  type LaneTopicContext,
} from "../sheet/nextGenAssetSignal";
import {
  resolveInstituteInSupply,
  stashNextGenScoutFocus,
} from "../sheet/nextGenScoutFocus";
import {
  fetchLoeIndicationTrials,
  type LoeIndicationTrial,
} from "../api/supernova";
import {
  bestTrialForAsset,
  completionBeforeLoe,
  earliestLoeYear,
} from "../sheet/loeIndicationCtgov";
import { ExpandableText } from "./ExpandableText";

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
  /** used = SoC; in_development = named pipeline; novel = other proteins/targets. */
  status: "used" | "in_development" | "novel";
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
  nctId?: string;
  strategySummary?: string;
  enrollment?: number | null;
  centers?: number | null;
  readouts?: string;
  completionDate?: string | null;
  completionBeforeLoe?: boolean;
  href?: string;
  fromCtgov?: boolean;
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
  competitorsPh1?: PipelineComp[];
  competitorsPreclinical?: PipelineComp[];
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
  foundersRaw as {
    institutes: {
      name: string;
      experts: {
        name: string;
        hIndex?: number | null;
        title?: string;
        focus?: string;
        patents?: number | null;
        recentPublications?: Array<{ year?: number | null; title?: string; venue?: string }>;
      }[];
    }[];
  }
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
    .slice(0, 4)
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
          <ExpandableText
            text={vp}
            it={it}
            className="text-ink-muted"
            previewChars={280}
          />
        </div>
      ) : moa ? (
        <div className="min-w-0 text-ink-muted">
          <span className="font-semibold uppercase tracking-wide text-[9.5px] text-ink-muted/80">
            MoA{" "}
          </span>
          <ExpandableText
            text={moa}
            it={it}
            className="text-ink-muted"
            previewChars={220}
          />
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

type UkItMapCountry = {
  label: { en: string; it: string };
  viewBox: string;
  land: string[];
  pins: { city: string; cx: number; cy: number }[];
};
type UkItMapGroup = {
  country: "it" | "uk";
  city: string;
  institutes: { name: string }[];
};
type UkItMapDataset = {
  countries: { it: UkItMapCountry; uk: UkItMapCountry };
  groups: UkItMapGroup[];
};

const UK_IT_MAP = ukItMapRaw as UkItMapDataset;
const MAP_LAND_FILL = "#e8eef6";
const MAP_LAND_STROKE = "#94a3b8";

function normInstLabel(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type MapPinXY = { city: string; cx: number; cy: number };
type InstituteGeo = {
  name: string;
  city: string;
  country: "it" | "uk";
  cx: number;
  cy: number;
};

/** Extra pins for cities that appear in OpenAlex desks but not in the leadership map dataset. */
const EXTRA_CITY_PINS: Record<"it" | "uk", MapPinXY[]> = {
  it: [
    { city: "Bologna", cx: 112, cy: 92 },
    { city: "Parma", cx: 94, cy: 78 },
    { city: "Siena", cx: 118, cy: 148 },
    { city: "Firenze", cx: 108, cy: 128 },
    { city: "Pavia", cx: 78, cy: 72 },
    { city: "Verona", cx: 118, cy: 70 },
    { city: "Brescia", cx: 98, cy: 62 },
    { city: "Trieste", cx: 168, cy: 58 },
    { city: "Padova", cx: 130, cy: 68 },
    { city: "Bari", cx: 220, cy: 210 },
    { city: "Catania", cx: 230, cy: 290 },
    { city: "Palermo", cx: 175, cy: 285 },
    { city: "Chieti", cx: 175, cy: 155 },
    { city: "L’Aquila", cx: 158, cy: 150 },
    { city: "Catanzaro", cx: 224, cy: 228 },
    // Startup-innovative / Camere open-data localities (Piemonte).
    { city: "Novara", cx: 68, cy: 58 },
    { city: "Biella", cx: 62, cy: 48 },
    { city: "Arona", cx: 58, cy: 52 },
    { city: "Vercelli", cx: 72, cy: 62 },
    { city: "Verbania", cx: 55, cy: 42 },
  ],
  uk: [
    { city: "Manchester", cx: 175, cy: 260 },
    { city: "Birmingham", cx: 190, cy: 300 },
    { city: "Glasgow", cx: 130, cy: 165 },
    { city: "Leeds", cx: 195, cy: 245 },
    { city: "Liverpool", cx: 155, cy: 265 },
    { city: "Bristol", cx: 165, cy: 360 },
    { city: "Newcastle", cx: 195, cy: 195 },
    { city: "Sheffield", cx: 200, cy: 265 },
    { city: "Nottingham", cx: 205, cy: 290 },
    { city: "Cardiff", cx: 155, cy: 355 },
    { city: "Belfast", cx: 95, cy: 210 },
  ],
};

const CITY_ALIAS_RULES: { re: RegExp; city: string; country: "it" | "uk" }[] = [
  { re: /\bgaslini\b/, city: "Genova", country: "it" },
  { re: /\bhumanitas\b/, city: "Milano", country: "it" },
  { re: /\bsan raffaele\b/, city: "Milano", country: "it" },
  { re: /\bieo\b|\bieo\b/, city: "Milano", country: "it" },
  { re: /\bifom\b/, city: "Milano", country: "it" },
  { re: /\bmonzino\b/, city: "Milano", country: "it" },
  { re: /\bmario negri\b/, city: "Milano", country: "it" },
  { re: /\bcandiolo\b/, city: "Torino", country: "it" },
  { re: /\biit\b|\bitalian institute of technology\b/, city: "Genova", country: "it" },
  { re: /\bsan martino\b/, city: "Genova", country: "it" },
  { re: /\bfrancis crick\b|\bucl\b|\bimperial college\b|\bkings? college\b|\bqueen mary\b/, city: "London", country: "uk" },
  { re: /\boxford\b/, city: "Oxford", country: "uk" },
  { re: /\bcambridge\b/, city: "Cambridge", country: "uk" },
  { re: /\bedinburgh\b/, city: "Edinburgh", country: "uk" },
  { re: /\bexeter\b/, city: "Exeter", country: "uk" },
  { re: /\bchieti\b|\bd.?annunzio\b/, city: "Chieti", country: "it" },
  { re: /\bcatanzaro\b|\bmagna graecia\b/, city: "Catanzaro", country: "it" },
  { re: /\baquila\b/, city: "L’Aquila", country: "it" },
];

function pinsForCountry(country: "it" | "uk"): MapPinXY[] {
  const base = UK_IT_MAP.countries[country]?.pins ?? [];
  const extra = EXTRA_CITY_PINS[country] ?? [];
  const byCity = new Map<string, MapPinXY>();
  for (const p of [...base, ...extra]) {
    if (!byCity.has(p.city)) byCity.set(p.city, { city: p.city, cx: p.cx, cy: p.cy });
  }
  return [...byCity.values()];
}

const PINS_IT = pinsForCountry("it");
const PINS_UK = pinsForCountry("uk");

function pinLookup(country: "it" | "uk", city: string): MapPinXY | null {
  const pins = country === "it" ? PINS_IT : PINS_UK;
  const want = normInstLabel(city);
  return pins.find((p) => normInstLabel(p.city) === want) ?? null;
}

const INSTITUTE_GEO_INDEX: InstituteGeo[] = (() => {
  const out: InstituteGeo[] = [];
  for (const g of UK_IT_MAP.groups) {
    const pin = pinLookup(g.country, g.city);
    if (!pin) continue;
    for (const inst of g.institutes) {
      out.push({
        name: inst.name,
        city: g.city,
        country: g.country,
        cx: pin.cx,
        cy: pin.cy,
      });
    }
  }
  return out;
})();

function inferCityFromName(
  institute: string,
  countryHint?: string,
): { city: string; country: "it" | "uk" } | null {
  const n = normInstLabel(institute);
  if (!n) return null;
  const hint = (countryHint || "").toLowerCase();
  const preferUk = hint === "uk" || hint.startsWith("uk") || hint === "gb";

  for (const rule of CITY_ALIAS_RULES) {
    if (rule.re.test(n)) return { city: rule.city, country: rule.country };
  }

  // "universita di X" / "universita degli studi di X" / "university of X"
  const uni = n.match(
    /\b(?:universita(?: degli studi)?(?: di)?|university of|univ of)\s+([a-z]+)\b/,
  );
  if (uni?.[1]) {
    const cityRaw = uni[1];
    const city =
      cityRaw === "milan"
        ? "Milano"
        : cityRaw === "rome"
          ? "Roma"
          : cityRaw === "turin"
            ? "Torino"
            : cityRaw === "florence"
              ? "Firenze"
              : cityRaw === "naples"
                ? "Napoli"
                : cityRaw === "genoa"
                  ? "Genova"
                  : cityRaw.charAt(0).toUpperCase() + cityRaw.slice(1);
    const country: "it" | "uk" = preferUk ? "uk" : "it";
    if (pinLookup(country, city) || pinLookup(country === "it" ? "uk" : "it", city)) {
      const resolvedCountry = pinLookup(country, city)
        ? country
        : country === "it"
          ? "uk"
          : "it";
      return { city: pinLookup(resolvedCountry, city)!.city, country: resolvedCountry };
    }
    // Still return inferred city even if pin coords are missing — caller may skip pin.
    return { city, country };
  }

  // Trailing ", City" / "– City"
  const trailing = institute.match(/[,–—-]\s*([A-Za-zÀ-ÿ' ]{3,40})\s*$/);
  if (trailing?.[1]) {
    const city = trailing[1].trim();
    const country: "it" | "uk" = preferUk ? "uk" : "it";
    if (pinLookup(country, city)) return { city: pinLookup(country, city)!.city, country };
  }

  // Bare city token inside the name
  for (const p of preferUk ? PINS_UK : [...PINS_IT, ...PINS_UK]) {
    const c = normInstLabel(p.city);
    if (c.length >= 4 && new RegExp(`\\b${c}\\b`).test(n)) {
      return {
        city: p.city,
        country: preferUk || PINS_UK.some((x) => x.city === p.city) && !PINS_IT.some((x) => x.city === p.city)
          ? "uk"
          : PINS_IT.some((x) => x.city === p.city)
            ? "it"
            : preferUk
              ? "uk"
              : "it",
      };
    }
  }
  return null;
}

function resolveInstituteGeo(institute: string, countryHint?: string): InstituteGeo | null {
  const want = normInstLabel(institute);
  if (!want) return null;
  const hint = (countryHint || "").toLowerCase();
  const pool = hint
    ? INSTITUTE_GEO_INDEX.filter((g) => g.country === hint || hint.startsWith(g.country))
    : INSTITUTE_GEO_INDEX;
  const candidates = pool.length ? pool : INSTITUTE_GEO_INDEX;
  const exact = candidates.find((g) => normInstLabel(g.name) === want);
  if (exact) return exact;
  const partial = candidates.find((g) => {
    const n = normInstLabel(g.name);
    return n.includes(want) || want.includes(n);
  });
  if (partial) return partial;
  const wantToks = want.split(" ").filter((t) => t.length > 3);
  let best: { geo: InstituteGeo; score: number } | null = null;
  for (const g of candidates) {
    const toks = new Set(normInstLabel(g.name).split(" ").filter((t) => t.length > 3));
    const score = wantToks.filter((t) => toks.has(t)).length;
    if (score >= 2 && (!best || score > best.score)) best = { geo: g, score };
  }
  if (best) return best.geo;

  const inferred = inferCityFromName(institute, countryHint);
  if (!inferred) return null;
  const pin = pinLookup(inferred.country, inferred.city);
  // Always keep the city for the institute list; pin coords are optional (map only).
  return {
    name: institute,
    city: pin?.city ?? inferred.city,
    country: inferred.country,
    cx: pin?.cx ?? 0,
    cy: pin?.cy ?? 0,
  };
}

export function TargetCoverageCountryMap({
  country,
  it,
  activeCities,
  instituteCount,
  selectedCity,
  onSelectCity,
  pinColor,
  entityNoun,
  countrySelected = false,
  countryMuted = false,
  onSelectCountry,
}: {
  country: "it" | "uk";
  it: boolean;
  activeCities: Set<string>;
  /** Institutes (or newcos) in this country for the selected target (truth count). */
  instituteCount: number;
  selectedCity: string | null;
  onSelectCity: (city: string | null) => void;
  pinColor: string;
  /** Override default institute wording (e.g. startups desk). */
  entityNoun?: { singular: { en: string; it: string }; plural: { en: string; it: string } };
  /** Country card is the active country filter. */
  countrySelected?: boolean;
  /** Soften the other map while a country filter is on. */
  countryMuted?: boolean;
  /** Click map card / land → toggle country filter (pins still pick a city). */
  onSelectCountry?: () => void;
}) {
  const meta = UK_IT_MAP.countries[country];
  const pins = country === "it" ? PINS_IT : PINS_UK;
  const lang = it ? "it" : "en";
  const chrome = ukItCountryChrome(country);
  const nounOne = entityNoun?.singular[lang] ?? (it ? "istituto" : "institute");
  const nounMany = entityNoun?.plural[lang] ?? (it ? "istituti" : "institutes");
  const selectCountry = () => {
    if (onSelectCountry) onSelectCountry();
    else onSelectCity(null);
  };
  return (
    <div
      role={onSelectCountry ? "button" : undefined}
      tabIndex={onSelectCountry ? 0 : undefined}
      aria-pressed={onSelectCountry ? countrySelected : undefined}
      className={`min-w-0 rounded-md border px-2 py-1.5 transition ${chrome.card} ${
        onSelectCountry ? "cursor-pointer hover:brightness-[0.98]" : ""
      } ${
        countrySelected
          ? "ring-2 ring-slate-800/45 shadow-sm"
          : countryMuted
            ? "opacity-55"
            : ""
      }`}
      onClick={onSelectCountry ? selectCountry : undefined}
      onKeyDown={
        onSelectCountry
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectCountry();
              }
            }
          : undefined
      }
    >
      <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted mb-0.5">
        {meta.label[lang]}
      </div>
      <p className="text-[10.5px] text-ink-muted m-0 mb-1 leading-snug normal-case font-medium">
        {instituteCount > 0
          ? it
            ? `${instituteCount} ${instituteCount === 1 ? nounOne : nounMany} · ${activeCities.size} ${activeCities.size === 1 ? "città" : "città"} sulla mappa`
            : `${instituteCount} ${instituteCount === 1 ? nounOne : nounMany} · ${activeCities.size} ${activeCities.size === 1 ? "city" : "cities"} on the map`
          : it
            ? `Nessun ${nounOne} su questo target`
            : `No ${nounMany} on this target`}
      </p>
      <svg
        viewBox={meta.viewBox}
        className="w-full h-auto max-h-[168px]"
        role="img"
        aria-label={meta.label[lang]}
        onClick={(e) => {
          e.stopPropagation();
          selectCountry();
        }}
      >
        {meta.land.map((d, i) => (
          <path
            key={i}
            d={d}
            fill={MAP_LAND_FILL}
            stroke={MAP_LAND_STROKE}
            strokeWidth={0.7}
          />
        ))}
        {pins.map((pin) => {
          const on = activeCities.has(pin.city);
          const selected = selectedCity === pin.city;
          const r = selected ? 7 : on ? 5.5 : 3.2;
          return (
            <g
              key={pin.city}
              role="button"
              tabIndex={0}
              opacity={on ? 1 : 0.18}
              className={on ? "cursor-pointer" : "pointer-events-none"}
              onClick={(e) => {
                e.stopPropagation();
                if (!on) return;
                onSelectCity(selected ? null : pin.city);
              }}
              onKeyDown={(e) => {
                if (!on) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectCity(selected ? null : pin.city);
                }
              }}
            >
              <circle cx={pin.cx} cy={pin.cy} r={r + 6} fill="transparent" />
              <circle
                cx={pin.cx}
                cy={pin.cy}
                r={r}
                fill={on ? pinColor : "#94a3b8"}
                stroke={selected ? "#0f172a" : "#fff"}
                strokeWidth={selected ? 1.6 : 0.9}
              />
              {on ? (
                <text
                  x={pin.cx}
                  y={pin.cy - r - 3}
                  textAnchor="middle"
                  style={{
                    fontSize: 8,
                    fontWeight: 600,
                    fill: "#334155",
                    pointerEvents: "none",
                  }}
                >
                  {pin.city}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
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
  const [selectedInstitute, setSelectedInstitute] = useState<string | null>(null);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const researchersRef = useRef<HTMLDivElement | null>(null);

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
      fill:
        t.status === "novel"
          ? "#7c3aed"
          : PIE_COLORS[i % PIE_COLORS.length]!,
      stage: t.stage,
      status: t.status,
      note: t.note || t.pathway || "",
      links: t.links,
      institutes: t.institutes,
    };
  });

  const selected = chartData.find((d) => d.id === selectedId) ?? null;

  const instituteRows = useMemo(() => {
    if (!selected) return [];
    const byInst = new Map<
      string,
      {
        institute: string;
        country: string;
        city: string | null;
        geo: InstituteGeo | null;
        n: number;
      }
    >();
    for (const l of selected.links) {
      const key = l.institute;
      const geo = resolveInstituteGeo(l.institute, l.country);
      const prev = byInst.get(key);
      if (prev) {
        prev.n += 1;
      } else {
        byInst.set(key, {
          institute: l.institute,
          country: l.country,
          city: geo?.city ?? null,
          geo,
          n: 1,
        });
      }
    }
    return [...byInst.values()].sort(
      (a, b) =>
        a.country.localeCompare(b.country) ||
        (a.city || "").localeCompare(b.city || "") ||
        a.institute.localeCompare(b.institute),
    );
  }, [selected]);

  const citiesIt = useMemo(() => {
    const s = new Set<string>();
    for (const row of instituteRows) {
      if ((row.geo?.country === "it" || row.country === "it") && row.city && pinLookup("it", row.city)) {
        s.add(row.city);
      }
    }
    return s;
  }, [instituteRows]);

  const citiesUk = useMemo(() => {
    const s = new Set<string>();
    for (const row of instituteRows) {
      if ((row.geo?.country === "uk" || row.country === "uk") && row.city && pinLookup("uk", row.city)) {
        s.add(row.city);
      }
    }
    return s;
  }, [instituteRows]);

  const instCountIt = useMemo(
    () => instituteRows.filter((r) => r.country === "it" || r.geo?.country === "it").length,
    [instituteRows],
  );
  const instCountUk = useMemo(
    () => instituteRows.filter((r) => r.country === "uk" || r.geo?.country === "uk").length,
    [instituteRows],
  );

  const visibleInstitutes = useMemo(() => {
    if (!selectedCity) return instituteRows;
    return instituteRows.filter((r) => r.city === selectedCity);
  }, [instituteRows, selectedCity]);

  const researchersForInstitute = useMemo(() => {
    if (!selected || !selectedInstitute) return [];
    return selected.links.filter((l) => l.institute === selectedInstitute);
  }, [selected, selectedInstitute]);

  useEffect(() => {
    setSelectedInstitute(null);
    setSelectedCity(null);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedCity || !selectedInstitute) return;
    const stillVisible = instituteRows.some(
      (r) => r.institute === selectedInstitute && r.city === selectedCity,
    );
    if (!stillVisible) setSelectedInstitute(null);
  }, [selectedCity, selectedInstitute, instituteRows]);

  useEffect(() => {
    if (!selectedInstitute || !researchersRef.current) return;
    researchersRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedInstitute]);

  const pickTarget = (id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
  };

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
              ? "1) Clicca un target → università su mappa IT/UK · 2) clicca l'istituto → tabella ricercatori · 3) clicca il nome → deep dive."
              : "1) Click a target → universities on the IT/UK map · 2) click the institute → researchers table · 3) click the name → deep dive."}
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

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,200px)_minmax(0,0.95fr)_minmax(0,1.15fr)] gap-3 items-start">
        <div className="min-w-0 h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={80}
                paddingAngle={1.4}
                style={{ cursor: "pointer" }}
                onClick={(_, idx) => {
                  const row = chartData[idx];
                  if (!row) return;
                  pickTarget(row.id);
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
                  return [`${value} · ${p?.pct ?? 0}%`, p?.name || ""];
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
                onClick={() => pickTarget(t.id)}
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
                    {t.status === "used"
                      ? " · SoC"
                      : t.status === "novel"
                        ? " · novel targets"
                        : " · pipeline"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <TargetCoverageCountryMap
            country="it"
            it={it}
            activeCities={selected ? citiesIt : new Set()}
            instituteCount={selected ? instCountIt : 0}
            selectedCity={selectedCity}
            onSelectCity={setSelectedCity}
            pinColor={selected?.fill || "#2a78d6"}
          />
          <TargetCoverageCountryMap
            country="uk"
            it={it}
            activeCities={selected ? citiesUk : new Set()}
            instituteCount={selected ? instCountUk : 0}
            selectedCity={selectedCity}
            onSelectCity={setSelectedCity}
            pinColor={selected?.fill || "#2a78d6"}
          />
          {!selected ? (
            <p className="sm:col-span-2 text-[11px] text-ink-muted m-0 leading-snug">
              {it
                ? "Seleziona un target: sotto vedi tutti gli istituti; i pin sulla mappa sono le città dove stanno."
                : "Select a target: the list below has every institute; map pins are the cities where they sit."}
            </p>
          ) : (
            <p className="sm:col-span-2 text-[11px] text-ink-muted m-0 leading-snug">
              {it
                ? `Sul target ci sono ${instituteRows.length} istituti (${instCountIt} IT · ${instCountUk} UK) in ${citiesIt.size + citiesUk.size} città. I pin = città, non il conteggio istituti.`
                : `This target has ${instituteRows.length} institutes (${instCountIt} IT · ${instCountUk} UK) across ${citiesIt.size + citiesUk.size} cities. Pins = cities, not institute count.`}
            </p>
          )}
        </div>
      </div>

      {selected ? (
        <div className="mt-3 rounded-lg border border-[rgb(var(--accent))]/35 bg-[rgb(var(--accent))]/5 px-3 py-2.5">
          <div className="flex items-start justify-between gap-2 flex-wrap mb-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0">
                {it ? "Università / istituti sul target" : "Universities / institutes on this target"}
              </p>
              <h4 className="text-[14px] font-semibold m-0 text-ink mt-0.5">{selected.name}</h4>
              <p className="text-[11.5px] text-ink-muted m-0 mt-0.5">
                {instituteRows.length} {it ? "istituti" : "institutes"} ·{" "}
                {citiesIt.size + citiesUk.size} {it ? "città" : "cities"} ·{" "}
                {selected.links.length} {it ? "ricercatori" : "researchers"}
                {selectedCity ? ` · filtro ${selectedCity}` : ""}
              </p>
            </div>
            <button
              type="button"
              className="text-[11px] border border-[rgb(var(--border))] rounded-md px-2 py-0.5 text-ink-muted hover:bg-white"
              onClick={() => {
                setSelectedId(null);
                setSelectedInstitute(null);
                setSelectedCity(null);
              }}
            >
              {it ? "Chiudi" : "Close"}
            </button>
          </div>

          <ul className="m-0 p-0 list-none grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[200px] overflow-y-auto mb-2">
            {visibleInstitutes.map((row) => {
              const chrome = ukItCountryChrome(row.country);
              const on = selectedInstitute === row.institute;
              return (
                <li key={row.institute}>
                  <button
                    type="button"
                    className={`w-full text-left rounded-md border px-2.5 py-2 ${
                      on ? chrome.headerOpen : chrome.header
                    }`}
                    onClick={() =>
                      setSelectedInstitute(on ? null : row.institute)
                    }
                    aria-pressed={on}
                  >
                    <span className="text-[12px] font-semibold text-ink block leading-snug">
                      {row.institute}
                    </span>
                    <span className="text-[10.5px] text-ink-muted mt-0.5 block">
                      <span
                        className={`inline-block rounded px-1 py-0 text-[10px] font-semibold mr-1 ${chrome.badge}`}
                      >
                        {row.country.toUpperCase()}
                      </span>
                      {row.city || (it ? "città n/d" : "city n/a")} · {row.n}{" "}
                      {it ? "ricercatori" : "researchers"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {selectedInstitute ? (
            <div
              ref={researchersRef}
              className="rounded-md border border-[rgb(var(--border))]/50 bg-white px-2.5 py-2"
            >
              <div className="flex items-baseline justify-between gap-2 flex-wrap mb-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0">
                  {it ? "Ricercatori · " : "Researchers · "}
                  <span className="normal-case text-ink font-semibold">
                    {selectedInstitute}
                  </span>
                </p>
                <span className="text-[11px] text-ink-muted tabular-nums">
                  {researchersForInstitute.length}
                </span>
              </div>
              <div className="overflow-x-auto max-h-[280px] overflow-y-auto">
                <table className="w-full text-left text-[12px] border-collapse min-w-[520px]">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wide text-ink-muted border-b border-[rgb(var(--border))]/45">
                      <th className="py-1.5 pr-2 font-semibold">
                        {it ? "Ricercatore" : "Researcher"}
                      </th>
                      <th className="py-1.5 pr-2 font-semibold">Modality</th>
                      <th className="py-1.5 pr-2 font-semibold">
                        {it ? "Stadio" : "Stage"}
                      </th>
                      <th className="py-1.5 font-semibold">
                        {it ? "Focus / asset" : "Focus / asset"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {researchersForInstitute.map((l) => (
                      <tr
                        key={`${l.institute}-${l.person.name}`}
                        className="border-t border-[rgb(var(--border))]/35 align-top"
                      >
                        <td className="py-1.5 pr-2">
                          <button
                            type="button"
                            className="text-left font-semibold text-[rgb(var(--accent))] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            onClick={() =>
                              onOpenScout(
                                l.institute,
                                l.person.name,
                                l.person.platformId,
                              )
                            }
                          >
                            {l.person.name}
                          </button>
                          <div className="text-[10.5px] text-ink-muted mt-0.5">
                            {it ? "Apri deep dive" : "Open deep dive"} →
                          </div>
                        </td>
                        <td className="py-1.5 pr-2 text-ink">
                          {l.person.modality || "—"}
                        </td>
                        <td className="py-1.5 pr-2 text-ink">
                          {deskStageLabel(l.person.devStage, it)}
                        </td>
                        <td className="py-1.5 text-ink min-w-0">
                          <ResearcherAssetLines
                            person={l.person}
                            fallbackTarget={selected.name}
                            it={it}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!laneId ? (
                <p className="text-[11px] text-ink-muted m-0 mt-2">
                  {it
                    ? "Lane Scout non mappata — deep dive potrebbe non aprire il focus."
                    : "Scout lane not mapped — deep dive may not focus correctly."}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-[11.5px] text-ink-muted m-0">
              {it
                ? "Clicca un istituto (o un pin città) per aprire la tabella ricercatori."
                : "Click an institute (or a city pin) to open the researchers table."}
            </p>
          )}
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
        <table className="w-full text-left text-[12px] border-collapse min-w-[1280px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-ink-muted border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/40">
              <th className="px-2.5 py-1.5 font-medium">Asset</th>
              <th className="px-2.5 py-1.5 font-medium">{it ? "Società" : "Company"}</th>
              <th className="px-2.5 py-1.5 font-medium">Modality</th>
              <th className="px-2.5 py-1.5 font-medium">Target/s</th>
              <th className="px-2.5 py-1.5 font-medium">MoA</th>
              <th className="px-2.5 py-1.5 font-medium">
                {it ? "Strategia clinica" : "Clinical strategy"}
              </th>
              <th className="px-2.5 py-1.5 font-medium">
                {it ? "Grandezza studio" : "Study size"}
              </th>
              <th className="px-2.5 py-1.5 font-medium">Readouts</th>
              <th className="px-2.5 py-1.5 font-medium">
                {it ? "Completion" : "Completion"}
              </th>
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
              rows.map((r) => {
                const sizeBits: string[] = [];
                if (r.enrollment != null && r.enrollment > 0) {
                  sizeBits.push(`N=${r.enrollment.toLocaleString("en-US")}`);
                }
                if (r.centers != null && r.centers > 0) {
                  sizeBits.push(
                    `${r.centers} ${it ? "centri" : "centers"}`,
                  );
                }
                const completionLabel = r.completionDate || "—";
                const completionEl =
                  r.href && r.completionDate ? (
                    <a
                      href={r.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={
                        r.completionBeforeLoe
                          ? "font-bold text-[#c2410c] hover:underline"
                          : "text-[rgb(var(--accent))] hover:underline"
                      }
                      title={
                        r.completionBeforeLoe
                          ? it
                            ? "Completion prima della LOE cliff"
                            : "Completion before cliff LOE"
                          : r.nctId || undefined
                      }
                    >
                      {completionLabel}
                    </a>
                  ) : (
                    <span
                      className={
                        r.completionBeforeLoe
                          ? "font-bold text-[#c2410c]"
                          : undefined
                      }
                    >
                      {completionLabel}
                    </span>
                  );
                return (
                  <tr
                    key={`${r.name}-${r.co}-${r.phase}-${r.nctId || ""}`}
                    className="border-b border-[rgb(var(--border))]/25 last:border-0 align-top"
                  >
                    <td className="px-2.5 py-2 font-medium text-ink min-w-[140px]">
                      {r.name}
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[rgb(var(--accent))]/15 text-black">
                          {r.phase}
                        </span>
                        {r.fromCtgov ? (
                          <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#7c3aed22] text-[#5b21b6]">
                            CT.gov
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted whitespace-nowrap">
                      {r.co}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted">{r.modality}</td>
                    <td className="px-2.5 py-2 text-ink-muted">{r.target}</td>
                    <td className="px-2.5 py-2 text-ink-muted leading-snug">
                      {r.moa}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted leading-snug min-w-[160px]">
                      {r.strategySummary || "—"}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted whitespace-nowrap">
                      {sizeBits.length ? sizeBits.join(" · ") : "—"}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted leading-snug min-w-[140px]">
                      {r.readouts || "—"}
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">{completionEl}</td>
                    <td className="px-2.5 py-2 text-ink-muted leading-snug">
                      {r.efficacy || r.note || "—"}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted leading-snug">
                      {r.safety || "—"}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted leading-snug">
                      {r.indications.length ? r.indications.join(" · ") : "—"}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={12} className="px-2.5 py-3 text-ink-muted">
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
  const [ctgovTrials, setCtgovTrials] = useState<LoeIndicationTrial[]>([]);
  const [ctgovMeta, setCtgovMeta] = useState<{
    loading: boolean;
    count: number;
    cached: boolean;
    error: string | null;
  }>({ loading: true, count: 0, cached: false, error: null });

  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [indicationName]);

  useEffect(() => {
    let cancelled = false;
    setCtgovMeta({ loading: true, count: 0, cached: false, error: null });
    setCtgovTrials([]);
    fetchLoeIndicationTrials(indicationName)
      .then((payload) => {
        if (cancelled) return;
        setCtgovTrials(payload.trials ?? []);
        setCtgovMeta({
          loading: false,
          count: payload.count ?? payload.trials?.length ?? 0,
          cached: Boolean(payload.cached),
          error: payload.error || null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCtgovTrials([]);
        setCtgovMeta({
          loading: false,
          count: 0,
          cached: false,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      cancelled = true;
    };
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

  const cliffLoeYear = useMemo(() => {
    const expiryBits = loeDrugs.flatMap((d) => [
      d.row?.expiry,
      ...(d.detail?.indications?.map(() => d.row?.expiry) ?? []),
    ]);
    return earliestLoeYear(expiryBits);
  }, [loeDrugs]);

  const competitionByPhase = useMemo(() => {
    const buckets: Record<PhaseBucket, CompDeskRow[]> = { ph3: [], ph2: [], ph1: [] };
    const seen = new Set<string>();
    const usedNcts = new Set<string>();

    const attachTrial = (
      row: CompDeskRow,
      trial: LoeIndicationTrial | null,
    ): CompDeskRow => {
      if (!trial) return row;
      usedNcts.add(trial.nctId);
      const completion =
        trial.primaryCompletion || trial.completion || null;
      return {
        ...row,
        nctId: trial.nctId,
        href: trial.href,
        strategySummary: trial.strategySummary || row.strategySummary,
        enrollment: trial.enrollment,
        centers: trial.facilityCount,
        readouts: trial.primaryOutcomes?.length
          ? trial.primaryOutcomes.join(" · ")
          : row.readouts,
        completionDate: completion,
        completionBeforeLoe: completionBeforeLoe(completion, cliffLoeYear),
        co:
          row.co && row.co !== "—"
            ? row.co
            : trial.leadSponsor || row.co,
        phase: trial.phase || row.phase,
      };
    };

    const pushRow = (row: CompDeskRow) => {
      const key = normName(row.name);
      if (seen.has(key)) return;
      seen.add(key);
      const trial = bestTrialForAsset(row.name, row.co, ctgovTrials);
      const enriched = attachTrial(row, trial);
      buckets[phaseBucket(enriched.phase)].push(enriched);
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
      for (const c of d.detail?.competitorsPh1 ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Ph1",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
      for (const c of d.detail?.competitorsPreclinical ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Preclinical",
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
      for (const c of det?.competitorsPh1 ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Ph1",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
      for (const c of det?.competitorsPreclinical ?? []) {
        fromParts({
          name: c.name,
          co: c.co,
          phase: c.phase || "Preclinical",
          modality: c.modality,
          moa: c.moa,
          note: c.note,
          detail: lookupDetail(c.name),
        });
      }
    }

    // Append unmatched INDUSTRY CT.gov interventions as extra pipeline rows
    const industryExtras = ctgovTrials
      .filter(
        (t) =>
          !usedNcts.has(t.nctId) &&
          (t.leadSponsorClass === "INDUSTRY" || (t.enrollment || 0) >= 80),
      )
      .slice(0, 24);
    for (const t of industryExtras) {
      const drug = t.interventions[0] || t.briefTitle;
      const key = normName(drug);
      if (seen.has(key)) continue;
      seen.add(key);
      usedNcts.add(t.nctId);
      const completion = t.primaryCompletion || t.completion || null;
      const row: CompDeskRow = {
        name: drug,
        co: t.leadSponsor || "—",
        phase: t.phase || t.phaseBucket.toUpperCase(),
        modality: "—",
        moa: t.briefTitle.slice(0, 120),
        target: "—",
        efficacy: "",
        safety: "",
        indications: [indicationName],
        note: t.briefTitle,
        nctId: t.nctId,
        href: t.href,
        strategySummary: t.strategySummary,
        enrollment: t.enrollment,
        centers: t.facilityCount,
        readouts: t.primaryOutcomes?.join(" · ") || "",
        completionDate: completion,
        completionBeforeLoe: completionBeforeLoe(completion, cliffLoeYear),
        fromCtgov: true,
      };
      buckets[t.phaseBucket].push(row);
    }

    return buckets;
  }, [map.challengers, area, loeDrugs, indicationName, ctgovTrials, cliffLoeYear]);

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
            const divePerson = {
              ...person,
              products: selectDeepDiveProducts(person),
            };
            const productNames = (divePerson.products ?? []).map((p) => p.name).filter(Boolean);
            const topicBlob = [
              focus,
              person.role || "",
              fe?.focus || "",
              ...productNames,
              ...(divePerson.products ?? []).flatMap((p) => [
                p.targetProtein?.en || "",
                p.pathway?.en || "",
                p.indication?.en || "",
                p.moa?.en || "",
              ]),
            ]
              .filter(Boolean)
              .join(" · ");
            const { modality, devStage } = modalityFromPerson(divePerson, platId, lang);
            const asset = productFieldsFromPerson(divePerson, lang, fe?.patents ?? null);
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
        // On-topic founders with patents and/or recent high-IF papers.
        for (const fe of founders?.experts ?? []) {
          if (block.people.some((p) => normName(p.name) === normName(fe.name))) continue;
          const hint = {
            patents: fe.patents,
            recentPublications: fe.recentPublications,
          };
          const stub = {
            name: fe.name,
            role: fe.title || "",
            focus: fe.focus || "",
            products: [],
            correspondingPapers: [],
            inventorPatents: [],
          } as Parameters<typeof personFitsLaneDesk>[0];
          if (!personFitsLaneDesk(stub, ctx, hint)) continue;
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
    const mapped: TargetWithPeople[] = indicationTargets.map((t) => {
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

    // 3) Novel targets — on-topic researchers whose product/target is not one of
    // the named SoC / pipeline proteins (catch-all for other approaches).
    const claimed = new Set<string>();
    for (const t of mapped) {
      for (const l of t.links) {
        claimed.add(`${normName(l.person.name)}::${normName(l.institute)}`);
      }
    }
    const novelLinks: { institute: string; country: string; person: DeskPerson }[] = [];
    const novelSeen = new Set<string>();
    for (const inst of instituteBlocks) {
      for (const person of inst.people) {
        const key = `${normName(person.name)}::${normName(inst.institute)}`;
        if (claimed.has(key) || novelSeen.has(key)) continue;
        // Prefer assets that name a different protein / product / MoA.
        const hasDistinctTarget = Boolean(
          (person.targetProtein || "").trim() ||
            (person.productName || "").trim() ||
            person.productNames.length > 0 ||
            (person.moa || "").trim() ||
            person.approachKind === "innovative",
        );
        if (!hasDistinctTarget && !(person.focus || "").trim()) continue;
        novelSeen.add(key);
        novelLinks.push({ institute: inst.institute, country: inst.country, person });
      }
    }
    novelLinks.sort(
      (a, b) =>
        (b.person.hIndex ?? -1) - (a.person.hIndex ?? -1) ||
        a.institute.localeCompare(b.institute),
    );
    if (novelLinks.length === 0) return mapped;

    const novelTarget: TargetWithPeople = {
      id: "novel-targets",
      name: it ? "Novel targets" : "Novel targets",
      pathway: it
        ? "Altre proteine / modality oltre SoC e pipeline nominata"
        : "Other proteins / modalities beyond named SoC & pipeline",
      stage: "discovery",
      status: "novel",
      note: it
        ? "Catch-all: approcci UK/IT sull'indicazione che targettano proteine diverse da quelle nelle fette SoC/pipeline."
        : "Catch-all: UK/IT approaches on this indication that target proteins other than the named SoC/pipeline slices.",
      keywords: [],
      links: novelLinks,
      institutes: [...new Set(novelLinks.map((l) => l.institute))],
    };
    return [...mapped, novelTarget];
  }, [indicationTargets, instituteBlocks, it]);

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

      {/* A2 — Target coverage pies (SoC + pipeline); click slice → researcher cards */}
      <div>
        <h3 className="text-[14px] font-semibold m-0 text-ink mb-1">
          {it
            ? "A2 · Target SoC, pipeline e novel — copertura UK/IT"
            : "A2 · SoC, pipeline & novel targets — UK/IT coverage"}
        </h3>
        <p className="text-[12px] text-ink-muted mt-0 mb-3 leading-relaxed">
          {it
            ? "SoC e pipeline nominata + fetta Novel targets. Clicca un target → università su mappa IT/UK → istituto → tabella ricercatori → deep dive."
            : "Named SoC & pipeline plus Novel targets. Click a target → universities on the IT/UK map → institute → researchers table → deep dive."}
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
              ? "Challenger curati + CT.gov per disease (strategia, N/centri, readouts, completion). Completion in rosso grassetto se prima della LOE cliff."
              : "Curated challengers + CT.gov by disease (strategy, N/sites, readouts, completion). Completion in bold red if before cliff LOE."}
          </p>
          <p className="text-[11px] text-ink-muted m-0 mt-1 font-mono">
            {ctgovMeta.loading
              ? it
                ? "CT.gov · caricamento…"
                : "CT.gov · loading…"
              : ctgovMeta.error
                ? `CT.gov · error: ${ctgovMeta.error}`
                : `CT.gov · ${ctgovMeta.count} trials${
                    ctgovMeta.cached ? " · cached" : ""
                  }${
                    cliffLoeYear != null
                      ? ` · cliff LOE ≤${cliffLoeYear}`
                      : ""
                  }`}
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

      <p className="text-[11px] text-ink-muted/80 m-0 leading-relaxed">
        {DETAILS.disclaimer[lang]}
      </p>
    </section>
  );
}
