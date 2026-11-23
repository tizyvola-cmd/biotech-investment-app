/**
 * Big Pharma Patent Cliff desk — Vi26 strategic-plan modality:
 * sticky filters, KPI strip, thesis (% FY revenue at risk) →
 * LOE-year cliff + license counts, TA bars, every indication (not only
 * the top 5), company drill-down (LOE products with indication / share /
 * efficacy / safety; click → Challengers).
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import rawDataset from "../sheet/patentCliffDataset.json";
import detailsRaw from "../sheet/vi26Top5ProductDetails.json";
import {
  PATENT_CLIFF_BUCKET_COLOR,
  PATENT_CLIFF_BUCKET_LABEL,
  PATENT_CLIFF_BUCKET_ORDER,
  PATENT_CLIFF_GROUP_COLOR,
  PATENT_CLIFF_GROUP_LABEL,
  PATENT_CLIFF_GROUP_ORDER,
  PATENT_CLIFF_SEG_LABEL,
  PATENT_CLIFF_SEG_ORDER,
  type PatentCliffBucket,
  type PatentCliffDataset,
  type PatentCliffGroup,
  type PatentCliffProduct,
  type PatentCliffSeg,
  type PatentCliffVcArea,
} from "../sheet/patentCliffMeta";
import { DeskPageScroll } from "./DeskPageScroll";

const D = rawDataset as PatentCliffDataset;

const THREAT_STYLE: Record<string, { bg: string; fg: string }> = {
  High: { bg: "#c2410c", fg: "#fff" },
  Medium: { bg: "#d97706", fg: "#1b1400" },
  Watch: { bg: "#64748b", fg: "#fff" },
};
function ThreatPill({ t }: { t: string }) {
  const s =
    THREAT_STYLE[t] ??
    (t === "Defence" ? { bg: "#2563eb", fg: "#fff" } : THREAT_STYLE.Watch);
  return (
    <span
      className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ background: s.bg, color: s.fg }}
    >
      {t}
    </span>
  );
}
const CO_BY_NAME = new Map(D.co.map((c) => [c.name, c]));
const N_CO = D.co.length;
const N_PR = D.pr.length;

type CliffIndicationDetail = {
  name: string;
  line: string;
  eligiblePct: string;
  efficacy: string;
  sideEffects: string;
};
type CliffCompetitor = {
  name: string;
  co: string;
  modality?: string;
  moa?: string;
  phase?: string;
  note?: string;
};
type CliffProductDetail = {
  id: string;
  brand: string;
  inn: string;
  co?: string;
  modality?: string;
  moa?: string;
  target?: string;
  summary?: string;
  indications: CliffIndicationDetail[];
  competitorsPh3?: CliffCompetitor[];
  competitorsPh2?: CliffCompetitor[];
  competitorsPh1?: CliffCompetitor[];
  competitorsPreclinical?: CliffCompetitor[];
};
const DETAILS = detailsRaw as {
  byId: Record<string, CliffProductDetail>;
  nameToId: Record<string, string>;
};

type ChallengerCard = {
  name: string;
  co: string;
  modality: string;
  moa: string;
  target: string;
  phase: string;
  threat: string;
  note: string;
  efficacy: string;
  safety: string;
};

function threatFromPhase(phase: string | undefined): string {
  const p = String(phase || "").toLowerCase();
  if (/ph\s*3|phase\s*iii|approved/.test(p)) return "High";
  if (/ph\s*2|phase\s*ii/.test(p)) return "Medium";
  return "Watch";
}

function ChallengerField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  if (children == null || children === "") return null;
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wide text-ink-muted font-semibold">
        {label}
      </div>
      <div className="text-[12px] text-ink leading-snug mt-0.5">{children}</div>
    </div>
  );
}

/** Competitors for an incumbent brand — dossier Ph3→preclinical as challenger cards. */
function competitorsForIncumbent(productName: string): ChallengerCard[] {
  const det = lookupCliffDetail(productName);
  if (!det) return [];
  const rows: CliffCompetitor[] = [
    ...(det.competitorsPh3 || []),
    ...(det.competitorsPh2 || []),
    ...(det.competitorsPh1 || []),
    ...(det.competitorsPreclinical || []),
  ];
  return rows.map((r) => {
    const own = lookupCliffDetail(r.name);
    const ind0 = own?.indications?.[0];
    return {
      name: r.name,
      co: r.co || own?.co || "",
      modality: r.modality || own?.modality || "",
      moa: r.moa || own?.moa || "",
      target: own?.target || "",
      phase: r.phase || "",
      threat: threatFromPhase(r.phase),
      note: r.note || own?.summary || "",
      efficacy: ind0?.efficacy || "",
      safety: ind0?.sideEffects || "",
    };
  });
}

function normCliffName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Match cliff brand names to Top5 product dossiers (share / efficacy / safety). */
function lookupCliffDetail(productName: string): CliffProductDetail | null {
  const direct = DETAILS.nameToId[productName];
  if (direct && DETAILS.byId[direct]) return DETAILS.byId[direct];
  const pn = normCliffName(productName);
  if (!pn) return null;
  // Exact normalised key
  for (const [name, id] of Object.entries(DETAILS.nameToId)) {
    if (normCliffName(name) === pn && DETAILS.byId[id]) return DETAILS.byId[id];
  }
  // Brand head before · / (  — e.g. "Keytruda (+Qlex)" ↔ "Keytruda"
  const head = pn.split(/\s+(?:x|\+|·)\s+/)[0]!.split("(")[0]!.trim();
  let best: { id: string; score: number } | null = null;
  for (const [name, id] of Object.entries(DETAILS.nameToId)) {
    const nn = normCliffName(name);
    const nh = nn.split(/\s+(?:x|\+|·)\s+/)[0]!.split("(")[0]!.trim();
    if (!nh || nh.length < 4) continue;
    if (pn === nn || pn.startsWith(nh) || nn.startsWith(head) || nh === head) {
      const score = Math.min(pn.length, nh.length);
      if (!best || score > best.score) best = { id, score };
    }
  }
  return best ? DETAILS.byId[best.id] ?? null : null;
}

function cliffProductClinical(p: PatentCliffProduct, companyRev: number) {
  const det = lookupCliffDetail(p.p);
  const inds = det?.indications ?? [];
  const indication =
    inds.map((i) => i.name).filter(Boolean).join(" · ") || p.ind || "—";
  const share =
    inds
      .map((i) => i.eligiblePct)
      .filter(Boolean)
      .join(" · ") ||
    (companyRev > 0 && (p.u[2] || 0) > 0
      ? `~${Math.round(((p.u[2] || 0) / companyRev) * 100)}% of co. FY rev`
      : "—");
  const efficacy =
    inds
      .map((i) => (i.efficacy ? `${i.name}: ${i.efficacy}` : ""))
      .filter(Boolean)
      .join(" · ") ||
    det?.summary ||
    "—";
  const safety =
    [...new Set(inds.map((i) => i.sideEffects).filter(Boolean))].join(" · ") ||
    "—";
  return { indication, share, efficacy, safety, hasDossier: Boolean(det) };
}

type Filters = {
  co: string;
  seg: PatentCliffSeg | "";
  ta: string;
  bk: PatentCliffBucket | "";
  q: string;
};

const FILTER_LS = "pc-filters-v2";
const EMPTY_FILTERS: Filters = { co: "", seg: "", ta: "", bk: "", q: "" };

function fmtBn(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return (v / 1000).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  })}%`;
}

function cagr(u0: number, u2: number): number | null {
  if (!(u0 > 0) || !(u2 > 0)) return null;
  return Math.pow(u2 / u0, 0.5) - 1;
}

function sum(arr: number[]): number {
  return arr.reduce((s, x) => s + (x || 0), 0);
}

function productKey(co: string, p: string): string {
  return `${co}||${p}`;
}

function licenseKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Rebuild indication bubbles from the filtered products so the map and the
 * ranking follow Segment / Company / TA / LOE / search. Every indication
 * with LOE revenue is kept — not only the top five.
 */
function filterVcAreas(
  areas: PatentCliffVcArea[],
  filteredProducts: PatentCliffProduct[],
  filters: Filters,
): PatentCliffVcArea[] {
  const byKey = new Map(filteredProducts.map((p) => [productKey(p.co, p.p), p]));
  const hasProductScope = Boolean(filters.co || filters.seg || filters.bk || filters.q.trim());
  const out: PatentCliffVcArea[] = [];
  for (const area of areas) {
    if (!(area.risk > 0) && area.mols.length === 0) continue;
    if (filters.ta && area.ta && area.ta !== filters.ta) continue;

    let mols = area.mols;
    let u0 = area.u0;
    let u2 = area.u2;

    if (hasProductScope || filters.ta) {
      const kept = area.mols
        .map((m) => {
          const hit =
            byKey.get(productKey(m.co, m.n)) ??
            filteredProducts.find(
              (p) =>
                p.co === m.co &&
                (p.p === m.n ||
                  p.p.toLowerCase().includes(m.n.toLowerCase()) ||
                  m.n.toLowerCase().includes(p.p.toLowerCase())),
            );
          return hit ? { mol: m, pr: hit } : null;
        })
        .filter((x): x is { mol: (typeof area.mols)[number]; pr: PatentCliffProduct } =>
          Boolean(x),
        );

      if (!kept.length) {
        if (hasProductScope) continue;
        if (!(area.risk > 0)) continue;
        out.push(area);
        continue;
      }

      mols = kept.map((x) => x.mol);
      u0 = sum(kept.map((x) => x.pr.u[0] || 0));
      u2 = sum(kept.map((x) => x.pr.u[2] || 0));
    }

    const risk = sum(mols.map((m) => m.v || 0));
    if (!(risk > 0) && hasProductScope) continue;
    if (!(risk > 0) && mols.length === 0) continue;

    out.push({
      ...area,
      mols,
      u0,
      u2,
      risk: risk || area.risk,
      n: mols.length,
      bb: mols.filter((m) => (m.v || 0) >= 1000).length,
    });
  }
  return out;
}

/** Unique product licenses losing exclusivity, one bar per year. */
function LicenseYearChart({ rows, it }: { rows: PatentCliffProduct[]; it: boolean }) {
  const years: number[] = [];
  for (let y = 2026; y <= 2040; y++) years.push(y);
  const counts = years.map((y) => {
    const seen = new Set<string>();
    for (const p of rows) {
      if (p.ly !== y) continue;
      const key = licenseKey(p.p);
      if (key) seen.add(key);
    }
    return { y, n: seen.size };
  });
  const total = sum(counts.map((c) => c.n));
  const W = 720;
  const H = 220;
  const L = 36;
  const R = 10;
  const T = 18;
  const B = 34;
  const max = Math.max(1, ...counts.map((c) => c.n));
  const step = max > 16 ? 4 : max > 8 ? 2 : 1;
  const top = Math.ceil(max / step) * step;
  const bw = (W - L - R) / years.length;
  const yScale = (v: number) => T + (H - T - B) * (1 - v / top);
  const grid: number[] = [];
  for (let g = 0; g <= top + 1e-9; g += step) grid.push(g);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto max-w-full"
      role="img"
      aria-label={
        it
          ? `Licenze in scadenza anno per anno, ${total} in totale`
          : `Licenses expiring year by year, ${total} in total`
      }
    >
      {grid.map((g) => (
        <g key={g}>
          <line x1={L} x2={W - R} y1={yScale(g)} y2={yScale(g)} stroke="rgb(var(--border))" />
          <text
            x={L - 6}
            y={yScale(g) + 3.5}
            textAnchor="end"
            className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
          >
            {g}
          </text>
        </g>
      ))}
      {counts.map((c, i) => {
        const x = L + i * bw + bw * 0.18;
        const w = bw * 0.64;
        const h = yScale(0) - yScale(c.n);
        return (
          <g key={c.y}>
            {c.n > 0 ? (
              <rect x={x} y={yScale(c.n)} width={w} height={Math.max(h, 1)} fill="#c2410c">
                <title>
                  {it
                    ? `${c.y}: ${c.n} licenze`
                    : `${c.y}: ${c.n} licenses`}
                </title>
              </rect>
            ) : null}
            {c.n > 0 ? (
              <text
                x={x + w / 2}
                y={yScale(c.n) - 4}
                textAnchor="middle"
                className="fill-ink text-[11px] font-mono"
              >
                {c.n}
              </text>
            ) : null}
            <text
              x={x + w / 2}
              y={H - B + 14}
              textAnchor="middle"
              className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
            >
              {String(c.y).slice(2)}
            </text>
          </g>
        );
      })}
      <text x={L} y={H - 4} className="fill-[rgb(var(--ink-muted))] text-[11px]">
        {it ? `Anno LOE · ${total} licenze in totale` : `LOE year · ${total} licenses in total`}
      </text>
    </svg>
  );
}

type BubblePt = {
  k: string;
  cx: number;
  cy: number;
  r: number;
  risk: number;
  g: PatentCliffGroup;
  growth: number | null;
  a: PatentCliffVcArea;
};
type LabelBox = { x1: number; x2: number; y1: number; y2: number };
type PlacedLabel = {
  k: string;
  tx: number;
  ty: number;
  anchor: "start" | "end" | "middle";
  name: string;
  cx: number;
  cy: number;
  r: number;
};

function shortVcName(k: string): string {
  const bare = k.replace(/ \(.*\)/, "");
  if (bare.length <= 28) return bare;
  return `${bare.slice(0, 26)}…`;
}

function estimateLabelWidth(name: string): number {
  return Math.max(28, name.length * 6.1);
}

/** Labels on the largest bubbles; every indication stays in the chart and the table. */
function placeVcLabels(
  pts: BubblePt[],
  plot: { L: number; R: number; T: number; B: number; W: number; H: number },
): PlacedLabel[] {
  const { L, R, T, B, W, H } = plot;
  const placed: LabelBox[] = [
    { x1: W - R - 360, x2: W - R, y1: T, y2: T + 18 },
    { x1: W - R - 330, x2: W - R, y1: H - B - 20, y2: H - B },
    { x1: L, x2: L + 120, y1: T, y2: T + 18 },
  ];
  const hits = (b: LabelBox) =>
    placed.some((p) => !(b.x2 < p.x1 || b.x1 > p.x2 || b.y2 < p.y1 || b.y1 > p.y2)) ||
    pts.some(
      (c) =>
        c.cx > b.x1 - c.r + 2 &&
        c.cx < b.x2 + c.r - 2 &&
        c.cy > b.y1 - c.r + 2 &&
        c.cy < b.y2 + c.r - 2,
    ) ||
    b.x1 < L ||
    b.x2 > W - R ||
    b.y1 < T ||
    b.y2 > H - B;

  const candidates = [...pts].sort((a, b) => b.risk - a.risk).slice(0, 14);
  const out: PlacedLabel[] = [];
  for (const p of candidates) {
    const name = shortVcName(p.k);
    const w = estimateLabelWidth(name);
    const { cx, cy, r } = p;
    const slots: [number, number, "start" | "end" | "middle"][] = [
      [cx + r + 6, cy + 4, "start"],
      [cx - r - 6, cy + 4, "end"],
      [cx, cy - r - 6, "middle"],
      [cx, cy + r + 12, "middle"],
      [cx + r + 6, cy - 10, "start"],
      [cx + r + 6, cy + 16, "start"],
      [cx - r - 6, cy - 10, "end"],
      [cx - r - 6, cy + 16, "end"],
    ];
    for (const [tx, ty, an] of slots) {
      const x1 = an === "start" ? tx : an === "end" ? tx - w : tx - w / 2;
      const box: LabelBox = { x1, x2: x1 + w, y1: ty - 10, y2: ty + 3 };
      if (!hits(box)) {
        placed.push(box);
        out.push({ k: p.k, tx, ty, anchor: an, name, cx, cy, r });
        break;
      }
    }
  }
  return out;
}

function VcBubbleMap({
  areas,
  sel,
  onSelect,
  it,
}: {
  areas: PatentCliffVcArea[];
  sel: string | null;
  onSelect: (k: string | null) => void;
  it: boolean;
}) {
  const [hover, setHover] = useState<{
    a: PatentCliffVcArea;
    x: number;
    y: number;
  } | null>(null);

  const W = 760;
  const H = 440;
  const L = 54;
  const R = 24;
  const T = 20;
  const B = 46;
  const xmax = Math.ceil(Math.max(1, ...areas.map((a) => a.risk), 1) / 10000) * 10;
  const ys = areas.map((a) => (cagr(a.u0, a.u2) ?? 0) * 100);
  const ymin = Math.floor(Math.min(-10, ...(ys.length ? ys : [0])) / 10) * 10;
  const ymax = Math.ceil((Math.max(...(ys.length ? ys : [0]), 0) + 8) / 10) * 10;
  const X = (v: number) => L + ((W - L - R) * v) / xmax;
  const Y = (v: number) => T + (H - T - B) * (1 - (v - ymin) / (ymax - ymin));
  const rad = (n: number) => 5 + Math.sqrt(n) * 6;
  const qx = X(10);
  const qy = Y(10);
  const yTicks: number[] = [];
  for (let g = ymin; g <= ymax; g += 10) yTicks.push(g);
  const xTicks: number[] = [];
  for (let v = 0; v <= xmax; v += 10) xTicks.push(v);

  const pts: BubblePt[] = useMemo(
    () =>
      areas.map((a) => ({
        k: a.k,
        a,
        risk: a.risk,
        growth: cagr(a.u0, a.u2),
        cx: X(a.risk / 1000),
        cy: Y((cagr(a.u0, a.u2) ?? 0) * 100),
        r: rad(a.bb),
        g: (a.g || "oth") as PatentCliffGroup,
      })),
    // Scales follow the full indication set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [areas, xmax, ymin, ymax],
  );

  const order = useMemo(() => [...pts].sort((a, b) => b.r - a.r), [pts]);
  const labels = useMemo(() => placeVcLabels(pts, { L, R, T, B, W, H }), [pts]);
  const labelByK = useMemo(() => new Map(labels.map((l) => [l.k, l])), [labels]);
  const selLabel = useMemo(() => {
    if (!sel) return null;
    if (labelByK.has(sel)) return null;
    const p = pts.find((x) => x.k === sel);
    if (!p) return null;
    return {
      k: p.k,
      tx: p.cx,
      ty: p.cy - p.r - 8,
      anchor: "middle" as const,
      name: shortVcName(p.k),
      cx: p.cx,
      cy: p.cy,
      r: p.r,
    };
  }, [sel, labelByK, pts]);

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-full" role="img" aria-label="Indication map">
        <rect x={qx} y={T} width={W - R - qx} height={Math.max(0, qy - T)} fill="rgb(var(--accent) / 0.12)" />
        {yTicks.map((g) => (
          <g key={`y${g}`}>
            <line x1={L} x2={W - R} y1={Y(g)} y2={Y(g)} stroke="rgb(var(--border))" />
            <text
              x={L - 6}
              y={Y(g) + 3.5}
              textAnchor="end"
              className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
            >
              {g > 0 ? "+" : ""}
              {g}%
            </text>
          </g>
        ))}
        {xTicks.map((v) => (
          <text
            key={`x${v}`}
            x={X(v)}
            y={H - B + 16}
            textAnchor="middle"
            className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
          >
            {v}
          </text>
        ))}
        <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke="rgb(var(--ink-muted))" />
        <line x1={qx} x2={qx} y1={T} y2={H - B} stroke="rgb(var(--ink-muted))" strokeDasharray="3 3" />
        <line x1={L} x2={W - R} y1={qy} y2={qy} stroke="rgb(var(--ink-muted))" strokeDasharray="3 3" />
        <text x={W - R - 6} y={T + 14} textAnchor="end" className="fill-[rgb(var(--ink-muted))] text-[11px] italic">
          {it
            ? "Gap grande + mercato in crescita: domanda pharma più forte"
            : "Large gap + growing market: strongest pharma demand"}
        </text>
        <text x={W - R - 6} y={H - B - 8} textAnchor="end" className="fill-[rgb(var(--ink-muted))] text-[11px] italic">
          {it
            ? "Gap grande, mercato maturo: serve innovazione dirompente"
            : "Large gap, mature market: disruptive innovation needed"}
        </text>
        <text x={L + 6} y={T + 14} className="fill-[rgb(var(--ink-muted))] text-[11px] italic">
          {it ? "Nicchie in crescita" : "Growing niches"}
        </text>
        <text
          x={L + (W - L - R) / 2}
          y={H - 8}
          textAnchor="middle"
          className="fill-[rgb(var(--ink-muted))] text-[11px]"
        >
          {it
            ? "Revenue 2025 in scadenza 2026-2032 (USD bn)"
            : "2025 revenue expiring 2026-2032 (USD bn)"}
        </text>
        <text
          transform={`translate(12 ${T + (H - T - B) / 2}) rotate(-90)`}
          textAnchor="middle"
          className="fill-[rgb(var(--ink-muted))] text-[11px]"
        >
          {it ? "Crescita annua 2023-25" : "Annual growth 2023-25"}
        </text>
        {order.map((p) => {
          const on = sel === p.k;
          return (
            <g
              key={p.k}
              className="cursor-pointer"
              onClick={() => onSelect(on ? null : p.k)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(on ? null : p.k);
                }
              }}
              onMouseEnter={(e) => {
                const parent = (
                  e.currentTarget.ownerSVGElement as SVGSVGElement
                ).parentElement?.getBoundingClientRect();
                if (!parent) return;
                setHover({ a: p.a, x: e.clientX - parent.left + 12, y: e.clientY - parent.top + 12 });
              }}
              onMouseMove={(e) => {
                const parent = (
                  e.currentTarget.ownerSVGElement as SVGSVGElement
                ).parentElement?.getBoundingClientRect();
                if (!parent) return;
                setHover({ a: p.a, x: e.clientX - parent.left + 12, y: e.clientY - parent.top + 12 });
              }}
              onMouseLeave={() => setHover(null)}
            >
              <circle cx={p.cx} cy={p.cy} r={p.r + 10} fill="transparent" />
              <circle
                cx={p.cx}
                cy={p.cy}
                r={p.r}
                fill={PATENT_CLIFF_GROUP_COLOR[p.g]}
                fillOpacity={on ? 1 : 0.82}
                stroke={on ? "rgb(var(--ink))" : "rgb(var(--bg-deep))"}
                strokeWidth={on ? 2.5 : 2}
              />
            </g>
          );
        })}
        {[...labels, ...(selLabel ? [selLabel] : [])].map((l) => (
          <g key={`lbl-${l.k}`} className="pointer-events-none">
            <line
              x1={l.cx}
              y1={l.cy}
              x2={l.tx}
              y2={l.ty - 2}
              stroke="rgb(var(--ink-muted))"
              strokeOpacity={0.45}
              strokeWidth={0.8}
            />
            <text x={l.tx} y={l.ty} textAnchor={l.anchor} className="fill-ink text-[11px] font-medium">
              {l.name}
            </text>
          </g>
        ))}
      </svg>
      {hover ? (
        <div
          className="pointer-events-none absolute z-10 max-w-[320px] rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-3 py-2 text-[12.5px] shadow-lg"
          style={{ left: Math.min(hover.x, 420), top: Math.min(hover.y, 300) }}
        >
          <b className="block text-[13px] text-ink mb-1">{hover.a.k}</b>
          <div className="flex justify-between gap-3 font-mono text-[11.5px] text-ink-muted">
            <span>{it ? "In scadenza 26-32" : "Expiring 2026-32"}</span>
            <span className="text-ink">{fmtBn(hover.a.risk)}bn</span>
          </div>
          <div className="flex justify-between gap-3 font-mono text-[11.5px] text-ink-muted">
            <span>{it ? "Licenze" : "Licenses"}</span>
            <span className="text-ink">
              {hover.a.n}
              {hover.a.bb ? ` · ${hover.a.bb} blockbuster` : ""}
            </span>
          </div>
          {hover.a.mols.length ? (
            <div className="mt-1.5 text-[12px] text-ink leading-snug">
              {hover.a.mols.map((m) => `${m.n} (${m.ly ?? "—"})`).join(", ")}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CliffChart({ rows }: { rows: PatentCliffProduct[] }) {
  const years: number[] = [];
  for (let y = 2023; y <= 2040; y++) years.push(y);
  const by = years.map((y) => ({ y, v: {} as Partial<Record<PatentCliffBucket, number>> }));
  rows
    .filter((p) => p.ly)
    .forEach((p) => {
      const i = Math.max(0, Math.min(years.length - 1, (p.ly as number) - 2023));
      by[i].v[p.bk] = (by[i].v[p.bk] || 0) + (p.u[2] || 0);
    });
  const tot = by.map((b) => sum(Object.values(b.v) as number[]));
  const W = 720;
  const H = 280;
  const L = 40;
  const R = 10;
  const T = 16;
  const B = 34;
  const max = Math.max(1, ...tot) / 1000;
  const step = max > 60 ? 20 : max > 24 ? 10 : max > 10 ? 5 : max > 4 ? 2 : 1;
  const top = Math.ceil(max / step) * step;
  const bw = (W - L - R) / years.length;
  const yScale = (v: number) => T + (H - T - B) * (1 - v / top);
  const grid: number[] = [];
  for (let g = 0; g <= top + 1e-9; g += step) grid.push(g);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-full" role="img" aria-label="Revenue exposed by LOE year">
      {grid.map((g) => (
        <g key={g}>
          <line
            x1={L}
            x2={W - R}
            y1={yScale(g)}
            y2={yScale(g)}
            stroke="rgb(var(--border))"
          />
          <text
            x={L - 6}
            y={yScale(g) + 3.5}
            textAnchor="end"
            className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
          >
            {g}
          </text>
        </g>
      ))}
      {by.map((b, i) => {
        let acc = 0;
        const x = L + i * bw + bw * 0.15;
        const w = bw * 0.7;
        const stack = (["exp", "b1", "b2", "b3"] as PatentCliffBucket[]).map((k) => {
          const v = (b.v[k] || 0) / 1000;
          if (!v) return null;
          const rect = (
            <rect
              key={k}
              x={x}
              y={yScale(acc + v)}
              width={w}
              height={yScale(acc) - yScale(acc + v)}
              fill={PATENT_CLIFF_BUCKET_COLOR[k]}
            >
              <title>{`${b.y}: ${v.toFixed(1)}bn USD`}</title>
            </rect>
          );
          acc += v;
          return rect;
        });
        return (
          <g key={b.y}>
            {stack}
            {tot[i] > 0 ? (
              <text
                x={x + w / 2}
                y={yScale(acc) - 4}
                textAnchor="middle"
                className="fill-ink text-[11px]"
              >
                {(tot[i] / 1000).toFixed(tot[i] >= 10000 ? 0 : 1)}
              </text>
            ) : null}
            <text
              x={x + w / 2}
              y={H - B + 14}
              textAnchor="middle"
              className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
            >
              {i === 0 ? "≤23" : String(b.y).slice(2)}
            </text>
          </g>
        );
      })}
      <text x={L} y={H - 4} className="fill-[rgb(var(--ink-muted))] text-[11px]">
        LOE year (20xx)
      </text>
    </svg>
  );
}

function TaChart({ rows, it }: { rows: PatentCliffProduct[]; it: boolean }) {
  const g: Record<
    string,
    { v: Partial<Record<PatentCliffBucket, number>>; u0: number; u2: number }
  > = {};
  rows.forEach((p) => {
    const slot = (g[p.ta] ||= { v: {}, u0: 0, u2: 0 });
    slot.v[p.bk] = (slot.v[p.bk] || 0) + (p.u[2] || 0);
    slot.u0 += p.u[0] || 0;
    slot.u2 += p.u[2] || 0;
  });
  const arr = Object.entries(g).sort((a, b) => b[1].u2 - a[1].u2);
  const W = 480;
  const rowH = 24;
  const L = Math.min(210, W * 0.42);
  const R = 56;
  const H = Math.max(60, arr.length * rowH + 8);
  const max = Math.max(1, ...arr.map((a) => a[1].u2));
  const sc = (v: number) => ((W - L - R - 44) * v) / max;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-full" role="img" aria-label="Revenue by therapeutic area">
      {arr.map(([t, o], i) => {
        const yy = i * rowH + 4;
        let x = L;
        const label = t.length > 30 ? `${t.slice(0, 29)}…` : t;
        const segs = PATENT_CLIFF_BUCKET_ORDER.map((k) => {
          const v = o.v[k] || 0;
          if (!v) return null;
          const w = sc(v);
          const rect = (
            <rect
              key={k}
              x={x}
              y={yy + 3}
              width={Math.max(w, 0.5)}
              height={14}
              fill={PATENT_CLIFF_BUCKET_COLOR[k]}
            >
              <title>{`${t} – ${PATENT_CLIFF_BUCKET_LABEL[k][it ? "it" : "en"]}: ${fmtBn(v)}bn`}</title>
            </rect>
          );
          x += w;
          return rect;
        });
        const cg = cagr(o.u0, o.u2);
        return (
          <g key={t}>
            <text
              x={L - 8}
              y={yy + 13}
              textAnchor="end"
              className="fill-ink text-[12px]"
            >
              {label}
            </text>
            {segs}
            <text x={x + 6} y={yy + 13} className="fill-[rgb(var(--ink-muted))] text-[11px] font-mono">
              {fmtBn(o.u2)}
            </text>
            <text
              x={W - 4}
              y={yy + 13}
              textAnchor="end"
              className="fill-[rgb(var(--ink-muted))] text-[11px] font-mono"
            >
              {fmtPct(cg)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

type RiskPctRow = {
  key: string;
  label: string;
  sub?: string;
  pct: number;
  riskBn: number;
  nearBn: number;
  midBn: number;
  baseBn: number;
};

/** Horizontal % bars — Big Pharma share of FY revenue exposed to LOE 2026–2031. */
function RiskPctBarChart({
  rows,
  it,
  selected,
  onPick,
  ariaLabel,
}: {
  rows: RiskPctRow[];
  it: boolean;
  selected?: string | null;
  onPick?: (key: string) => void;
  ariaLabel: string;
}) {
  const W = 720;
  const rowH = 28;
  const L = Math.min(168, W * 0.28);
  const R = 72;
  const H = Math.max(80, rows.length * rowH + 28);
  const maxPct = Math.max(0.5, ...rows.map((r) => r.pct));
  const top = Math.ceil(maxPct * 10) / 10;
  const barW = W - L - R;
  const sc = (p: number) => (barW * p) / top;
  const ticks = [0, 0.25, 0.5, 0.75, 1].filter((t) => t <= top + 1e-9);
  if (ticks[ticks.length - 1] < top) ticks.push(top);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto max-w-full"
      role="img"
      aria-label={ariaLabel}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={L + sc(t)}
            x2={L + sc(t)}
            y1={4}
            y2={H - 22}
            stroke="rgb(var(--border))"
            strokeDasharray={t === 0 ? undefined : "3 3"}
          />
          <text
            x={L + sc(t)}
            y={H - 6}
            textAnchor="middle"
            className="fill-[rgb(var(--ink-muted))] text-[10.5px] font-mono"
          >
            {Math.round(t * 100)}%
          </text>
        </g>
      ))}
      {rows.map((r, i) => {
        const yy = i * rowH + 6;
        const near = r.baseBn > 0 ? r.nearBn / r.baseBn : 0;
        const mid = r.baseBn > 0 ? r.midBn / r.baseBn : 0;
        const sel = selected === r.key;
        const label =
          r.label.length > 22 ? `${r.label.slice(0, 21)}…` : r.label;
        return (
          <g
            key={r.key}
            className={onPick ? "cursor-pointer" : undefined}
            onClick={onPick ? () => onPick(r.key) : undefined}
            role={onPick ? "button" : undefined}
            tabIndex={onPick ? 0 : undefined}
            onKeyDown={
              onPick
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onPick(r.key);
                    }
                  }
                : undefined
            }
          >
            {sel ? (
              <rect
                x={0}
                y={yy - 2}
                width={W}
                height={rowH - 2}
                fill="rgb(var(--accent))"
                opacity={0.08}
              />
            ) : null}
            <text
              x={L - 8}
              y={yy + 14}
              textAnchor="end"
              className={`text-[12.5px] ${sel ? "fill-ink font-semibold" : "fill-ink"}`}
            >
              {label}
            </text>
            <rect
              x={L}
              y={yy + 4}
              width={Math.max(sc(near), near > 0 ? 1.5 : 0)}
              height={14}
              fill={PATENT_CLIFF_BUCKET_COLOR.b1}
            >
              <title>
                {`${r.label} — LOE 2026-2028: ${fmtBn(r.nearBn)}bn (${Math.round(near * 100)}%)`}
              </title>
            </rect>
            <rect
              x={L + sc(near)}
              y={yy + 4}
              width={Math.max(sc(mid), mid > 0 ? 1.5 : 0)}
              height={14}
              fill={PATENT_CLIFF_BUCKET_COLOR.b2}
            >
              <title>
                {`${r.label} — LOE 2029-2031: ${fmtBn(r.midBn)}bn (${Math.round(mid * 100)}%)`}
              </title>
            </rect>
            <text
              x={L + sc(r.pct) + 6}
              y={yy + 15}
              className="fill-ink text-[12px] font-mono font-medium"
            >
              {Math.round(r.pct * 100)}%
            </text>
            <title>
              {it
                ? `${r.label}: ${Math.round(r.pct * 100)}% del fatturato FY a rischio LOE 2026-2031 (${fmtBn(r.riskBn)}bn)`
                : `${r.label}: ${Math.round(r.pct * 100)}% of FY revenue at risk LOE 2026-2031 (${fmtBn(r.riskBn)}bn)`}
            </title>
          </g>
        );
      })}
    </svg>
  );
}

export function PatentCliffPage({ it = false }: { it?: boolean }) {
  const [filters, setFilters] = useState<Filters>(() => {
    try {
      const raw = localStorage.getItem(FILTER_LS);
      if (raw) {
        const s = JSON.parse(raw) as Partial<Filters>;
        return {
          co: s.co || "",
          seg: (s.seg as PatentCliffSeg | "") || "",
          ta: s.ta || "",
          bk: (s.bk as PatentCliffBucket | "") || "",
          q: s.q || "",
        };
      }
    } catch {
      /* ignore */
    }
    return { ...EMPTY_FILTERS };
  });
  /** LOE product clicked in company drill-down → drives Challengers panel. */
  const [selectedIncumbent, setSelectedIncumbent] = useState<string | null>(null);
  /** Indication bubble / ranking row. */
  const [vcSel, setVcSel] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(FILTER_LS, JSON.stringify(filters));
    } catch {
      /* ignore */
    }
  }, [filters]);

  const therapeuticAreas = useMemo(
    () => [...new Set(D.pr.map((p) => p.ta))].sort(),
    [],
  );

  const companiesForFilter = useMemo(() => {
    if (!filters.seg) return D.co;
    return D.co.filter((c) => c.seg === filters.seg);
  }, [filters.seg]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return D.pr.filter((p) => {
      if (filters.co && p.co !== filters.co) return false;
      if (filters.seg) {
        const seg = CO_BY_NAME.get(p.co)?.seg;
        if (seg !== filters.seg) return false;
      }
      if (filters.ta && p.ta !== filters.ta) return false;
      if (filters.bk && p.bk !== filters.bk) return false;
      if (q && !`${p.p} ${p.m} ${p.ind}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filters]);

  const companyRows = useMemo(() => {
    return companiesForFilter.map((c) => {
      const pr = D.pr.filter((p) => p.co === c.name);
      const b = {} as Record<PatentCliffBucket, number>;
      PATENT_CLIFF_BUCKET_ORDER.forEach((k) => {
        b[k] = sum(pr.filter((p) => p.bk === k).map((p) => p.u[2] || 0));
      });
      return { ...c, top: sum(pr.map((p) => p.u[2] || 0)), b };
    });
  }, [companiesForFilter]);

  /** Thesis chart: Big Pharma % of FY revenue at risk LOE 2026–2031. */
  const bigPharmaRiskRows = useMemo((): RiskPctRow[] => {
    const cos = D.co.filter((c) => {
      if (c.seg !== "big") return false;
      if (filters.co && c.name !== filters.co) return false;
      return true;
    });
    return cos
      .map((c) => {
        const pr = D.pr.filter((p) => {
          if (p.co !== c.name) return false;
          if (filters.ta && p.ta !== filters.ta) return false;
          if (filters.bk && p.bk !== filters.bk) return false;
          const q = filters.q.trim().toLowerCase();
          if (q && !`${p.p} ${p.m} ${p.ind}`.toLowerCase().includes(q)) return false;
          return true;
        });
        const nearBn = sum(pr.filter((p) => p.bk === "b1").map((p) => p.u[2] || 0));
        const midBn = sum(pr.filter((p) => p.bk === "b2").map((p) => p.u[2] || 0));
        const riskBn = nearBn + midBn;
        const baseBn = Math.max(c.rev, 1);
        return {
          key: c.name,
          label: c.name.replace(/ \(MSD\)/, "").replace(/ & Co\./, ""),
          sub: c.t,
          pct: riskBn / baseBn,
          riskBn,
          nearBn,
          midBn,
          baseBn: c.rev,
        };
      })
      .filter((r) => r.riskBn > 0 || !filters.co)
      .sort((a, b) => b.pct - a.pct);
  }, [filters.co, filters.ta, filters.bk, filters.q]);

  /** Companies ranked by LOE 2026–2031 exposure % (thesis priority). */
  const companyRowsByRisk = useMemo(() => {
    return [...companyRows].sort((a, b) => {
      const ra = (a.b.b1 + a.b.b2) / Math.max(a.rev, 1);
      const rb = (b.b.b1 + b.b.b2) / Math.max(b.rev, 1);
      return rb - ra;
    });
  }, [companyRows]);

  /** Full roster only when Company filter is All; else only the selected row. */
  const companyRowsVisible = useMemo(() => {
    if (!filters.co) return companyRowsByRisk;
    return companyRowsByRisk.filter((r) => r.name === filters.co);
  }, [companyRowsByRisk, filters.co]);

  const selectedCoLoeProducts = useMemo(() => {
    if (!filters.co) return [] as PatentCliffProduct[];
    return D.pr
      .filter(
        (p) =>
          p.co === filters.co &&
          (p.bk === "b1" || p.bk === "b2") &&
          (!filters.ta || p.ta === filters.ta) &&
          (!filters.bk || p.bk === filters.bk),
      )
      .sort((a, b) => (b.u[2] || 0) - (a.u[2] || 0));
  }, [filters.co, filters.ta, filters.bk]);

  const kpis = useMemo(() => {
    let cos = D.co;
    if (filters.co) cos = D.co.filter((c) => c.name === filters.co);
    else if (filters.seg) cos = D.co.filter((c) => c.seg === filters.seg);
    const mc = sum(cos.map((c) => c.mcap));
    const rev = sum(cos.map((c) => c.rev));
    const u25 = sum(filtered.map((p) => p.u[2] || 0));
    const u23 = sum(filtered.map((p) => p.u[0] || 0));
    const risk = sum(
      filtered
        .filter((p) => p.bk === "b1" || p.bk === "b2")
        .map((p) => p.u[2] || 0),
    );
    const r1 = sum(filtered.filter((p) => p.bk === "b1").map((p) => p.u[2] || 0));
    return { mc, rev, u25, u23, risk, r1, n: filtered.length };
  }, [filters.co, filters.seg, filtered]);

  const naBn = useMemo(
    () => fmtBn(sum(filtered.filter((p) => p.bk === "na").map((p) => p.u[2] || 0))),
    [filtered],
  );

  const vcAreas = useMemo(
    () => filterVcAreas(D.vc.cl, filtered, filters),
    [filtered, filters],
  );
  const vcRanked = useMemo(() => [...vcAreas].sort((a, b) => b.risk - a.risk), [vcAreas]);
  const vcMax = vcRanked[0]?.risk || 1;
  const licenseYearTotal = useMemo(() => {
    const seen = new Set<string>();
    for (const p of filtered) {
      if (p.ly == null || p.ly < 2026) continue;
      const key = licenseKey(p.p);
      if (!key) continue;
      seen.add(`${p.ly}|${key}`);
    }
    return seen.size;
  }, [filtered]);

  useEffect(() => {
    if (vcSel && !vcAreas.some((a) => a.k === vcSel)) setVcSel(null);
  }, [vcAreas, vcSel]);

  const reset = () => {
    setSelectedIncumbent(null);
    setVcSel(null);
    setFilters({ ...EMPTY_FILTERS });
  };

  const pickCompany = (name: string) => {
    setSelectedIncumbent(null);
    setFilters((f) => ({ ...f, co: f.co === name ? "" : name }));
  };

  const mcLabel =
    kpis.mc >= 1000
      ? `${(kpis.mc / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} T`
      : `${kpis.mc.toLocaleString("en-US", { maximumFractionDigits: 0 })}bn`;

  const lang = it ? "it" : "en";

  // Clear challenger selection if the product leaves the visible LOE list.
  useEffect(() => {
    if (!selectedIncumbent) return;
    const stillThere = selectedCoLoeProducts.some((p) => p.p === selectedIncumbent);
    if (!stillThere) setSelectedIncumbent(null);
  }, [selectedCoLoeProducts, selectedIncumbent]);

  const selectedChallengers = useMemo(() => {
    if (!selectedIncumbent) return [];
    return competitorsForIncumbent(selectedIncumbent);
  }, [selectedIncumbent]);

  return (
    <DeskPageScroll data-page="patentCliff" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-5 py-5 pb-12 flex flex-col gap-5">
        <header>
          <h1 className="text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight m-0 text-ink">
            {it ? "Patent cliff pharma & biotech" : "Pharma & Biotech Patent Cliff"}
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] text-ink-muted max-w-[75ch] leading-relaxed">
            {it
              ? `${N_CO} società (Big Pharma, altre grandi, biotech e mid-tier) · ${N_PR} prodotti: revenue 2023-2025, aree terapeutiche e anno di loss of exclusivity (LOE). Valori in USD al cambio medio annuo; market cap al ${D.asof}. Mid-tier spesso a confidenza Low.`
              : `${N_CO} companies (Big Pharma, other large, biotech and mid-tier) · ${N_PR} products: 2023-2025 revenue, therapeutic areas and year of loss of exclusivity (LOE). Values in USD at average annual FX; market cap as of ${D.asof}. Mid-tier often Low confidence.`}
          </p>
        </header>

        <div
          className="sticky top-0 z-[5] -mx-1 px-1 py-2.5 flex flex-wrap gap-2.5 items-end border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]"
          role="search"
        >
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Segmento" : "Segment"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[140px]"
              value={filters.seg}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  seg: e.target.value as PatentCliffSeg | "",
                  co: "",
                }))
              }
            >
              <option value="">{it ? "Tutti" : "All"}</option>
              {PATENT_CLIFF_SEG_ORDER.map((s) => (
                <option key={s} value={s}>
                  {PATENT_CLIFF_SEG_LABEL[s][lang]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Azienda" : "Company"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[140px]"
              value={filters.co}
              onChange={(e) => setFilters((f) => ({ ...f, co: e.target.value }))}
            >
              <option value="">
                {it
                  ? `Tutte (${companiesForFilter.length})`
                  : `All (${companiesForFilter.length})`}
              </option>
              {companiesForFilter.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Area terapeutica" : "Therapeutic area"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[160px]"
              value={filters.ta}
              onChange={(e) => setFilters((f) => ({ ...f, ta: e.target.value }))}
            >
              <option value="">{it ? "Tutte" : "All"}</option>
              {therapeuticAreas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Stato LOE" : "LOE status"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[160px]"
              value={filters.bk}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  bk: e.target.value as PatentCliffBucket | "",
                }))
              }
            >
              <option value="">{it ? "Tutti" : "All"}</option>
              {PATENT_CLIFF_BUCKET_ORDER.map((k) => (
                <option key={k} value={k}>
                  {PATENT_CLIFF_BUCKET_LABEL[k][lang]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted flex-1 min-w-[160px]">
            {it ? "Cerca prodotto" : "Search product"}
            <input
              type="search"
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5"
              placeholder={it ? "es. Keytruda, GLP-1" : "e.g. Keytruda, GLP-1"}
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            />
          </label>
          <button
            type="button"
            className="text-[13px] border border-[rgb(var(--border))] rounded-md px-2.5 py-1.5 text-ink hover:bg-[rgb(var(--accent))]/10"
            onClick={reset}
          >
            {it ? "Reset filtri" : "Reset filters"}
          </button>
        </div>

        <section
          className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-px rounded-[10px] overflow-hidden border border-[rgb(var(--border))] bg-[rgb(var(--border))]"
          aria-label="Summary"
        >
          {[
            {
              b: mcLabel,
              s: it ? "Market cap (USD)" : "Market cap (USD)",
              warn: false,
            },
            {
              b: `${fmtBn(kpis.u25)}bn`,
              s: it
                ? `Revenue 2025 prodotti selezionati (${kpis.n})`
                : `2025 revenue of selected products (${kpis.n})`,
              warn: false,
            },
            {
              b: fmtPct(cagr(kpis.u23, kpis.u25)),
              s: it ? "CAGR 2023-25 della selezione" : "2023-25 CAGR of the selection",
              warn: false,
            },
            {
              b: `${fmtBn(kpis.r1)}bn`,
              s: it ? "A rischio, LOE 2026-2028" : "At risk, LOE 2026-2028",
              warn: true,
            },
            {
              b: `${fmtBn(kpis.risk)}bn`,
              s: it
                ? `A rischio 2026-2031 (${kpis.rev ? Math.round((kpis.risk / kpis.rev) * 100) : 0}% del fatturato)`
                : `At risk 2026-2031 (${kpis.rev ? Math.round((kpis.risk / kpis.rev) * 100) : 0}% of company revenue)`,
              warn: true,
            },
          ].map((kpi) => (
            <div
              key={kpi.s}
              className="bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5 flex flex-col gap-0.5"
            >
              <b
                className={`font-mono font-medium text-[22px] tabular-nums ${
                  kpi.warn ? "text-[#c2410c]" : "text-ink"
                }`}
              >
                {kpi.b}
              </b>
              <span className="text-[12px] text-ink-muted leading-snug">{kpi.s}</span>
            </div>
          ))}
        </section>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#c2410c] font-semibold m-0 mb-1">
            {it ? "Tesi 1 — rischio di perdita" : "Thesis 1 — revenue at risk"}
          </p>
          <h2 className="text-[18px] font-semibold m-0 text-ink">
            {it
              ? "Quanto fatturato le Big Pharma stanno perdendo"
              : "How much revenue Big Pharma is set to lose"}
          </h2>
          <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3 max-w-[72ch]">
            {it
              ? "Share del fatturato FY a rischio per LOE 2026–2031 (arancio 2026–28, oro 2029–31). Il cliff è vicino: serve una soluzione nel breve. Clicca un'azienda per filtrare."
              : "Share of FY revenue exposed to LOE 2026–2031 (orange 2026–28, gold 2029–31). The cliff is near — a short-horizon fix is required. Click a company to filter."}
          </p>
          <div className="flex flex-wrap gap-3 text-[12px] text-ink-muted mb-2">
            <span className="inline-flex items-center gap-1.5">
              <i
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ background: PATENT_CLIFF_BUCKET_COLOR.b1 }}
              />
              {PATENT_CLIFF_BUCKET_LABEL.b1[lang]}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ background: PATENT_CLIFF_BUCKET_COLOR.b2 }}
              />
              {PATENT_CLIFF_BUCKET_LABEL.b2[lang]}
            </span>
            <span className="text-ink-muted">
              {it
                ? `% = revenue prodotti LOE 26–31 / fatturato FY azienda`
                : `% = LOE 26–31 product revenue / company FY revenue`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <RiskPctBarChart
              rows={bigPharmaRiskRows}
              it={it}
              selected={filters.co || null}
              onPick={pickCompany}
              ariaLabel={
                it
                  ? "Percentuale di fatturato a rischio per Big Pharma"
                  : "Percent of FY revenue at risk by Big Pharma"
              }
            />
          </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-5 mt-5 pt-4 border-t border-[rgb(var(--border))]/70">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold m-0 text-ink">
              {it ? "Il patent cliff anno per anno" : "The patent cliff year by year"}
            </h2>
            <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3">
              {it
                ? "Revenue 2025 dei prodotti selezionati, per anno LOE nel mercato principale (USD bn)"
                : "2025 revenue of the selected products, by LOE year in the main market (USD bn)"}
            </p>
            <div className="flex flex-wrap gap-3 text-[12px] text-ink-muted mb-2">
              {(["exp", "b1", "b2", "b3"] as PatentCliffBucket[]).map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <i
                    className="inline-block w-2.5 h-2.5 rounded-sm"
                    style={{ background: PATENT_CLIFF_BUCKET_COLOR[k] }}
                  />
                  {PATENT_CLIFF_BUCKET_LABEL[k][lang]}
                </span>
              ))}
              <span>
                {it ? "Nessun LOE" : "No LOE"}: {naBn}bn
              </span>
            </div>
            <div className="overflow-x-auto">
              <CliffChart rows={filtered} />
            </div>
          </div>

          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold m-0 text-ink">
              {it ? "Aree terapeutiche" : "Therapeutic areas"}
            </h2>
            <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3">
              {it
                ? "Revenue 2025 (USD bn), colorato per stato LOE; crescita 2023-25 a destra"
                : "2025 revenue (USD bn), coloured by LOE status; 2023-25 growth on the right"}
            </p>
            <div className="overflow-x-auto">
              <TaChart rows={filtered} it={it} />
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-[rgb(var(--border))]/70 min-w-0">
          <h2 className="text-[18px] font-semibold m-0 text-ink">
            {it
              ? "Licenze in scadenza, anno per anno"
              : "Licenses expiring, year by year"}
          </h2>
          <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3 max-w-[78ch]">
            {it
              ? `${licenseYearTotal} licenze complessive dal 2026 al 2040 (un farmaco co-commercializzato conta una volta). Il numero sopra ogni barra è quante perdono l'esclusività in quell'anno.`
              : `${licenseYearTotal} licenses in total from 2026 to 2040 (a co-marketed drug counts once). The number above each bar is how many lose exclusivity that year.`}
          </p>
          <div className="overflow-x-auto">
            <LicenseYearChart rows={filtered} it={it} />
          </div>
        </div>
        </section>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#c2410c] font-semibold m-0 mb-1">
            {it ? "Tesi 2 — dove colpisce" : "Thesis 2 — where it hits"}
          </p>
          <h2 className="text-[18px] font-semibold m-0 text-ink">
            {it ? "Aziende · prodotti in scadenza" : "Companies · products at LOE"}
          </h2>
          <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3 max-w-[80ch]">
            {it
              ? "Tabella completa solo con Company = All. Seleziona un'azienda (qui o in Tesi 1) per vedere solo quella riga e i prodotti LOE: indicazione, share, efficacia, safety."
              : "Full table only when Company = All. Select a company (here or in Thesis 1) to show only that row and its LOE products: indication, share, efficacy, safety."}
          </p>
          {filters.co ? (
            <p className="text-[12px] text-ink-muted m-0 mb-2">
              {it ? "Filtro attivo: " : "Active filter: "}
              <b className="text-ink">{filters.co}</b>
              {" · "}
              <button
                type="button"
                className="text-[rgb(var(--accent))] hover:underline font-medium"
                onClick={() => setFilters((f) => ({ ...f, co: "" }))}
              >
                {it ? "Mostra tutte (All)" : "Show all (All)"}
              </button>
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  {[
                    "#",
                    it ? "Azienda" : "Company",
                    "Mcap $bn",
                    it ? "Revenue $bn" : "Revenue $bn",
                    it ? "Top prodotti" : "Top products",
                    "LOE exposure",
                    it ? "A rischio 26-31" : "At risk 26-31",
                    it ? "Pipeline chiave" : "Key pipeline",
                  ].map((h) => (
                    <th
                      key={h}
                      className="text-[11px] uppercase tracking-wide text-ink-muted font-semibold text-left px-2 py-2 border-b border-[rgb(var(--border))] whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {companyRowsVisible.map((r) => {
                  const tot = Math.max(r.rev, 1);
                  let acc = 0;
                  const risk = (r.b.b1 + r.b.b2) / tot;
                  const sel = filters.co === r.name;
                  const rank =
                    companyRowsByRisk.findIndex((x) => x.name === r.name) + 1;
                  return (
                    <Fragment key={r.name}>
                      <tr
                        className={`cursor-pointer border-b border-[rgb(var(--border))]/60 hover:bg-[rgb(var(--accent))]/8 ${
                          sel ? "bg-[rgb(var(--accent))]/12" : ""
                        }`}
                        onClick={() => pickCompany(r.name)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") pickCompany(r.name);
                        }}
                      >
                        <td className="px-2 py-1.5 font-mono tabular-nums text-right text-ink-muted">
                          {rank}
                        </td>
                        <td className="px-2 py-1.5">
                          <b className="text-ink">{r.name}</b>
                          <div className="text-[12px] text-ink-muted">
                            {r.ctry} · {r.t}
                            {r.seg ? (
                              <>
                                {" · "}
                                {PATENT_CLIFF_SEG_LABEL[r.seg][lang]}
                              </>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                          {r.mcap > 0
                            ? r.mcap.toLocaleString("en-US", {
                                maximumFractionDigits: 0,
                              })
                            : "—"}
                        </td>
                        <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                          {fmtBn(r.rev)}
                        </td>
                        <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                          {Math.round((r.top / tot) * 100)}%
                        </td>
                        <td className="px-2 py-1.5 min-w-[160px]">
                          <div className="relative h-2 rounded-sm bg-[rgb(var(--border))] overflow-hidden">
                            {(["exp", "b1", "b2", "b3"] as PatentCliffBucket[]).map(
                              (k) => {
                                const w = (r.b[k] / tot) * 100;
                                if (w <= 0) return null;
                                const left = acc;
                                acc += w;
                                return (
                                  <i
                                    key={k}
                                    className="absolute inset-y-0 rounded-sm"
                                    style={{
                                      left: `${left}%`,
                                      width: `${w}%`,
                                      background: PATENT_CLIFF_BUCKET_COLOR[k],
                                    }}
                                    title={`${PATENT_CLIFF_BUCKET_LABEL[k][lang]}: ${fmtBn(r.b[k])}bn`}
                                  />
                                );
                              },
                            )}
                          </div>
                        </td>
                        <td
                          className="px-2 py-1.5 font-mono tabular-nums text-right font-medium"
                          style={{ color: risk > 0.4 ? "#c2410c" : undefined }}
                        >
                          {Math.round(risk * 100)}%
                        </td>
                        <td className="px-2 py-1.5 text-[12px] text-ink-muted min-w-[220px] leading-snug">
                          {r.pipe}
                        </td>
                      </tr>
                      {sel ? (
                        <tr className="bg-[rgb(var(--accent))]/6">
                          <td colSpan={8} className="px-3 py-3">
                            <div className="text-[12px] font-semibold text-ink mb-2">
                              {it
                                ? `Prodotti LOE 2026–2031 · ${r.name} (${selectedCoLoeProducts.length})`
                                : `LOE 2026–2031 products · ${r.name} (${selectedCoLoeProducts.length})`}
                            </div>
                            {selectedCoLoeProducts.length === 0 ? (
                              <p className="text-[12.5px] text-ink-muted m-0">
                                {it
                                  ? "Nessun prodotto LOE 2026–2031 per i filtri attuali."
                                  : "No LOE 2026–2031 products for the current filters."}
                              </p>
                            ) : (
                              <div className="overflow-x-auto rounded-md border border-[rgb(var(--border))]/70">
                                <table className="w-full border-collapse text-[12.5px]">
                                  <thead>
                                    <tr className="bg-[rgb(var(--panel-lab-card-bg))]">
                                      {(it
                                        ? [
                                            "Prodotto",
                                            "Indicazione",
                                            "% pazienti / mkt share",
                                            "Efficacia",
                                            "Safety / AE",
                                            "LOE",
                                            "Rev ’25",
                                            "% FY",
                                          ]
                                        : [
                                            "Product",
                                            "Indication",
                                            "Patients / mkt share",
                                            "Efficacy",
                                            "Safety / AE",
                                            "LOE",
                                            "Rev ’25",
                                            "% FY",
                                          ]
                                      ).map((h) => (
                                        <th
                                          key={h}
                                          className="text-[10.5px] uppercase tracking-wide text-ink-muted font-semibold text-left px-2 py-2 border-b border-[rgb(var(--border))] whitespace-nowrap"
                                        >
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {selectedCoLoeProducts.map((p) => {
                                      const clin = cliffProductClinical(p, r.rev);
                                      const fyPct =
                                        r.rev > 0
                                          ? Math.round(((p.u[2] || 0) / r.rev) * 100)
                                          : 0;
                                      const on = selectedIncumbent === p.p;
                                      const nComp = competitorsForIncumbent(p.p).length;
                                      return (
                                        <tr
                                          key={`${p.co}|${p.p}`}
                                          role="button"
                                          tabIndex={0}
                                          aria-pressed={on}
                                          className={`border-b border-[rgb(var(--border))]/50 align-top cursor-pointer transition-colors ${
                                            on
                                              ? "bg-[rgb(var(--accent))]/12"
                                              : "hover:bg-[rgb(var(--accent))]/8"
                                          }`}
                                          onClick={() =>
                                            setSelectedIncumbent((prev) =>
                                              prev === p.p ? null : p.p,
                                            )
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                              e.preventDefault();
                                              setSelectedIncumbent((prev) =>
                                                prev === p.p ? null : p.p,
                                              );
                                            }
                                          }}
                                        >
                                          <td className="px-2 py-2 min-w-[140px]">
                                            <b className="text-[rgb(var(--accent))] underline-offset-2">
                                              {p.p}
                                            </b>
                                            <div className="text-[11px] text-ink-muted">
                                              {p.m}
                                            </div>
                                            <span
                                              className="inline-block mt-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                              style={{
                                                background: `${PATENT_CLIFF_BUCKET_COLOR[p.bk]}22`,
                                                color: PATENT_CLIFF_BUCKET_COLOR[p.bk],
                                              }}
                                            >
                                              {PATENT_CLIFF_BUCKET_LABEL[p.bk][lang]}
                                            </span>
                                            <div className="text-[10.5px] text-ink-muted mt-1">
                                              {nComp
                                                ? it
                                                  ? `${nComp} challenger`
                                                  : `${nComp} challenger${nComp === 1 ? "" : "s"}`
                                                : it
                                                  ? "Nessun challenger mappato"
                                                  : "No challengers mapped"}
                                            </div>
                                          </td>
                                          <td className="px-2 py-2 text-ink leading-snug min-w-[140px]">
                                            {clin.indication}
                                          </td>
                                          <td className="px-2 py-2 text-ink-muted leading-snug min-w-[150px]">
                                            {clin.share}
                                          </td>
                                          <td className="px-2 py-2 text-ink leading-snug min-w-[200px]">
                                            {clin.efficacy}
                                          </td>
                                          <td className="px-2 py-2 text-ink-muted leading-snug min-w-[180px]">
                                            {clin.safety}
                                          </td>
                                          <td className="px-2 py-2 font-mono tabular-nums whitespace-nowrap">
                                            {p.ly ?? "—"}
                                            <div className="text-[10.5px] text-ink-muted">
                                              {p.lus}
                                              {p.leu ? ` / ${p.leu}` : ""}
                                            </div>
                                          </td>
                                          <td className="px-2 py-2 font-mono tabular-nums text-right whitespace-nowrap">
                                            {fmtBn(p.u[2] || 0)}bn
                                          </td>
                                          <td
                                            className="px-2 py-2 font-mono tabular-nums text-right font-medium"
                                            style={{
                                              color: fyPct >= 15 ? "#c2410c" : undefined,
                                            }}
                                          >
                                            {fyPct}%
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            <p className="text-[11px] text-ink-muted m-0 mt-2">
                              {it
                                ? "Clicca un prodotto per vedere i challenger. Share / efficacia / safety da dossier Top5 quando disponibile."
                                : "Click a product to see challengers. Share / efficacy / safety from Top5 dossiers when available."}
                            </p>
                            {selectedIncumbent ? (
                              <div className="mt-3 rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))]/30 overflow-hidden">
                                <div className="px-4 py-3 border-b border-[rgb(var(--border))]/60">
                                  <h4 className="text-[14px] font-semibold m-0 text-ink">
                                    {it
                                      ? "Challenger — chi attacca più forte"
                                      : "Challengers — who is attacking hardest"}
                                  </h4>
                                  <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">
                                    Vs {selectedIncumbent}
                                  </p>
                                </div>
                                {selectedChallengers.length === 0 ? (
                                  <p className="m-0 px-4 py-6 text-[12.5px] text-ink-muted">
                                    {it
                                      ? `Nessun competitor mappato per ${selectedIncumbent}.`
                                      : `No competitors mapped for ${selectedIncumbent}.`}
                                  </p>
                                ) : (
                                  <ul className="m-0 p-0 list-none divide-y divide-[rgb(var(--border))]/30 max-h-[min(55vh,520px)] overflow-y-auto">
                                    {selectedChallengers.map((c) => (
                                      <li
                                        key={`${c.name}-${c.co}-${c.phase}`}
                                        className="px-4 py-3"
                                      >
                                        <div className="flex items-start justify-between gap-2 flex-wrap">
                                          <div className="min-w-0">
                                            <div className="text-[13px] font-semibold text-ink">
                                              {c.name}
                                            </div>
                                            <div className="text-[12px] text-ink-muted mt-0.5">
                                              {[c.co, c.modality]
                                                .filter(Boolean)
                                                .join(" · ")}
                                            </div>
                                          </div>
                                          <ThreatPill t={c.threat} />
                                        </div>
                                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-md border border-[rgb(var(--border))]/50 bg-[rgb(var(--panel-lab-card-bg))]/60 px-2.5 py-2">
                                          <ChallengerField
                                            label={
                                              c.target
                                                ? "Target"
                                                : it
                                                  ? "MoA / target"
                                                  : "MoA / target"
                                            }
                                          >
                                            {c.target || c.moa || null}
                                          </ChallengerField>
                                          <ChallengerField
                                            label={it ? "Meccanismo (MoA)" : "MoA"}
                                          >
                                            {c.target && c.moa ? c.moa : null}
                                          </ChallengerField>
                                          <ChallengerField
                                            label={
                                              it ? "Stadio di sviluppo" : "Development stage"
                                            }
                                          >
                                            {c.phase || null}
                                          </ChallengerField>
                                        </div>
                                        {(c.efficacy || c.safety) && (
                                          <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2">
                                            <ChallengerField
                                              label={it ? "Efficacia" : "Efficacy"}
                                            >
                                              {c.efficacy || null}
                                            </ChallengerField>
                                            <ChallengerField label="Safety / AE">
                                              {c.safety || null}
                                            </ChallengerField>
                                          </div>
                                        )}
                                        {c.note ? (
                                          <p className="text-[12px] text-ink-muted mt-1.5 mb-0 leading-relaxed">
                                            {c.note}
                                          </p>
                                        ) : null}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
          <h2 className="text-[22px] font-semibold m-0 text-ink">
            {it
              ? "Tutte le indicazioni del patent cliff"
              : "Every patent-cliff indication"}
          </h2>
          <p className="text-[13px] text-ink-muted mt-2 mb-3 max-w-[80ch] leading-relaxed">
            {it
              ? `${vcRanked.length} indicazioni, non solo le prime 5. Ogni bolla è un'indicazione. Asse X: revenue 2025 che perde esclusività tra il 2026 e il 2032. Asse Y: crescita annua 2023-25. Dimensione: numero di blockbuster in scadenza (≥ USD 1bn).`
              : `${vcRanked.length} indications, not only the top 5. Each bubble is an indication. Horizontal axis: 2025 revenue losing exclusivity between 2026 and 2032. Vertical axis: 2023-25 annual growth. Size: number of expiring blockbusters (≥ USD 1bn).`}
          </p>
          <div className="flex flex-wrap gap-3 text-[12px] text-ink-muted mb-2">
            {PATENT_CLIFF_GROUP_ORDER.map((g) => (
              <span key={g} className="inline-flex items-center gap-1.5">
                <i
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ background: PATENT_CLIFF_GROUP_COLOR[g] }}
                />
                {PATENT_CLIFF_GROUP_LABEL[g][lang]}
              </span>
            ))}
          </div>
          {vcAreas.length ? (
            <div className="overflow-x-auto">
              <VcBubbleMap areas={vcAreas} sel={vcSel} onSelect={setVcSel} it={it} />
            </div>
          ) : (
            <p className="text-[13px] text-ink-muted py-8 text-center m-0">
              {it
                ? "Nessuna indicazione con i filtri attuali."
                : "No indications match the current filters."}
            </p>
          )}
          <p className="text-[12px] text-ink-muted mt-2 mb-3">
            {it
              ? "Le etichette stanno sulle indicazioni più grandi; l'elenco sotto le mostra tutte. Clicca una bolla o una riga per evidenziarla. I farmaci co-commercializzati contano una volta."
              : "Labels sit on the largest indications; the list below shows every one. Click a bubble or a row to highlight it. Co-marketed drugs count once."}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  {[
                    it ? "Indicazione" : "Indication",
                    it ? "In scadenza 26-32 ($bn)" : "Expiring 26-32 ($bn)",
                    "",
                    it ? "Licenze" : "Licenses",
                    it ? "Crescita 23-25" : "Growth 23-25",
                    it ? "Farmaci in scadenza (anno LOE)" : "Expiring drugs (LOE year)",
                  ].map((h, i) => (
                    <th
                      key={`${h}-${i}`}
                      className={`text-[11px] uppercase tracking-wide text-ink font-semibold px-2 py-2 border-b border-[rgb(var(--border))] whitespace-nowrap ${
                        i === 1 || i === 4 ? "text-right" : "text-left"
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vcRanked.map((a) => {
                  const g = (a.g || "oth") as PatentCliffGroup;
                  const on = vcSel === a.k;
                  return (
                    <tr
                      key={a.k}
                      className={`border-b border-[rgb(var(--border))]/60 align-middle text-ink cursor-pointer hover:bg-[rgb(var(--accent))]/8 ${
                        on ? "bg-[rgb(var(--accent))]/12" : ""
                      }`}
                      onClick={() => setVcSel(on ? null : a.k)}
                    >
                      <td className="px-2 py-1.5 text-ink">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                          style={{ background: PATENT_CLIFF_GROUP_COLOR[g] }}
                        />
                        <b className="text-ink">{a.k}</b>
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right text-ink">
                        {fmtBn(a.risk)}
                      </td>
                      <td className="px-2 py-1.5 min-w-[100px]">
                        <div className="relative h-2 rounded-sm bg-[rgb(var(--border))] overflow-hidden">
                          <i
                            className="absolute inset-y-0 left-0 rounded-sm"
                            style={{
                              width: `${(a.risk / vcMax) * 100}%`,
                              background: PATENT_CLIFF_GROUP_COLOR[g],
                            }}
                          />
                        </div>
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-ink" title={`${a.bb} blockbusters of ${a.n}`}>
                        {a.n}
                        <span className="text-ink-muted"> · {a.bb} bb</span>
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right text-ink">
                        {fmtPct(cagr(a.u0, a.u2))}
                      </td>
                      <td className="px-2 py-1.5 text-[12px] text-ink">
                        {a.mols.map((m, i) => (
                          <span key={`${m.n}-${m.co}`}>
                            {i > 0 ? ", " : ""}
                            {m.n} <span className="text-ink-muted">{m.ly ?? "—"}</span>
                          </span>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="text-[12px] text-ink-muted max-w-[100ch] leading-relaxed">
          {it
            ? "Fonti: bilanci annuali, filing 10-K/20-F e risultati FY2023-FY2025; market cap da companiesmarketcap.com. Takeda: FY aprile-marzo; CSL: FY giugno. La revenue alliance è riportata da ciascuna società (alcuni farmaci compaiono due volte). LOE con confidenza «Low» sono stime indicative. Non è una raccomandazione di investimento."
            : "Sources: annual reports, 10-K/20-F filings and FY2023-FY2025 results releases; market cap from companiesmarketcap.com. Takeda: April-March fiscal years; CSL: June fiscal years. Alliance product revenue is as reported by each company (some drugs appear twice). LOE dates with «Low» confidence are indicative estimates. Not an investment recommendation."}
        </footer>
      </div>
    </DeskPageScroll>
  );
}
