/**
 * Vi26 Top 6 desk — six therapeutic areas of interest (LOE franchises + Alzheimer),
 * incumbents losing exclusivity vs. most aggressive challengers.
 * Click a product → clinical/competitive detail card.
 * Click an indication in the sunburst legend → UK & Italy institutes /
 * researchers → Next Gen Scout deep dive.
 */
import { useMemo, useState, type ReactNode } from "react";
import raw from "../sheet/vi26Top5Dataset.json";
import detailsRaw from "../sheet/vi26Top5ProductDetails.json";
import scoutRaw from "../sheet/nextGenScoutDataset.json";
import foundersRaw from "../sheet/vi26FoundersDataset.json";
import indicationLaneMapRaw from "../sheet/top5IndicationLaneMap.json";
import type { NextGenScoutDataset, NextGenSupplyNode } from "../sheet/nextGenScoutMeta";
import { personFitsLaneDesk } from "../sheet/nextGenAssetSignal";
import { AppModal, AppModalCloseButton } from "./AppModal";
import { DeskPageScroll } from "./DeskPageScroll";
import { IndicationLoeDesk } from "./IndicationLoeDesk";

const SCOUT = scoutRaw as NextGenScoutDataset;
type FoundersExpertLite = {
  name: string;
  title?: string;
  focus?: string;
  patents?: number | null;
  recentPublications?: Array<{ year?: number | null; title?: string; venue?: string }>;
};
const FOUNDERS_BY_NAME = new Map(
  (
    (foundersRaw as { institutes: { name: string; experts: FoundersExpertLite[] }[] })
      .institutes ?? []
  ).map((i) => [i.name, i] as const),
);

/** Top researchers counted per institute on the Top 6 coverage legend. */
const TOP_RESEARCHERS_PER_INSTITUTE = 20;

/** Top-5 sunburst indication label → Next Gen Scout lane id(s). */
const INDICATION_TO_LANES = indicationLaneMapRaw as Record<string, string[]>;

function researchersForInstitute(
  node: NextGenSupplyNode,
  lane: { id: string; top5Area: string; cliffKey: string; label: { en: string } },
  indicationName?: string,
): number {
  const founders = FOUNDERS_BY_NAME.get(node.institute);
  const expertByNorm = new Map(
    (founders?.experts ?? []).map((e) => [e.name.trim().toLowerCase(), e] as const),
  );
  const ctx = {
    laneId: lane.id,
    top5Area: lane.top5Area,
    cliffKey: lane.cliffKey,
    labelEn: lane.label.en,
    indicationName,
  };
  const seen = new Set<string>();
  for (const block of Object.values(node.evidence || {})) {
    for (const p of block?.people || []) {
      const n = (p.name || "").trim().toLowerCase();
      if (!n) continue;
      const fe = expertByNorm.get(n);
      if (!personFitsLaneDesk(p, ctx, fe ?? null)) continue;
      seen.add(n);
    }
  }
  for (const e of founders?.experts ?? []) {
    if (seen.size >= TOP_RESEARCHERS_PER_INSTITUTE) break;
    const n = (e.name || "").trim().toLowerCase();
    if (!n || seen.has(n)) continue;
    const hint = {
      patents: e.patents,
      recentPublications: e.recentPublications,
    };
    const stub = { name: e.name, role: e.title || "", focus: e.focus || "" };
    if (!personFitsLaneDesk(stub, ctx, hint)) continue;
    seen.add(n);
  }
  return Math.min(TOP_RESEARCHERS_PER_INSTITUTE, seen.size);
}

function coverageForIndication(name: string): { institutes: number; researchers: number } | null {
  const laneIds = INDICATION_TO_LANES[name];
  if (!laneIds?.length) return null;
  const lanes = SCOUT.lanes.filter((l) => laneIds.includes(l.id));
  if (!lanes.length) return null;
  const instNames = new Set<string>();
  let researchers = 0;
  for (const lane of lanes) {
    for (const node of lane.supply) {
      if (instNames.has(node.institute)) continue;
      const nRes = researchersForInstitute(node, lane, name);
      if (nRes <= 0) continue;
      instNames.add(node.institute);
      researchers += nRes;
    }
  }
  return { institutes: instNames.size, researchers };
}

type Threat = "High" | "Medium" | "Watch";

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
  threat: Threat | string;
  note: string;
};

type Area = {
  k: string;
  bnLabel: string;
  sub: string;
  color: string;
  incumbents: Incumbent[];
  challengers: Challenger[];
};

type Top5Dataset = {
  asof: string;
  title: { en: string; it: string };
  lead: { en: string; it: string };
  tiles: { b: string; s: string }[];
  exposed: { co: string; pct: string; note: string }[];
  legend: { area: string; items: { name: string; bn: string }[] }[];
  areas: Area[];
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
  area: string;
  modality: string;
  moa: string;
  target: string;
  summary?: string;
  indications: IndicationDetail[];
  competitorsPh2: PipelineComp[];
  competitorsPh3: PipelineComp[];
  /** Named Phase I / Phase 1/2 assets. Omitted when the desk has not mapped them. */
  competitorsPh1?: PipelineComp[];
  /** Named preclinical / IND-enabling assets, not yet a registered trial. */
  competitorsPreclinical?: PipelineComp[];
};

type ProductDetailsFile = {
  asof: string;
  disclaimer: { en: string; it: string };
  byId: Record<string, ProductDetail>;
  nameToId: Record<string, string>;
};

const D = raw as Top5Dataset;
const DETAILS = detailsRaw as ProductDetailsFile;

function lookupDetail(name: string): ProductDetail | null {
  const id = DETAILS.nameToId[name];
  if (!id) return null;
  return DETAILS.byId[id] ?? null;
}

/** Vi26 Top-6 palette. */
const AREA_COLOR: Record<string, string> = {
  "Oncology & haem-onc": "#2a78d6",
  "Cardiovascular & renal": "#eb6834",
  "Immunology & dermatology": "#1baf7a",
  "Diabetes & obesity": "#eda100",
  "Neuroscience & psychiatry": "#4a3aa7",
  "Alzheimer & neurodegeneration": "#0e7490",
};

const OUTER_OPACITY = [1, 0.78, 0.58, 0.42, 0.3, 0.22];

const THREAT_STYLE: Record<string, { bg: string; fg: string }> = {
  High: { bg: "#c2410c", fg: "#fff" },
  Medium: { bg: "#d97706", fg: "#1b1400" },
  Watch: { bg: "#64748b", fg: "#fff" },
};

function parseBn(rawBn: string): number {
  const n = Number(String(rawBn).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function polar(cx: number, cy: number, r: number, a: number) {
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** Donut-slice path; angles in radians, 0 = east, clockwise positive like canvas. */
function arcSlice(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p0 = polar(cx, cy, r1, a0);
  const p1 = polar(cx, cy, r1, a1);
  const p2 = polar(cx, cy, r0, a1);
  const p3 = polar(cx, cy, r0, a0);
  return [
    `M${p0.x.toFixed(2)},${p0.y.toFixed(2)}`,
    `A${r1},${r1} 0 ${large} 1 ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`,
    `L${p2.x.toFixed(2)},${p2.y.toFixed(2)}`,
    `A${r0},${r0} 0 ${large} 0 ${p3.x.toFixed(2)},${p3.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function ThreatPill({ t }: { t: string }) {
  const s = THREAT_STYLE[t] ?? (t === "Defence" ? { bg: "#2563eb", fg: "#fff" } : THREAT_STYLE.Watch);
  return (
    <span
      className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ background: s.bg, color: s.fg }}
    >
      {t}
    </span>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted mb-0.5">
        {label}
      </div>
      <div className="text-[12.5px] text-ink leading-snug">{children}</div>
    </div>
  );
}

function CompTable({
  rows,
  it,
  empty,
}: {
  rows: PipelineComp[];
  it: boolean;
  empty: string;
}) {
  if (!rows.length) {
    return <p className="text-[12px] text-ink-muted m-0">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-[rgb(var(--border))]/60">
      <table className="w-full text-left text-[12px] border-collapse min-w-[560px]">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-ink-muted border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/40">
            <th className="px-2.5 py-1.5 font-medium">{it ? "Prodotto" : "Product"}</th>
            <th className="px-2.5 py-1.5 font-medium">{it ? "Azienda" : "Company"}</th>
            <th className="px-2.5 py-1.5 font-medium">Phase</th>
            <th className="px-2.5 py-1.5 font-medium">Modality</th>
            <th className="px-2.5 py-1.5 font-medium">MoA / target</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={`${r.name}-${r.co}-${r.phase}`}
              className="border-b border-[rgb(var(--border))]/25 last:border-0 align-top"
            >
              <td className="px-2.5 py-2 text-ink font-medium">
                {r.name}
                {r.note ? (
                  <div className="text-[11px] text-ink-muted font-normal mt-0.5">{r.note}</div>
                ) : null}
              </td>
              <td className="px-2.5 py-2 text-ink-muted whitespace-nowrap">{r.co}</td>
              <td className="px-2.5 py-2">
                <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[rgb(var(--accent))]/15 text-ink">
                  {r.phase}
                </span>
              </td>
              <td className="px-2.5 py-2 text-ink-muted">{r.modality}</td>
              <td className="px-2.5 py-2 text-ink-muted">{r.moa}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductDetailModal({
  open,
  detail,
  it,
  onClose,
}: {
  open: boolean;
  detail: ProductDetail | null;
  it: boolean;
  onClose: () => void;
}) {
  if (!detail) return null;
  return (
    <AppModal
      open={open}
      onClose={onClose}
      aria-label={detail.brand}
      panelClassName="w-[min(920px,96vw)] rounded-[12px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] shadow-xl flex flex-col"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2 border-b border-[rgb(var(--border))]/50">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[18px] font-semibold m-0 text-ink">{detail.brand}</h2>
            <span className="text-[11px] rounded-full px-2 py-0.5 border border-[rgb(var(--border))] text-ink-muted">
              {detail.role === "incumbent"
                ? it
                  ? "Incumbent"
                  : "Incumbent"
                : it
                  ? "Challenger"
                  : "Challenger"}
            </span>
          </div>
          <p className="text-[12.5px] text-ink-muted mt-1 mb-0">
            {detail.inn} · {detail.co} · {detail.area}
          </p>
        </div>
        <AppModalCloseButton onClose={onClose} />
      </div>

      <div className="px-4 py-3 overflow-y-auto max-h-[min(78vh,820px)] flex flex-col gap-4">
        {detail.summary ? (
          <p className="text-[12.5px] text-ink-muted m-0 leading-relaxed">{detail.summary}</p>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-[rgb(var(--border))]/60 bg-[rgb(var(--bg-deep))]/30 px-3 py-2.5">
          <Field label="Modality">{detail.modality}</Field>
          <Field label={it ? "Meccanismo (MoA)" : "Mechanism (MoA)"}>{detail.moa}</Field>
          <Field label="Target">{detail.target}</Field>
        </div>

        <section>
          <h3 className="text-[13px] font-semibold m-0 text-ink mb-2">
            {it
              ? "Indicazioni · linea · eleggibilità · efficacia · side effects"
              : "Indications · line · eligibility · efficacy · side effects"}
          </h3>
          <div className="flex flex-col gap-2.5">
            {detail.indications.map((ind) => (
              <div
                key={ind.name}
                className="rounded-lg border border-[rgb(var(--border))]/60 px-3 py-2.5"
              >
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <b className="text-[13px] text-ink">{ind.name}</b>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[rgb(var(--accent))]">
                    {ind.line}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <Field label={it ? "% pazienti elegibili" : "% eligible patients"}>
                    {ind.eligiblePct}
                  </Field>
                  <Field label={it ? "Efficacia" : "Efficacy"}>{ind.efficacy}</Field>
                  <Field label="Side effects">{ind.sideEffects}</Field>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-[13px] font-semibold m-0 text-ink mb-2">
            {it
              ? "Competitor in corsa — Phase III"
              : "Competitors in the race — Phase III"}
          </h3>
          <CompTable
            rows={detail.competitorsPh3}
            it={it}
            empty={it ? "Nessun Ph3 mappato." : "No Ph3 competitors mapped."}
          />
        </section>

        <section>
          <h3 className="text-[13px] font-semibold m-0 text-ink mb-2">
            {it
              ? "Competitor in corsa — Phase II"
              : "Competitors in the race — Phase II"}
          </h3>
          <CompTable
            rows={detail.competitorsPh2}
            it={it}
            empty={it ? "Nessun Ph2 mappato." : "No Ph2 competitors mapped."}
          />
        </section>

        {(detail.competitorsPh1?.length ?? 0) > 0 ? (
          <section>
            <h3 className="text-[13px] font-semibold m-0 text-ink mb-2">
              {it
                ? "Competitor in corsa — Phase I"
                : "Competitors in the race — Phase I"}
            </h3>
            <CompTable rows={detail.competitorsPh1 ?? []} it={it} empty="" />
          </section>
        ) : null}

        {(detail.competitorsPreclinical?.length ?? 0) > 0 ? (
          <section>
            <h3 className="text-[13px] font-semibold m-0 text-ink mb-2">
              {it
                ? "Preclinical / IND-enabling identificati"
                : "Identified preclinical / IND-enabling"}
            </h3>
            <CompTable rows={detail.competitorsPreclinical ?? []} it={it} empty="" />
          </section>
        ) : null}

        <p className="text-[11px] text-ink-muted/80 m-0 leading-relaxed">
          {DETAILS.disclaimer[it ? "it" : "en"]}
        </p>
      </div>
    </AppModal>
  );
}

function ExpiringRevenueSunburst({
  it,
  onOpenIndication,
}: {
  it: boolean;
  /** Open LOE indication brief (drugs → competitors → institutes). */
  onOpenIndication?: (indicationName: string, areaName: string, bn: string) => void;
}) {
  const groups = useMemo(() => {
    return D.legend.map((g) => {
      const items = g.items.map((item, i) => ({
        ...item,
        v: parseBn(item.bn),
        opacity: OUTER_OPACITY[Math.min(i, OUTER_OPACITY.length - 1)],
      }));
      const total = items.reduce((s, x) => s + x.v, 0);
      return {
        area: g.area,
        color: AREA_COLOR[g.area] ?? "#64748b",
        total,
        items,
      };
    });
  }, []);

  const openIndication = (name: string, areaName: string, bn: string) => {
    if (!INDICATION_TO_LANES[name]?.length || !onOpenIndication) return;
    onOpenIndication(name, areaName, bn);
  };

  const grand = groups.reduce((s, g) => s + g.total, 0) || 1;
  const cx = 150;
  const cy = 150;
  // Match Vi26 HTML radii
  const inner0 = 52;
  const inner1 = 92;
  const outer0 = 95;
  const outer1 = 140;
  // Start at top (−π/2)
  let a = -Math.PI / 2;

  const innerPaths: {
    d: string;
    fill: string;
    title: string;
    key: string;
  }[] = [];
  const outerPaths: {
    d: string;
    fill: string;
    opacity: number;
    title: string;
    key: string;
  }[] = [];

  for (const g of groups) {
    const a0 = a;
    const a1 = a + (g.total / grand) * Math.PI * 2;
    const pct = Math.round((g.total / grand) * 100);
    innerPaths.push({
      key: g.area,
      d: arcSlice(cx, cy, inner0, inner1, a0, a1),
      fill: g.color,
      title: `${g.area}: $${g.total.toFixed(1)}bn (${pct}%)`,
    });
    let b = a0;
    for (const item of g.items) {
      const b1 = b + (item.v / grand) * Math.PI * 2;
      const ip = Math.round((item.v / grand) * 100);
      outerPaths.push({
        key: `${g.area}:${item.name}`,
        d: arcSlice(cx, cy, outer0, outer1, b, b1),
        fill: g.color,
        opacity: item.opacity,
        title: `${item.name}: $${item.v.toFixed(1)}bn (${ip}%)`,
      });
      b = b1;
    }
    a = a1;
  }

  return (
    <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4">
      <h2 className="text-[18px] font-semibold m-0 text-ink">
        {it
          ? "Dove siede il revenue in scadenza, per indicazione"
          : "Where the expiring revenue sits, by indication"}
      </h2>
      <p className="text-[12.5px] text-ink-muted mt-1 mb-4 max-w-[85ch]">
        {it
          ? "Clicca un'indicazione → farmaci LOE (revenue, tech, eleggibilità, efficacia, safety) → second-gen clinici/preclinici → istituti e ricercatori on-topic."
          : "Click an indication → LOE drugs (revenue, tech, eligibility, efficacy, safety) → clinical/preclinical second-gen → on-topic institutes and researchers."}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] gap-5 items-start">
        <div className="relative mx-auto w-full max-w-[340px]">
          <svg
            viewBox="0 0 300 300"
            className="w-full h-auto"
            role="img"
            aria-label={
              it
                ? "Breakdown del revenue in scadenza per indicazione"
                : "Breakdown of expiring revenue by indication"
            }
          >
            {innerPaths.map((p) => (
              <path key={p.key} d={p.d} fill={p.fill} opacity={0.92}>
                <title>{p.title}</title>
              </path>
            ))}
            {outerPaths.map((p) => (
              <path key={p.key} d={p.d} fill={p.fill} opacity={p.opacity}>
                <title>{p.title}</title>
              </path>
            ))}
            <circle cx={cx} cy={cy} r={44} fill="rgb(var(--panel-lab-card-bg))" />
            <text
              x={cx}
              y={cy - 6}
              textAnchor="middle"
              className="fill-[rgb(var(--ink))]"
              style={{ fontSize: 15, fontWeight: 700, fontFamily: "ui-monospace, monospace" }}
            >
              ${grand.toFixed(1)} bn
            </text>
            <text
              x={cx}
              y={cy + 12}
              textAnchor="middle"
              className="fill-[rgb(var(--ink-muted))]"
              style={{ fontSize: 11 }}
            >
              {it ? "in scadenza" : "expiring"}
            </text>
          </svg>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 min-w-0">
          <div className="sm:col-span-2 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-ink-muted mb-0.5">
            <span>
              <b className="font-mono text-ink">$bn</b>{" "}
              {it ? "revenue LOE" : "LOE revenue"}
            </span>
            <span>
              <b className="font-mono text-ink">ist</b>{" "}
              {it ? "istituti UK/IT" : "UK/IT institutes"}
            </span>
            <span>
              <b className="font-mono text-ink">ric</b>{" "}
              {it ? "ricercatori" : "researchers"}
            </span>
          </div>
          {groups.map((g) => (
            <div key={g.area}>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink m-0 mb-1.5">
                {g.area}
              </h3>
              <ul className="m-0 p-0 list-none space-y-1">
                {g.items.map((item) => {
                  const cov = coverageForIndication(item.name);
                  const mapped = Boolean(cov && INDICATION_TO_LANES[item.name]?.length);
                  const rowClass =
                    "grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 items-center text-[12.5px] w-full text-left rounded-md px-1 -mx-1 py-0.5";
                  const body = (
                    <>
                      <i
                        className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ background: g.color, opacity: item.opacity }}
                        aria-hidden
                      />
                      <span className="min-w-0 leading-snug text-ink">{item.name}</span>
                      <span className="font-mono text-[11.5px] tabular-nums text-ink shrink-0 whitespace-nowrap">
                        <b className="font-medium">
                          {item.bn.startsWith("$") ? item.bn : `$${item.bn}`}
                        </b>
                        <span className="text-ink-muted mx-1">·</span>
                        {cov ? (
                          <>
                            <span title={it ? "Istituti" : "Institutes"}>
                              {cov.institutes} {it ? "ist" : "inst"}
                            </span>
                            <span className="text-ink-muted mx-1">·</span>
                            <span title={it ? "Ricercatori" : "Researchers"}>
                              {cov.researchers} {it ? "ric" : "res"}
                            </span>
                          </>
                        ) : (
                          <span className="text-ink-muted" title={it ? "Non mappata" : "Not mapped"}>
                            – ist · – ric
                          </span>
                        )}
                      </span>
                    </>
                  );
                  return (
                    <li key={item.name} className="text-ink-muted">
                      {mapped ? (
                        <button
                          type="button"
                          className={`${rowClass} hover:bg-[rgb(var(--accent))]/10 hover:text-ink cursor-pointer`}
                          onClick={() => openIndication(item.name, g.area, item.bn)}
                          title={
                            it
                              ? "Apri brief LOE + competitor + istituti/ricercatori"
                              : "Open LOE brief + competitors + institutes/researchers"
                          }
                        >
                          {body}
                        </button>
                      ) : (
                        <div className={`${rowClass} opacity-70`}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Vi26Top5Page({
  it = false,
  onOpenScout,
}: {
  it?: boolean;
  /** Jump to Next Gen Scout deep dive after stashing researcher focus. */
  onOpenScout?: () => void;
}) {
  const lang = it ? "it" : "en";
  const [areaKey, setAreaKey] = useState(D.areas[0]?.k ?? "");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [selectedIndication, setSelectedIndication] = useState<{
    name: string;
    area: string;
    bn: string;
  } | null>(null);
  const area = useMemo(
    () => D.areas.find((a) => a.k === areaKey) ?? D.areas[0],
    [areaKey],
  );
  /** Companies with LOE / franchise exposure inside the selected vertical only. */
  const areaExposure = useMemo(() => {
    if (!area) return [] as { co: string; bn: number; pct: string; note: string }[];
    const areaTotal = Number(String(area.bnLabel).replace(/[^0-9.]/g, "")) || 0;
    const byCo = new Map<string, { bn: number; parts: string[] }>();
    for (const inc of area.incumbents) {
      const bn = Number(String(inc.bn).split("·")[0]?.trim()) || 0;
      const cur = byCo.get(inc.co) ?? { bn: 0, parts: [] };
      cur.bn += bn;
      cur.parts.push(`${inc.p} ($${bn.toFixed(1)}bn · ${inc.expiry})`);
      byCo.set(inc.co, cur);
    }
    return [...byCo.entries()]
      .map(([co, v]) => {
        const share =
          areaTotal > 0 ? Math.round((100 * v.bn) / areaTotal) : 0;
        return {
          co,
          bn: v.bn,
          pct: `${share}%`,
          note: v.parts.join("; "),
        };
      })
      .sort((a, b) => b.bn - a.bn);
  }, [area]);
  const selectedDetail = useMemo(
    () => (selectedName ? lookupDetail(selectedName) : null),
    [selectedName],
  );
  const openProduct = (name: string) => setSelectedName(name);

  return (
    <DeskPageScroll data-page="vi26Top5" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-5 py-5 pb-12 flex flex-col gap-5">
        <header>
          <h1 className="text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight m-0 text-ink">
            {D.title[lang]}
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] text-ink-muted max-w-[75ch] leading-relaxed">
            {D.lead[lang]}{" "}
            <span className="text-ink-muted/80">
              {it ? `Aggiornato ${D.asof}.` : `As of ${D.asof}.`}
            </span>
          </p>
        </header>

        <section
          className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-px rounded-[10px] overflow-hidden border border-[rgb(var(--border))] bg-[rgb(var(--border))]"
          aria-label="Summary"
        >
          {D.tiles.map((kpi) => (
            <div
              key={kpi.s}
              className="bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5 flex flex-col gap-0.5"
            >
              <b className="font-mono font-medium text-[22px] tabular-nums text-ink">
                {kpi.b}
              </b>
              <span className="text-[12px] text-ink-muted leading-snug">{kpi.s}</span>
            </div>
          ))}
        </section>

        <ExpiringRevenueSunburst
          it={it}
          onOpenIndication={(name, areaName, bn) =>
            setSelectedIndication({ name, area: areaName, bn })
          }
        />

        {selectedIndication ? (
          <IndicationLoeDesk
            indicationName={selectedIndication.name}
            loeBn={selectedIndication.bn}
            areaName={selectedIndication.area}
            it={it}
            onClose={() => setSelectedIndication(null)}
            onOpenScout={onOpenScout}
          />
        ) : null}

        <div
          className="sticky top-0 z-[5] -mx-1 px-1 py-2 flex flex-wrap gap-1.5 border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]"
          role="tablist"
          aria-label={it ? "Aree terapeutiche" : "Therapeutic areas"}
        >
          {D.areas.map((a) => {
            const on = a.k === area?.k;
            const color = AREA_COLOR[a.k] ?? a.color;
            return (
              <button
                key={a.k}
                type="button"
                role="tab"
                aria-selected={on}
                className={`text-[12.5px] rounded-md px-2.5 py-1.5 border transition-colors ${
                  on
                    ? "border-transparent text-white"
                    : "border-[rgb(var(--border))] text-ink bg-[rgb(var(--panel-lab-card-bg))] hover:bg-[rgb(var(--accent))]/10"
                }`}
                style={on ? { background: color } : undefined}
                onClick={() => setAreaKey(a.k)}
              >
                <span className="font-medium">{a.k}</span>
                <span className={`ml-1.5 tabular-nums ${on ? "opacity-90" : "text-ink-muted"}`}>
                  {a.bnLabel}
                </span>
              </button>
            );
          })}
        </div>

        {area && (
          <section className="flex flex-col gap-4">
            <div>
              <h2 className="text-[20px] font-semibold m-0 text-ink flex items-baseline gap-2 flex-wrap">
                <i
                  className="inline-block w-3 h-3 rounded-sm shrink-0"
                  style={{ background: AREA_COLOR[area.k] ?? area.color }}
                  aria-hidden
                />
                {area.k}
                <span className="font-mono text-[16px] text-ink-muted font-normal">
                  {area.bnLabel}
                </span>
              </h2>
              <p className="text-[12.5px] text-ink-muted mt-1 mb-0">{area.sub}</p>
            </div>

            <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4">
              <h3 className="text-[15px] font-semibold m-0 text-ink">
                {it ? "Esposizione relativa al cliff" : "Relative cliff exposure"}
              </h3>
              <p className="text-[12px] text-ink-muted mt-0.5 mb-3">
                {it
                  ? `Quota del fatturato a rischio in questo verticale (${area.k} · ${area.bnLabel})`
                  : `Share of revenue at risk in this vertical (${area.k} · ${area.bnLabel})`}
              </p>
              {areaExposure.length ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {areaExposure.map((e) => (
                    <div
                      key={e.co}
                      className="rounded-lg border border-[rgb(var(--border))]/70 px-3 py-2.5 bg-[rgb(var(--bg-deep))]/40"
                    >
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-ink">{e.co}</span>
                        <span className="font-mono text-[14px] text-[#c2410c] tabular-nums shrink-0">
                          ${e.bn.toFixed(1)}bn · {e.pct}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-ink-muted mt-1 mb-0 leading-snug whitespace-pre-wrap break-words">
                        {e.note}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-ink-muted m-0">
                  {it
                    ? "Nessun incumbent LOE mappato per questo verticale."
                    : "No LOE incumbent mapped for this vertical."}
                </p>
              )}
            </section>

            <p className="text-[12px] text-ink-muted m-0 -mt-1">
              {it
                ? "Clicca un prodotto per indicazioni, linea, eleggibilità, efficacia, side effects, modality/MoA e competitor da preclinical a Ph III."
                : "Click a product for indications, line, eligibility, efficacy, side effects, modality/MoA and competitors from preclinical through Ph III."}
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] overflow-hidden min-w-0">
                <div className="px-4 py-3 border-b border-[rgb(var(--border))]/60">
                  <h3 className="text-[14px] font-semibold m-0 text-ink">
                    {it ? "Incumbent — chi perde esclusività" : "Incumbents — who loses exclusivity"}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12.5px] border-collapse">
                    <thead>
                      <tr className="text-[11px] uppercase tracking-wide text-ink-muted border-b border-[rgb(var(--border))]/50">
                        <th className="px-3 py-2 font-medium">{it ? "Azienda" : "Company"}</th>
                        <th className="px-3 py-2 font-medium">{it ? "Prodotto" : "Product"}</th>
                        <th className="px-3 py-2 font-medium text-right">$bn</th>
                        <th className="px-3 py-2 font-medium">{it ? "Scadenza" : "Expiry"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {area.incumbents.map((row) => (
                        <tr
                          key={`${row.co}-${row.p}`}
                          role="button"
                          tabIndex={0}
                          className="border-b border-[rgb(var(--border))]/30 last:border-0 align-top cursor-pointer hover:bg-[rgb(var(--accent))]/8 transition-colors"
                          onClick={() => openProduct(row.p)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openProduct(row.p);
                            }
                          }}
                        >
                          <td className="px-3 py-2.5 text-ink font-medium whitespace-nowrap">
                            {row.co}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="text-ink font-medium text-[rgb(var(--accent))] underline-offset-2 hover:underline">
                              {row.p}
                            </div>
                            <div className="text-[11px] text-ink-muted mt-0.5">{row.mech}</div>
                            <div className="text-[11px] text-ink-muted/80 mt-0.5">{row.ind}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                            {row.bn}
                          </td>
                          <td className="px-3 py-2.5 text-ink-muted whitespace-nowrap text-[12px]">
                            {row.expiry}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] overflow-hidden min-w-0">
                <div className="px-4 py-3 border-b border-[rgb(var(--border))]/60">
                  <h3 className="text-[14px] font-semibold m-0 text-ink">
                    {it
                      ? "Challenger — chi attacca più forte"
                      : "Challengers — who is attacking hardest"}
                  </h3>
                </div>
                <ul className="m-0 p-0 list-none divide-y divide-[rgb(var(--border))]/30">
                  {area.challengers.map((c) => (
                    <li key={`${c.name}-${c.co}`}>
                      <button
                        type="button"
                        className="w-full text-left px-4 py-3 hover:bg-[rgb(var(--accent))]/8 transition-colors"
                        onClick={() => openProduct(c.name)}
                      >
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[rgb(var(--accent))]">
                              {c.name}
                            </div>
                            <div className="text-[12px] text-ink-muted mt-0.5">
                              {c.co}
                              {c.mech ? (
                                <span className="text-ink-muted/80"> · {c.mech}</span>
                              ) : null}
                            </div>
                          </div>
                          <ThreatPill t={c.threat} />
                        </div>
                        {c.note ? (
                          <p className="text-[12px] text-ink-muted mt-1.5 mb-0 leading-relaxed">
                            {c.note}
                          </p>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

          </section>
        )}
      </div>

      <ProductDetailModal
        open={Boolean(selectedName && selectedDetail)}
        detail={selectedDetail}
        it={it}
        onClose={() => setSelectedName(null)}
      />
    </DeskPageScroll>
  );
}
