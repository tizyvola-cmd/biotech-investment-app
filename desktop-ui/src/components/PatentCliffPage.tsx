/**
 * Big Pharma Patent Cliff desk — Vi26 strategic-plan modality:
 * sticky filters, KPI strip, LOE-year cliff + TA stacked bars,
 * company / product tables, indication bubble map + ranking.
 */
import { useEffect, useMemo, useState } from "react";
import rawDataset from "../sheet/patentCliffDataset.json";
import {
  PATENT_CLIFF_BUCKET_COLOR,
  PATENT_CLIFF_BUCKET_LABEL,
  PATENT_CLIFF_BUCKET_ORDER,
  PATENT_CLIFF_GROUP_COLOR,
  PATENT_CLIFF_GROUP_LABEL,
  PATENT_CLIFF_GROUP_ORDER,
  type PatentCliffBucket,
  type PatentCliffDataset,
  type PatentCliffGroup,
  type PatentCliffProduct,
  type PatentCliffVcArea,
} from "../sheet/patentCliffMeta";
import { DeskPageScroll } from "./DeskPageScroll";

const D = rawDataset as PatentCliffDataset;

type SortKey =
  | "co"
  | "p"
  | "ta"
  | "u0"
  | "u1"
  | "u2"
  | "g"
  | "ly"
  | "lus"
  | "cf";

type Filters = {
  co: string;
  ta: string;
  bk: PatentCliffBucket | "";
  q: string;
};

const FILTER_LS = "pc-filters-v1";

function fmtBn(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return (v / 1000).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtMn(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return Math.round(v).toLocaleString("en-US");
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

function productVal(p: PatentCliffProduct, k: SortKey): number | string | null {
  if (k === "u0") return p.u[0];
  if (k === "u1") return p.u[1];
  if (k === "u2") return p.u[2];
  if (k === "g") return p.u[1] ? (p.u[2] ?? 0) / p.u[1] - 1 : null;
  if (k === "ly") return p.ly ?? 9999;
  return p[k];
}

function LoePill({ bk, ly }: { bk: PatentCliffBucket; ly: number | null }) {
  const color = PATENT_CLIFF_BUCKET_COLOR[bk];
  const dark = bk === "b2" || bk === "na";
  return (
    <span
      className="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ background: color, color: dark ? "#1b1400" : "#fff" }}
      title={PATENT_CLIFF_BUCKET_LABEL[bk].en}
    >
      {ly ?? "n.a."}
    </span>
  );
}

function Spark({ u }: { u: (number | null)[] }) {
  const v = u.map((x) => x || 0);
  const m = Math.max(1, ...v);
  const w = 54;
  const h = 18;
  const pts = v
    .map((x, i) => `${3 + (i * (w - 6)) / 2},${h - 2 - ((h - 4) * x) / m}`)
    .join(" ");
  const last = pts.split(" ")[2]?.split(",") ?? ["0", "0"];
  return (
    <svg width={w} height={h} aria-hidden>
      <polyline
        points={pts}
        fill="none"
        stroke="rgb(var(--accent))"
        strokeWidth={1.5}
      />
      <circle cx={+last[0]} cy={+last[1]} r={2.2} fill="rgb(var(--accent))" />
    </svg>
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
  const W = 760;
  const H = 440;
  const L = 54;
  const R = 24;
  const T = 20;
  const B = 46;
  const xmax = Math.ceil(Math.max(1, ...areas.map((a) => a.risk)) / 10000) * 10;
  const ys = areas.map((a) => (cagr(a.u0, a.u2) ?? 0) * 100);
  const ymin = Math.floor(Math.min(-10, ...ys) / 10) * 10;
  const ymax = Math.ceil((Math.max(...ys) + 8) / 10) * 10;
  const X = (v: number) => L + ((W - L - R) * v) / xmax;
  const Y = (v: number) => T + (H - T - B) * (1 - (v - ymin) / (ymax - ymin));
  const rad = (n: number) => 5 + Math.sqrt(n) * 6;
  const qx = X(10);
  const qy = Y(10);
  const yTicks: number[] = [];
  for (let g = ymin; g <= ymax; g += 10) yTicks.push(g);
  const xTicks: number[] = [];
  for (let v = 0; v <= xmax; v += 10) xTicks.push(v);
  const order = [...areas].sort((a, b) => b.bb - a.bb);
  const lbl = new Set(
    areas
      .filter((a) => a.risk >= 8000 || ((cagr(a.u0, a.u2) ?? 0) >= 0.3 && a.risk >= 5000))
      .map((a) => a.k),
  );

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-full" role="img" aria-label="Indication map">
      <rect
        x={qx}
        y={T}
        width={W - R - qx}
        height={Math.max(0, qy - T)}
        fill="rgb(var(--accent) / 0.12)"
      />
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
      <line
        x1={qx}
        x2={qx}
        y1={T}
        y2={H - B}
        stroke="rgb(var(--ink-muted))"
        strokeDasharray="3 3"
      />
      <line
        x1={L}
        x2={W - R}
        y1={qy}
        y2={qy}
        stroke="rgb(var(--ink-muted))"
        strokeDasharray="3 3"
      />
      <text
        x={W - R - 6}
        y={T + 14}
        textAnchor="end"
        className="fill-[rgb(var(--ink-muted))] text-[11px] italic"
      >
        {it
          ? "Gap grande + mercato in crescita: domanda pharma più forte"
          : "Large gap + growing market: strongest pharma demand"}
      </text>
      <text
        x={W - R - 6}
        y={H - B - 8}
        textAnchor="end"
        className="fill-[rgb(var(--ink-muted))] text-[11px] italic"
      >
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
      {order.map((a) => {
        const cx = X(a.risk / 1000);
        const cy = Y((cagr(a.u0, a.u2) ?? 0) * 100);
        const r = rad(a.bb);
        const g = (a.g || "oth") as PatentCliffGroup;
        const on = sel === a.k;
        return (
          <g
            key={a.k}
            className="cursor-pointer"
            onClick={() => onSelect(on ? null : a.k)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(on ? null : a.k);
              }
            }}
          >
            <title>
              {`${a.k}\n${fmtBn(a.risk)}bn · ${a.bb}/${a.n} BB · ${fmtPct(cagr(a.u0, a.u2))}/yr`}
            </title>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill={PATENT_CLIFF_GROUP_COLOR[g]}
              fillOpacity={on ? 1 : 0.82}
              stroke={on ? "rgb(var(--ink))" : "rgb(var(--bg-deep))"}
              strokeWidth={on ? 2 : 2}
            />
            {lbl.has(a.k) ? (
              <text
                x={cx + r + 5}
                y={cy + 4}
                className="fill-ink text-[12px] pointer-events-none"
              >
                {a.k.replace(/ \(.*\)/, "")}
              </text>
            ) : null}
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
          ta: s.ta || "",
          bk: (s.bk as PatentCliffBucket | "") || "",
          q: s.q || "",
        };
      }
    } catch {
      /* ignore */
    }
    return { co: "", ta: "", bk: "", q: "" };
  });
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({
    k: "u2",
    dir: -1,
  });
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

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return D.pr.filter(
      (p) =>
        (!filters.co || p.co === filters.co) &&
        (!filters.ta || p.ta === filters.ta) &&
        (!filters.bk || p.bk === filters.bk) &&
        (!q || `${p.p} ${p.m} ${p.ind}`.toLowerCase().includes(q)),
    );
  }, [filters]);

  const sortedProducts = useMemo(() => {
    const rows = [...filtered];
    const { k, dir } = sort;
    rows.sort((a, b) => {
      const x = productVal(a, k);
      const y = productVal(b, k);
      if (x == null) return 1;
      if (y == null) return -1;
      if (x === y) return 0;
      return (x > y ? 1 : -1) * dir;
    });
    return rows;
  }, [filtered, sort]);

  const companyRows = useMemo(() => {
    return D.co.map((c) => {
      const pr = D.pr.filter((p) => p.co === c.name);
      const b = {} as Record<PatentCliffBucket, number>;
      PATENT_CLIFF_BUCKET_ORDER.forEach((k) => {
        b[k] = sum(pr.filter((p) => p.bk === k).map((p) => p.u[2] || 0));
      });
      return { ...c, top: sum(pr.map((p) => p.u[2] || 0)), b };
    });
  }, []);

  const kpis = useMemo(() => {
    const cos = filters.co
      ? D.co.filter((c) => c.name === filters.co)
      : D.co;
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
  }, [filters.co, filtered]);

  const naBn = useMemo(
    () => fmtBn(sum(filtered.filter((p) => p.bk === "na").map((p) => p.u[2] || 0))),
    [filtered],
  );

  const toggleSort = (k: SortKey) => {
    setSort((prev) => ({
      k,
      dir:
        prev.k === k
          ? prev.dir === 1
            ? -1
            : 1
          : (["co", "p", "ta", "lus", "cf"].includes(k) || k === "ly" ? 1 : -1),
    }));
  };

  const reset = () => setFilters({ co: "", ta: "", bk: "", q: "" });

  const pickCompany = (name: string) => {
    setFilters((f) => ({ ...f, co: f.co === name ? "" : name }));
  };

  const mcLabel =
    kpis.mc >= 1000
      ? `${(kpis.mc / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} T`
      : `${kpis.mc.toLocaleString("en-US", { maximumFractionDigits: 0 })}bn`;

  const lang = it ? "it" : "en";
  const vcAreas = D.vc.cl;
  const vcRanked = useMemo(
    () => [...vcAreas].sort((a, b) => b.risk - a.risk),
    [vcAreas],
  );
  const vcMax = vcRanked[0]?.risk || 1;

  return (
    <DeskPageScroll data-page="patentCliff" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-5 py-5 pb-12 flex flex-col gap-5">
        <header>
          <h1 className="text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight m-0 text-ink">
            {it ? "Patent cliff Big Pharma" : "Big Pharma Patent Cliff"}
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] text-ink-muted max-w-[75ch] leading-relaxed">
            {it
              ? `Le 20 maggiori innovative pharma per market cap: revenue dei prodotti principali 2023-2025, aree terapeutiche e anno di loss of exclusivity (LOE). Valori in USD al cambio medio annuo; market cap al ${D.asof}.`
              : `The 20 largest innovative pharma companies by market cap: revenue of the main products 2023-2025, therapeutic areas and year of loss of exclusivity (LOE). Values in USD at the average annual exchange rate; market cap as of ${D.asof}.`}
          </p>
        </header>

        <div
          className="sticky top-0 z-[5] -mx-1 px-1 py-2.5 flex flex-wrap gap-2.5 items-end border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]"
          role="search"
        >
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Azienda" : "Company"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[140px]"
              value={filters.co}
              onChange={(e) => setFilters((f) => ({ ...f, co: e.target.value }))}
            >
              <option value="">{it ? "Tutte (20)" : "All (20)"}</option>
              {D.co.map((c) => (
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

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-5">
          <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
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
          </section>

          <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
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
          </section>
        </div>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
          <h2 className="text-[18px] font-semibold m-0 text-ink">
            {it ? "Aziende" : "Companies"}
          </h2>
          <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3">
            {it
              ? "Clicca una riga per filtrare i prodotti. Exposure = revenue 2025 dei prodotti elencati per stato LOE, in % del fatturato dell'ultimo FY."
              : "Click a row to filter the products. Exposure = 2025 revenue of the listed products by LOE status, as a % of last fiscal year's revenue."}
          </p>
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
                {companyRows.map((r) => {
                  const tot = Math.max(r.rev, 1);
                  let acc = 0;
                  const risk = (r.b.b1 + r.b.b2) / tot;
                  const sel = filters.co === r.name;
                  return (
                    <tr
                      key={r.name}
                      className={`cursor-pointer border-b border-[rgb(var(--border))]/60 hover:bg-[rgb(var(--accent))]/8 ${
                        sel ? "bg-[rgb(var(--accent))]/12" : ""
                      }`}
                      onClick={() => pickCompany(r.name)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") pickCompany(r.name);
                      }}
                    >
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right">{r.rk}</td>
                      <td className="px-2 py-1.5">
                        <b className="text-ink">{r.name}</b>
                        <div className="text-[12px] text-ink-muted">
                          {r.ctry} · {r.t}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                        {r.mcap.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                        {fmtBn(r.rev)}
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                        {Math.round((r.top / tot) * 100)}%
                      </td>
                      <td className="px-2 py-1.5 min-w-[160px]">
                        <div className="relative h-2 rounded-sm bg-[rgb(var(--border))] overflow-hidden">
                          {(["exp", "b1", "b2", "b3"] as PatentCliffBucket[]).map((k) => {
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
                          })}
                        </div>
                      </td>
                      <td
                        className="px-2 py-1.5 font-mono tabular-nums text-right"
                        style={{ color: risk > 0.4 ? "#c2410c" : undefined }}
                      >
                        {Math.round(risk * 100)}%
                      </td>
                      <td className="px-2 py-1.5 text-[12px] text-ink-muted min-w-[220px] leading-snug">
                        {r.pipe}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
          <h2 className="text-[18px] font-semibold m-0 text-ink">
            {it ? "Prodotti" : "Products"}
          </h2>
          <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3">
            {sortedProducts.length}{" "}
            {it
              ? "prodotti · USD mn · clicca le intestazioni per ordinare · LOE = anno di loss of exclusivity nel mercato principale"
              : "products · USD mn · click the headers to sort · LOE = year of loss of exclusivity in the main market"}
          </p>
          <div className="overflow-auto max-h-[640px]">
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 bg-[rgb(var(--panel-lab-card-bg))] z-[1]">
                <tr>
                  {(
                    [
                      ["co", it ? "Azienda" : "Company", false],
                      ["p", it ? "Prodotto" : "Product", false],
                      ["ta", it ? "Area" : "Therapeutic area", false],
                      ["u0", "2023", true],
                      ["u1", "2024", true],
                      ["u2", "2025", true],
                      ["g", it ? "Var. 25/24" : "Chg. 25/24", true],
                      ["tr", it ? "Trend" : "Trend", false],
                      ["ly", "LOE", true],
                      ["lus", "US / EU", false],
                      ["cf", it ? "Conf." : "Confid.", false],
                    ] as [SortKey | "tr", string, boolean][]
                  ).map(([kk, label, num]) => (
                    <th
                      key={kk}
                      className={`text-[11px] uppercase tracking-wide text-ink-muted font-semibold px-2 py-2 border-b border-[rgb(var(--border))] whitespace-nowrap ${
                        num ? "text-right" : "text-left"
                      } ${kk !== "tr" ? "cursor-pointer select-none" : ""}`}
                      onClick={kk === "tr" ? undefined : () => toggleSort(kk)}
                      aria-sort={
                        sort.k === kk
                          ? sort.dir > 0
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                    >
                      {label}
                      {sort.k === kk ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedProducts.map((p) => (
                  <tr
                    key={`${p.co}|${p.p}`}
                    className="border-b border-[rgb(var(--border))]/60 hover:bg-[rgb(var(--accent))]/8 align-top"
                  >
                    <td className="px-2 py-1.5">{p.co}</td>
                    <td className="px-2 py-1.5">
                      <b className="text-ink">{p.p}</b>
                      <small className="block text-[11.5px] text-ink-muted">
                        {p.m} · {p.ind}
                      </small>
                    </td>
                    <td className="px-2 py-1.5 text-[12px] text-ink-muted">{p.ta}</td>
                    <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                      {fmtMn(p.u[0])}
                    </td>
                    <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                      {fmtMn(p.u[1])}
                    </td>
                    <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                      <b>{fmtMn(p.u[2])}</b>
                    </td>
                    <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                      {fmtPct(p.u[1] ? (p.u[2] ?? 0) / p.u[1] - 1 : null)}
                    </td>
                    <td className="px-2 py-1.5">
                      <Spark u={p.u} />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <LoePill bk={p.bk} ly={p.ly} />
                    </td>
                    <td className="px-2 py-1.5 text-[12px] text-ink-muted">
                      {p.lus}
                      <br />
                      {p.leu}
                      {p.note ? (
                        <>
                          <br />
                          <i>{p.note}</i>
                        </>
                      ) : null}
                    </td>
                    <td className="px-2 py-1.5 text-[12px] text-ink-muted">{p.cf}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 min-w-0">
          <h2 className="text-[22px] font-semibold m-0 text-ink">
            {it
              ? "Dove si apre lo spazio: patent cliff per indicazione"
              : "Where the space opens up: patent cliff by indication"}
          </h2>
          <p className="text-[13px] text-ink-muted mt-2 mb-3 max-w-[80ch] leading-relaxed">
            {it
              ? "Ogni bolle è un'area di indicazione. Asse X: revenue 2025 che perde esclusività tra 2026 e 2032. Asse Y: crescita annua 2023-25. Dimensione: numero di blockbuster in scadenza (≥ USD 1bn)."
              : "Each bubble is an indication area. Horizontal axis: 2025 revenue losing exclusivity between 2026 and 2032. Vertical axis: 2023-25 annual growth. Size: number of expiring blockbusters (≥ USD 1bn)."}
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
            <span>
              {it
                ? "Dimensione = n. blockbuster in scadenza"
                : "Bubble size = number of expiring blockbusters"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <VcBubbleMap
              areas={vcAreas}
              sel={vcSel}
              onSelect={setVcSel}
              it={it}
            />
          </div>
          <p className="text-[12px] text-ink-muted mt-2 mb-3">
            {it
              ? "I farmaci co-commercializzati contano una sola volta (es. Eliquis BMS+Pfizer). Clicca una bolle per evidenziare la riga in tabella."
              : "Co-marketed drugs are counted once (e.g. Eliquis BMS+Pfizer). Click a bubble to highlight the table row."}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  {[
                    it ? "Area di indicazione" : "Indication area",
                    it ? "In scadenza 26-32 ($bn)" : "Expiring 26-32 ($bn)",
                    "",
                    "Blockbusters",
                    it ? "Crescita 23-25" : "Growth 23-25",
                    it ? "Farmaci in scadenza (anno LOE)" : "Expiring drugs (LOE year)",
                    it ? "Cosa cerca la pharma (next-gen)" : "What pharma is looking for (next-gen)",
                  ].map((h, i) => (
                    <th
                      key={i}
                      className={`text-[11px] uppercase tracking-wide text-ink-muted font-semibold px-2 py-2 border-b border-[rgb(var(--border))] whitespace-nowrap ${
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
                  return (
                    <tr
                      key={a.k}
                      className={`border-b border-[rgb(var(--border))]/60 align-middle ${
                        vcSel === a.k ? "bg-[rgb(var(--accent))]/12" : ""
                      }`}
                    >
                      <td className="px-2 py-1.5">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                          style={{ background: PATENT_CLIFF_GROUP_COLOR[g] }}
                        />
                        <b>{a.k}</b>
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right">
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
                      <td className="px-2 py-1.5" title={`${a.bb} blockbusters of ${a.n} drugs`}>
                        <div className="flex gap-0.5 flex-wrap">
                          {Array.from({ length: a.bb }).map((_, i) => (
                            <i
                              key={`f${i}`}
                              className="inline-block w-2 h-2 rounded-full bg-ink"
                            />
                          ))}
                          {Array.from({ length: Math.max(0, a.n - a.bb) }).map((_, i) => (
                            <i
                              key={`o${i}`}
                              className="inline-block w-2 h-2 rounded-full border border-[rgb(var(--ink-muted))]"
                            />
                          ))}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-right">
                        {fmtPct(cagr(a.u0, a.u2))}
                      </td>
                      <td className="px-2 py-1.5 text-[12px]">
                        {a.mols.map((m, i) => (
                          <span key={m.n}>
                            {i > 0 ? ", " : ""}
                            {m.n}{" "}
                            <span className="text-ink-muted">{m.ly}</span>
                          </span>
                        ))}
                      </td>
                      <td className="px-2 py-1.5 text-[12px] text-ink-muted min-w-[220px]">
                        {a.next}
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
