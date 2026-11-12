/**
 * Traction analytics:
 * modality · therapeutic area · stage · upfront/milestones · patent cliff.
 */
import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
} from "recharts";
import type { VcTractionDeal } from "../api/supernova";

export const TRACTION_STAGE_ORDER = ["discovery", "preclinical", "clinical", "approved"] as const;
export type TractionStageBucket = (typeof TRACTION_STAGE_ORDER)[number];

const STAGE_BUCKET_ORDER = TRACTION_STAGE_ORDER;
type StageBucket = TractionStageBucket;

export const TRACTION_STAGE_META: Record<
  TractionStageBucket,
  { code: string; en: string; it: string; color: string }
> = {
  discovery: { code: "D", en: "Discovery", it: "Discovery", color: "#94a3b8" },
  preclinical: { code: "P", en: "Preclinical", it: "Preclinico", color: "#38bdf8" },
  clinical: { code: "C", en: "Clinical", it: "Clinica", color: "#8b5cf6" },
  approved: { code: "A", en: "Approved", it: "Approvato", color: "#10b981" },
};

const STAGE_META = TRACTION_STAGE_META;

/** Patent-cliff accent (bars, borders). */
const CLIFF_COLOR = "#ec4899";
/** Patent-cliff labels / body text — dark pink, never bold. */
const CLIFF_TEXT = "#9f1239";
/** Non-cliff deal bars on the year chart (readable under the cost line). */
const YEAR_UNRELATED_COLOR = "#34d399";
const UPFRONT_HATCH_ID = "tractionUpfrontHatch";
const MILESTONE_HATCH_ID = "tractionMilestoneHatch";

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

/** Canonical big-pharma / large-biotech buyer names for Traction rollups. */
const BUYER_ALIASES: Array<{ match: RegExp; name: string }> = [
  { match: /\beli\s*lilly\b|\blilly\b/i, name: "Lilly" },
  { match: /\bnovo\s*nordisk\b/i, name: "Novo Nordisk" },
  { match: /\broche\b|\bgenentech\b/i, name: "Roche" },
  { match: /\bnovartis\b/i, name: "Novartis" },
  { match: /\bpfizer\b/i, name: "Pfizer" },
  { match: /\bmerck\b|\bmsd\b/i, name: "Merck" },
  { match: /\bastrazeneca\b|\bastra\s*zeneca\b/i, name: "AstraZeneca" },
  { match: /\bsanofi\b/i, name: "Sanofi" },
  { match: /\babbvie\b/i, name: "AbbVie" },
  { match: /\bgilead\b/i, name: "Gilead" },
  { match: /\bamgen\b/i, name: "Amgen" },
  { match: /\bbayer\b/i, name: "Bayer" },
  { match: /\btakeda\b/i, name: "Takeda" },
  { match: /\bbristol[\s-]*myers|\bbms\b/i, name: "BMS" },
  { match: /\bjohnson\s*&\s*johnson\b|\bjanssen\b|\bj\s*&\s*j\b/i, name: "J&J" },
  { match: /\bgsk\b|\bglaxosmithkline\b/i, name: "GSK" },
  { match: /\bboehringer\b/i, name: "Boehringer" },
  { match: /\bvertex\b/i, name: "Vertex" },
  { match: /\bregeneron\b/i, name: "Regeneron" },
  { match: /\bbiogen\b/i, name: "Biogen" },
  { match: /\balnylam\b/i, name: "Alnylam" },
  { match: /\bmoderna\b/i, name: "Moderna" },
  { match: /\bdaiichi\b/i, name: "Daiichi Sankyo" },
  { match: /\baston\b|\bastellas\b/i, name: "Astellas" },
  { match: /\bucs\b|\bucb\b/i, name: "UCB" },
];

function normalizeBuyer(raw: string | null | undefined): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  for (const a of BUYER_ALIASES) {
    if (a.match.test(s)) return a.name;
  }
  // Keep other named buyers (title-case short form) so mid/large biotechs still appear.
  return s.replace(/\s+/g, " ").slice(0, 40);
}

type BuyerDimCount = { key: string; label: string; deals: number };
type BuyerRollup = {
  buyer: string;
  deals: number;
  totalM: number;
  cliffDeals: number;
  modalities: BuyerDimCount[];
  areas: BuyerDimCount[];
};

function buildBuyerRollups(deals: VcTractionDeal[], lang: "en" | "it"): BuyerRollup[] {
  type Acc = {
    buyer: string;
    deals: number;
    totalM: number;
    cliffDeals: number;
    modalities: Map<string, number>;
    areas: Map<string, number>;
  };
  const map = new Map<string, Acc>();
  for (const deal of deals) {
    const buyer = normalizeBuyer(deal.buyer);
    if (!buyer) continue;
    let row = map.get(buyer);
    if (!row) {
      row = {
        buyer,
        deals: 0,
        totalM: 0,
        cliffDeals: 0,
        modalities: new Map(),
        areas: new Map(),
      };
      map.set(buyer, row);
    }
    row.deals += 1;
    row.totalM += dealCostM(deal).total;
    if (deal.patentCliff?.onCliff) row.cliffDeals += 1;
    const mods = deal.modality?.length ? deal.modality : ["other"];
    for (const m of mods) {
      const k = String(m || "other");
      row.modalities.set(k, (row.modalities.get(k) || 0) + 1);
    }
    const ta = String(deal.therapeuticArea || "").trim() || "Other";
    row.areas.set(ta, (row.areas.get(ta) || 0) + 1);
  }

  const toSorted = (m: Map<string, number>, labelFn: (k: string) => string): BuyerDimCount[] =>
    [...m.entries()]
      .map(([key, deals]) => ({ key, label: labelFn(key), deals }))
      .sort((a, b) => b.deals - a.deals || a.label.localeCompare(b.label));

  return [...map.values()]
    .map((row) => ({
      buyer: row.buyer,
      deals: row.deals,
      totalM: Math.round(row.totalM * 10) / 10,
      cliffDeals: row.cliffDeals,
      modalities: toSorted(row.modalities, (k) => MODALITY_LABEL[k]?.[lang] || k),
      areas: toSorted(row.areas, (k) => k),
    }))
    .sort((a, b) => b.deals - a.deals || b.totalM - a.totalM || a.buyer.localeCompare(b.buyer));
}

type BuyerChartRow = BuyerRollup & {
  otherDeals: number;
  valueLabel: string;
  cliffLabel: string;
};

function BuyerTooltip({
  active,
  payload,
  it,
}: {
  active?: boolean;
  payload?: Array<{ payload?: BuyerChartRow }>;
  it: boolean;
}) {
  if (!active || !payload?.[0]?.payload) return null;
  const row = payload[0].payload;
  return (
    <div className="max-w-[300px] rounded-md border border-black/10 bg-white px-2.5 py-2 text-[11px] shadow-md">
      <div className="font-medium text-ink">{row.buyer}</div>
      <div className="mt-1 text-ink">
        {row.deals} {it ? "deal" : "deals"} · {fmtMoneyM(row.totalM)}
        {row.cliffDeals > 0 ? (
          <span className="font-normal" style={{ color: CLIFF_TEXT }}>
            {" "}
            · cliff {row.cliffDeals}/{row.deals}
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 text-[10px] uppercase tracking-wide text-ink-muted">
        {it ? "Modality" : "Modality"}
      </div>
      <div className="font-normal leading-snug text-ink">
        {row.modalities.map((m) => `${m.label} ${m.deals}`).join(" · ") || "—"}
      </div>
      <div className="mt-1.5 text-[10px] uppercase tracking-wide text-ink-muted">
        {it ? "Aree terapeutiche" : "Therapeutic areas"}
      </div>
      <div className="font-normal leading-snug text-ink">
        {row.areas.map((a) => `${a.label} ${a.deals}`).join(" · ") || "—"}
      </div>
    </div>
  );
}

const DEAL_TYPE_SHORT: Record<string, { en: string; it: string }> = {
  m_and_a: { en: "M&A", it: "M&A" },
  partnership: { en: "Partnership", it: "Partnership" },
  licensing: { en: "Licensing", it: "Licensing" },
  option: { en: "Option", it: "Option" },
  jv: { en: "JV", it: "JV" },
  asset_purchase: { en: "Asset purchase", it: "Asset purchase" },
  other: { en: "Other", it: "Altro" },
};

function fmtDealDate(iso: string | null | undefined, it: boolean): string {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString(it ? "it-IT" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function BuyerDealList({
  buyer,
  deals,
  it,
  onClose,
}: {
  buyer: string;
  deals: VcTractionDeal[];
  it: boolean;
  onClose: () => void;
}) {
  const lang = it ? "it" : "en";
  const list = useMemo(
    () =>
      [...deals]
        .filter((d) => normalizeBuyer(d.buyer) === buyer)
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))),
    [deals, buyer],
  );

  return (
    <div className="mt-3 rounded-md border border-pink-200/70 bg-pink-50/30 px-2.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-[12px] font-semibold text-ink">
          {buyer} · {list.length} {it ? "deal" : "deals"}
        </h4>
        <button
          type="button"
          className="rounded border border-black/15 bg-white px-2 py-0.5 text-[11px] font-normal text-ink hover:bg-black/[0.03]"
          onClick={onClose}
        >
          {it ? "Chiudi" : "Close"}
        </button>
      </div>
      <ul className="mb-0 mt-2 max-h-[min(55vh,560px)] list-none space-y-2 overflow-y-auto p-0 pr-0.5">
        {list.map((deal) => {
          const cost = dealCostM(deal);
          const mods = (deal.modality?.length ? deal.modality : ["other"])
            .map((m) => MODALITY_LABEL[m]?.[lang] || m)
            .join(" · ");
          const area = String(deal.therapeuticArea || "").trim() || "—";
          const stageBucket = stageBucketOf(deal);
          const stageCode =
            deal.stageCode ||
            (stageBucket !== "unknown" ? STAGE_META[stageBucket as StageBucket].code : "?");
          const stageLabel =
            stageBucket !== "unknown"
              ? STAGE_META[stageBucket as StageBucket][lang]
              : String(deal.stage || "n/a");
          const typeKey = String(deal.dealType || "other");
          const typeLabel = DEAL_TYPE_SHORT[typeKey]?.[lang] || typeKey;
          const onCliff = Boolean(deal.patentCliff?.onCliff);
          const parties = [deal.buyer, deal.target, deal.partner].filter(Boolean);
          const sources = (deal.sources || []).filter((s) => String(s?.url || "").trim());
          return (
            <li
              key={deal.id}
              className={`rounded border bg-white px-2.5 py-2 text-[12px] leading-snug ${
                onCliff ? "border-pink-300/80" : "border-black/10"
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {fmtDealDate(deal.date, it)}
                </span>
                <span className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-950">
                  {typeLabel}
                </span>
                <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-950">
                  {stageCode} · {stageLabel}
                </span>
                {onCliff ? (
                  <span className="font-normal" style={{ color: CLIFF_TEXT }}>
                    cliff
                  </span>
                ) : null}
              </div>
              <div className="mt-1 font-semibold text-ink">{deal.title || "—"}</div>
              <div className="mt-0.5 text-[11px] text-ink-muted">
                {parties.join(" · ") || "—"}
                {" · "}
                {mods} · {area}
              </div>
              <div className="mt-0.5 text-[11px] text-ink-muted">
                {it ? "Upfront" : "Upfront"} {fmtMoneyM(cost.upfront)}
                {" / "}
                {it ? "Milestone" : "Milestones"} {fmtMoneyM(cost.milestones)}
                {" · Σ "}
                {fmtMoneyM(cost.total)}
                {deal.valueNote ? ` (${deal.valueNote})` : ""}
              </div>
              {deal.description ? (
                <p className="mb-0 mt-1.5 text-[12px] leading-relaxed text-ink/90">
                  {deal.description}
                </p>
              ) : null}
              <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {it ? "Tecnologie" : "Technologies"}
                  </div>
                  <p className="mb-0 text-[11px] text-ink">
                    {(deal.technologies || []).join(" · ") || "—"}
                  </p>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    Pipeline
                  </div>
                  <p className="mb-0 text-[11px] text-ink">
                    {(deal.pipeline || []).join(" · ") || "—"}
                  </p>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {it ? "Indicazioni" : "Indications"}
                  </div>
                  <p className="mb-0 text-[11px] text-ink">
                    {(deal.indications || []).join(" · ") || "—"}
                  </p>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {it ? "Patent cliff" : "Patent cliff"}
                  </div>
                  {onCliff ? (
                    <ul className="mb-0 list-none space-y-0.5 p-0 text-[11px] font-normal text-rose-800">
                      {(deal.patentCliff?.areas || []).slice(0, 4).map((a) => (
                        <li key={a.k}>
                          {a.k}
                          {a.ta ? <span className="text-ink-muted"> · {a.ta}</span> : null}
                        </li>
                      ))}
                      {deal.patentCliff?.reason ? (
                        <li className="text-ink-muted">{deal.patentCliff.reason}</li>
                      ) : null}
                    </ul>
                  ) : (
                    <p className="mb-0 text-[11px] text-ink-muted">
                      {it ? "Nessuna sovrapposizione" : "No cliff overlap"}
                    </p>
                  )}
                </div>
              </div>
              {sources.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {it ? "Fonte" : "Source"}
                  </span>
                  {sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-violet-700 underline-offset-2 hover:underline"
                      title={s.url}
                    >
                      {s.title || s.url} ↗
                    </a>
                  ))}
                </div>
              ) : (
                <p className="mb-0 mt-1.5 text-[11px] text-ink-muted">
                  {it ? "Nessun link fonte disponibile." : "No source link available."}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function BuyerRollupBoard({
  deals,
  it,
  yearTitle,
}: {
  deals: VcTractionDeal[];
  it: boolean;
  yearTitle: string;
}) {
  const lang = it ? "it" : "en";
  const [openBuyer, setOpenBuyer] = useState<string | null>(null);
  const rows = useMemo((): BuyerChartRow[] => {
    return buildBuyerRollups(deals, lang).map((row) => ({
      ...row,
      otherDeals: Math.max(0, row.deals - row.cliffDeals),
      valueLabel: fmtMoneyM(row.totalM),
      cliffLabel: row.cliffDeals > 0 ? `cliff ${row.cliffDeals}/${row.deals}` : "",
    }));
  }, [deals, lang]);

  const activeBuyer = openBuyer && rows.some((r) => r.buyer === openBuyer) ? openBuyer : null;
  const height = Math.max(280, rows.length * 34 + 56);

  const selectBuyer = (buyer: string) => {
    setOpenBuyer((prev) => (prev === buyer ? null : buyer));
  };

  if (!rows.length) {
    return (
      <div className="rounded-lg border border-black/10 bg-white px-3 py-3 text-[12px] text-ink-muted shadow-sm">
        {it ? "Nessun buyer nei deal filtrati." : "No buyers in the filtered deals."}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-black/10 bg-white px-3 py-3 shadow-sm">
      <div className="mb-2">
        <h3 className="m-0 text-[13px] font-semibold text-ink">
          {it ? `Chi ha comprato · ${yearTitle}` : `Who bought · ${yearTitle}`}
        </h3>
        <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">
          {it
            ? "Clic su una barra (o sul nome) per aprire i deal: anno, titolo, modality, area, valore. Verde = senza cliff, rosa = patent cliff."
            : "Click a bar (or name) to open deals: year, title, modality, area, value. Green = non-cliff, pink = patent cliff."}
        </p>
      </div>
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 4, right: 110, left: 4, bottom: 4 }}
            barCategoryGap={8}
          >
            <CartesianGrid horizontal={false} stroke="rgba(15,23,42,0.08)" />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fontSize: 10, fill: "#64748b", fontWeight: 400 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="buyer"
              width={96}
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={(props: {
                x?: number;
                y?: number;
                payload?: { value?: string };
              }) => {
                const buyer = String(props.payload?.value || "");
                const active = activeBuyer === buyer;
                return (
                  <text
                    x={props.x}
                    y={props.y}
                    dy={4}
                    textAnchor="end"
                    fontSize={11}
                    fill={active ? CLIFF_TEXT : "#334155"}
                    fontWeight={active ? 600 : 400}
                    style={{ cursor: "pointer" }}
                    onClick={() => selectBuyer(buyer)}
                  >
                    {buyer}
                  </text>
                );
              }}
            />
            <Tooltip content={<BuyerTooltip it={it} />} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
            <Legend wrapperStyle={{ fontSize: 11, fontWeight: 400 }} />
            <Bar
              dataKey="otherDeals"
              name={it ? "Senza cliff" : "Non-cliff"}
              stackId="b"
              fill={YEAR_UNRELATED_COLOR}
              maxBarSize={16}
              cursor="pointer"
              onClick={(data: { payload?: BuyerChartRow }) => {
                const buyer = data?.payload?.buyer;
                if (buyer) selectBuyer(buyer);
              }}
            >
              {rows.map((row) => (
                <Cell
                  key={`o-${row.buyer}`}
                  fillOpacity={activeBuyer && activeBuyer !== row.buyer ? 0.35 : 1}
                />
              ))}
            </Bar>
            <Bar
              dataKey="cliffDeals"
              name="Patent cliff"
              stackId="b"
              fill={CLIFF_COLOR}
              radius={[0, 3, 3, 0]}
              maxBarSize={16}
              cursor="pointer"
              onClick={(data: { payload?: BuyerChartRow }) => {
                const buyer = data?.payload?.buyer;
                if (buyer) selectBuyer(buyer);
              }}
            >
              {rows.map((row) => (
                <Cell
                  key={`c-${row.buyer}`}
                  fillOpacity={activeBuyer && activeBuyer !== row.buyer ? 0.35 : 1}
                />
              ))}
              <LabelList
                dataKey="valueLabel"
                position="right"
                offset={8}
                content={(props: {
                  x?: number | string;
                  y?: number | string;
                  width?: number | string;
                  value?: string | number;
                  index?: number;
                }) => {
                  const idx = props.index ?? 0;
                  const row = rows[idx];
                  if (!row) return null;
                  const x0 = Number(props.x) || 0;
                  const w = Number(props.width) || 0;
                  const y0 = Number(props.y) || 0;
                  return (
                    <text
                      x={x0 + w + 8}
                      y={y0}
                      dy={3.5}
                      textAnchor="start"
                      fill="#334155"
                      fontSize={11}
                      fontWeight="normal"
                      fontFamily="Segoe UI, Helvetica Neue, Arial, sans-serif"
                      style={{ cursor: "pointer" }}
                      onClick={() => selectBuyer(row.buyer)}
                    >
                      {row.valueLabel}
                      {row.cliffLabel ? (
                        <tspan dx={6} fill={CLIFF_TEXT} fontWeight="normal">
                          {row.cliffLabel}
                        </tspan>
                      ) : null}
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {activeBuyer ? (
        <BuyerDealList
          buyer={activeBuyer}
          deals={deals}
          it={it}
          onClose={() => setOpenBuyer(null)}
        />
      ) : null}
    </div>
  );
}

function moneyM(n: number | null | undefined): number {
  if (n == null || !Number.isFinite(n)) return 0;
  return n / 1e6;
}

function fmtMoneyM(n: number): string {
  if (!n) return "—";
  if (n >= 1000) return `$${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}B`;
  return `$${n >= 100 ? Math.round(n) : n.toFixed(n >= 10 ? 0 : 1)}M`;
}

export function tractionStageBucketOf(deal: VcTractionDeal): StageBucket | "unknown" {
  const raw = String(deal.stageBucket || "").toLowerCase();
  if ((STAGE_BUCKET_ORDER as readonly string[]).includes(raw)) return raw as StageBucket;
  const s = String(deal.stage || "").toLowerCase();
  if (s === "discovery") return "discovery";
  if (s === "preclinical") return "preclinical";
  if (["phase1", "phase2", "phase3", "filed", "mixed"].includes(s)) return "clinical";
  if (["approved", "commercial"].includes(s)) return "approved";
  return "unknown";
}

function stageBucketOf(deal: VcTractionDeal): StageBucket | "unknown" {
  return tractionStageBucketOf(deal);
}

function stageCodeOf(deal: VcTractionDeal): string {
  if (deal.stageCode) return String(deal.stageCode);
  const b = stageBucketOf(deal);
  return b === "unknown" ? "?" : STAGE_META[b].code;
}

function dealCostM(deal: VcTractionDeal): { upfront: number; milestones: number; total: number } {
  const upfront = moneyM(deal.upfrontUsd);
  const milestones = moneyM(deal.milestonesUsd);
  let total = moneyM(deal.valueUsd);
  if (!total && (upfront || milestones)) total = upfront + milestones;
  return { upfront, milestones, total };
}

function dealYear(deal: VcTractionDeal): number | null {
  const y = (deal.date || "").slice(0, 4);
  if (!/^\d{4}$/.test(y)) return null;
  return Number(y);
}

type DimRow = {
  key: string;
  label: string;
  deals: number;
  cliffDeals: number;
  onCliff: boolean;
  upfrontM: number;
  milestonesM: number;
  totalM: number;
  discovery: number;
  preclinical: number;
  clinical: number;
  approved: number;
  stageCodes: string;
  stageLabel: string;
  /** Display flag: cliffDeals / deals */
  cliffFlag: string;
};

type YearRow = {
  year: string;
  deals: number;
  /** Deals not on patent cliff (unrelated TA / indication). */
  unrelatedDeals: number;
  cliffDeals: number;
  upfrontM: number;
  milestonesM: number;
  totalM: number;
  cumUpfrontM: number;
  cumMilestonesM: number;
  cumTotalM: number;
};

function YearTooltip({
  active,
  payload,
  label,
  it,
}: {
  active?: boolean;
  payload?: Array<{ payload?: YearRow }>;
  label?: string | number;
  it: boolean;
}) {
  if (!active || !payload?.[0]?.payload) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-md border border-black/10 bg-white px-2.5 py-2 text-[11px] shadow-md">
      <div className="font-semibold text-ink">{label}</div>
      <div className="mt-1 text-ink">
        {it ? "Deal" : "Deals"}: {row.deals}
        <span className="text-ink-muted">
          {" "}
          · {it ? "altre aree" : "unrelated"} {row.unrelatedDeals}
        </span>
        {row.cliffDeals ? (
          <span className="font-normal" style={{ color: CLIFF_TEXT }}>
            {" "}
            · cliff {row.cliffDeals}
          </span>
        ) : null}
      </div>
      <div className="mt-1 border-t border-black/5 pt-1 text-ink">
        {it ? "Valore nell'anno" : "Value this year"}:{" "}
        <span className="font-medium">{fmtMoneyM(row.totalM)}</span>
      </div>
      <div className="text-ink">
        {it ? "Σ Valore deal" : "Σ Deal value"}:{" "}
        <span className="font-medium">{fmtMoneyM(row.cumTotalM)}</span>
      </div>
    </div>
  );
}

function aggregateBy(
  deals: VcTractionDeal[],
  keyFn: (d: VcTractionDeal) => string[],
  labelFn: (key: string) => string,
  limit = 0,
): DimRow[] {
  const map = new Map<string, DimRow & { stageSet: Set<string> }>();
  for (const deal of deals) {
    const keys = keyFn(deal).filter(Boolean);
    if (!keys.length) continue;
    const cost = dealCostM(deal);
    const onCliff = Boolean(deal.patentCliff?.onCliff);
    const bucket = stageBucketOf(deal);
    const code = stageCodeOf(deal);
    for (const key of keys) {
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          label: labelFn(key),
          deals: 0,
          cliffDeals: 0,
          onCliff: false,
          upfrontM: 0,
          milestonesM: 0,
          totalM: 0,
          discovery: 0,
          preclinical: 0,
          clinical: 0,
          approved: 0,
          stageCodes: "",
          stageLabel: "",
          cliffFlag: "0/0",
          stageSet: new Set(),
        };
        map.set(key, row);
      }
      row.deals += 1;
      if (onCliff) {
        row.cliffDeals += 1;
        row.onCliff = true;
      }
      row.upfrontM += cost.upfront;
      row.milestonesM += cost.milestones;
      row.totalM += cost.total;
      if (bucket !== "unknown") row[bucket] += 1;
      if (code) row.stageSet.add(code);
    }
  }
  const rows = [...map.values()]
    .map((row) => {
      const codes = [...row.stageSet].sort().join("");
      return {
        key: row.key,
        label: row.label,
        deals: row.deals,
        cliffDeals: row.cliffDeals,
        onCliff: row.onCliff,
        upfrontM: Math.round(row.upfrontM * 10) / 10,
        milestonesM: Math.round(row.milestonesM * 10) / 10,
        totalM: Math.round(row.totalM * 10) / 10,
        discovery: row.discovery,
        preclinical: row.preclinical,
        clinical: row.clinical,
        approved: row.approved,
        stageCodes: codes,
        stageLabel: codes || "—",
        cliffFlag: row.cliffDeals > 0 ? `${row.cliffDeals}/${row.deals}` : "",
      };
    })
    .sort((a, b) => b.deals - a.deals || b.totalM - a.totalM || a.label.localeCompare(b.label));
  return limit > 0 ? rows.slice(0, limit) : rows;
}

function DimTooltip({
  active,
  payload,
  it,
}: {
  active?: boolean;
  payload?: Array<{ payload?: DimRow }>;
  it: boolean;
}) {
  if (!active || !payload?.[0]?.payload) return null;
  const row = payload[0].payload;
  return (
    <div className="max-w-[280px] rounded-md border border-black/10 bg-white px-2.5 py-2 text-[11px] shadow-md">
      <div className="font-semibold text-ink">{row.label}</div>
      <div className="mt-1 text-ink">
        {it ? "Deal" : "Deals"}: {row.deals}
        {" · "}
        {it ? "Stadio" : "Stage"}: {row.stageLabel}
      </div>
      <div
        className={row.cliffDeals > 0 ? "mt-0.5 font-normal" : "mt-0.5 text-ink-muted"}
        style={row.cliffDeals > 0 ? { color: CLIFF_TEXT } : undefined}
      >
        Patent cliff: {row.cliffDeals}/{row.deals}
      </div>
      <div className="mt-1 border-t border-black/5 pt-1 text-[10px] text-ink-muted">
        D {row.discovery} · P {row.preclinical} · C {row.clinical} · A {row.approved}
      </div>
      <div className="mt-1 text-ink">
        Upfront: <span className="font-medium">{fmtMoneyM(row.upfrontM)}</span>
      </div>
      <div className="text-ink">
        Milestones: <span className="font-medium">{fmtMoneyM(row.milestonesM)}</span>
      </div>
      <div className="font-semibold text-ink">
        {it ? "Totale pagato" : "Total paid"}: {fmtMoneyM(row.totalM)}
      </div>
    </div>
  );
}

function StageLegend({ it }: { it: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
      {STAGE_BUCKET_ORDER.map((b) => (
        <span key={b} className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: STAGE_META[b].color }} />
          <span className="font-semibold text-ink">{STAGE_META[b].code}</span>
          {STAGE_META[b][it ? "it" : "en"]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: CLIFF_COLOR }} />
        <span className="font-normal" style={{ color: CLIFF_TEXT }}>
          Patent cliff
        </span>
      </span>
    </div>
  );
}

function StageDimChart({
  title,
  subtitle,
  rows,
  it,
  selectable = false,
  selectedKey = null,
  onSelectRow,
}: {
  title: string;
  subtitle: string;
  rows: DimRow[];
  it: boolean;
  selectable?: boolean;
  selectedKey?: string | null;
  onSelectRow?: (key: string) => void;
}) {
  const height = Math.max(260, rows.length * 36 + 56);
  const labelToKey = useMemo(() => {
    const m = new Map<string, string>();
    for (const row of rows) m.set(row.label, row.key);
    return m;
  }, [rows]);

  const handleSelect = (key: string) => {
    if (!selectable || !onSelectRow) return;
    onSelectRow(key);
  };

  return (
    <div
      className={`rounded-lg border bg-white px-3 py-3 shadow-sm ${
        selectedKey ? "border-amber-300/80" : "border-black/10"
      }`}
    >
      <div className="mb-2">
        <h3 className="m-0 text-[13px] font-semibold text-ink">{title}</h3>
        <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">{subtitle}</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-[12px] text-ink-muted">{it ? "Nessun dato" : "No data"}</p>
      ) : (
        <div className="w-full" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              layout="vertical"
              margin={{ top: 4, right: 72, left: 4, bottom: 4 }}
              barCategoryGap={6}
            >
              <CartesianGrid horizontal={false} stroke="rgba(15,23,42,0.08)" />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fontSize: 10, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={128}
                axisLine={false}
                tickLine={false}
                interval={0}
                tick={(props: {
                  x?: number;
                  y?: number;
                  payload?: { value?: string };
                }) => {
                  const label = String(props.payload?.value || "");
                  const key = labelToKey.get(label) || label;
                  const active = selectedKey === key;
                  return (
                    <text
                      x={props.x}
                      y={props.y}
                      dy={4}
                      textAnchor="end"
                      fontSize={10}
                      fill={active ? "#92400e" : "#334155"}
                      fontWeight={active ? 600 : 400}
                      style={{ cursor: selectable ? "pointer" : "default" }}
                      onClick={() => handleSelect(key)}
                    >
                      {label}
                    </text>
                  );
                }}
              />
              <Tooltip content={<DimTooltip it={it} />} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {STAGE_BUCKET_ORDER.map((b, idx) => (
                <Bar
                  key={b}
                  dataKey={b}
                  name={`${STAGE_META[b].code} ${STAGE_META[b][it ? "it" : "en"]}`}
                  stackId="stage"
                  fill={STAGE_META[b].color}
                  maxBarSize={16}
                  radius={idx === STAGE_BUCKET_ORDER.length - 1 ? [0, 3, 3, 0] : [0, 0, 0, 0]}
                  cursor={selectable ? "pointer" : undefined}
                  onClick={(data: { payload?: DimRow }) => {
                    const key = data?.payload?.key;
                    if (key) handleSelect(key);
                  }}
                >
                  {rows.map((row) => {
                    const dimmed = Boolean(selectedKey && selectedKey !== row.key);
                    return (
                      <Cell
                        key={`${row.key}-${b}`}
                        stroke={
                          selectedKey === row.key
                            ? "#92400e"
                            : row.cliffDeals > 0
                              ? CLIFF_COLOR
                              : "transparent"
                        }
                        strokeWidth={selectedKey === row.key ? 2 : row.cliffDeals > 0 ? 1.5 : 0}
                        fillOpacity={dimmed ? 0.35 : 1}
                      />
                    );
                  })}
                  {idx === STAGE_BUCKET_ORDER.length - 1 ? (
                    <LabelList
                      dataKey="cliffFlag"
                      position="right"
                      offset={10}
                      content={(props: {
                        x?: number | string;
                        y?: number | string;
                        width?: number | string;
                        value?: string | number;
                      }) => {
                        const raw = String(props.value ?? "").trim();
                        if (!raw) return null;
                        const x0 = Number(props.x) || 0;
                        const w = Number(props.width) || 0;
                        const y0 = Number(props.y) || 0;
                        return (
                          <text
                            x={x0 + w + 10}
                            y={y0}
                            dy={3.5}
                            textAnchor="start"
                            fill={CLIFF_TEXT}
                            fontSize={12}
                            fontWeight="normal"
                            fontStyle="normal"
                            fontFamily="Segoe UI, Helvetica Neue, Arial, sans-serif"
                            stroke="none"
                            paintOrder="normal"
                          >
                            {`cliff ${raw}`}
                          </text>
                        );
                      }}
                    />
                  ) : null}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1.5 text-[10px] text-ink-muted">
        {rows.map((row) => {
          const active = selectedKey === row.key;
          const body = (
            <>
              <span className={active ? "font-normal text-rose-800" : "font-medium text-ink"}>
                {row.label}
              </span>
              <span>{row.stageLabel}</span>
              {row.cliffDeals > 0 ? (
                <span
                  className="rounded border border-pink-200 bg-pink-50 px-1 py-0.5 font-normal"
                  style={{ color: CLIFF_TEXT }}
                >
                  cliff {row.cliffFlag}
                </span>
              ) : null}
              <span>· {fmtMoneyM(row.totalM)}</span>
            </>
          );
          if (!selectable) {
            return (
              <span key={row.key} className="inline-flex items-center gap-1">
                {body}
              </span>
            );
          }
          return (
            <button
              key={row.key}
              type="button"
              onClick={() => handleSelect(row.key)}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-left transition-colors ${
                active
                  ? "border-amber-400 bg-amber-50"
                  : "border-transparent hover:border-black/15 hover:bg-black/[0.03]"
              }`}
            >
              {body}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AreaDrillChart({
  deals,
  it,
  yearTitle,
  focusArea,
}: {
  deals: VcTractionDeal[];
  it: boolean;
  yearTitle: string;
  /** When set (interest-map area chip), keep only that therapeutic area on the chart. */
  focusArea?: string | null;
}) {
  const [openTa, setOpenTa] = useState<string | null>(null);

  const taRows = useMemo(() => {
    const focus = String(focusArea || "")
      .trim()
      .toLowerCase();
    return aggregateBy(
      deals,
      (d) => {
        const ta = String(d.therapeuticArea || "").trim() || "Other";
        if (!focus) return [ta];
        return ta.toLowerCase() === focus || ta.toLowerCase().includes(focus) ? [ta] : [];
      },
      (k) => k,
      0,
    );
  }, [deals, focusArea]);

  const activeTa = openTa && taRows.some((r) => r.key === openTa) ? openTa : null;

  const indicationRows = useMemo(() => {
    if (!activeTa) return [];
    const subset = deals.filter(
      (d) => (String(d.therapeuticArea || "").trim() || "Other") === activeTa,
    );
    return aggregateBy(
      subset,
      (d) => {
        const inds = (d.indications || []).map((x) => String(x || "").trim()).filter(Boolean);
        const filtered = inds.filter((ind) => ind.toLowerCase() !== activeTa.toLowerCase());
        return filtered.length ? filtered : ["(unspecified)"];
      },
      (k) => k,
      0,
    );
  }, [deals, activeTa]);

  return (
    <div className="flex flex-col gap-3">
      <StageDimChart
        title={it ? `Aree terapeutiche · ${yearTitle}` : `Therapeutic areas · ${yearTitle}`}
        subtitle={
          it
            ? "Clicca un'area (barra, etichetta o chip) per aprire le indicazioni specifiche."
            : "Click an area (bar, label, or chip) to open its specific indications."
        }
        rows={taRows}
        it={it}
        selectable
        selectedKey={activeTa}
        onSelectRow={(key) => setOpenTa((prev) => (prev === key ? null : key))}
      />
      {activeTa ? (
        <StageDimChart
          title={it ? `Indicazioni · ${activeTa}` : `Indications · ${activeTa}`}
          subtitle={
            it
              ? "Deal nell'area selezionata, stackati per stadio D/P/C/A. Flag cliff solo se ≥1 match."
              : "Deals in the selected area, stacked by stage D/P/C/A. Cliff flag only when ≥1 match."
          }
          rows={indicationRows}
          it={it}
        />
      ) : null}
    </div>
  );
}

export function VcTractionCharts({
  deals,
  it = false,
  year,
  spaceLabel,
  focusModality,
  focusArea,
  stageFilter = [],
  onToggleStage,
  onClearStages,
  cliffOnly = false,
  onToggleCliff,
}: {
  deals: VcTractionDeal[];
  it?: boolean;
  /** Calendar year, or "all" to keep every deal passed in. Defaults to current year. */
  year?: number | "all";
  /** Active modality / indication search label shown in the header. */
  spaceLabel?: string | null;
  /**
   * When set (interest-map modality chip / Modality dropdown), the modality
   * chart shows only that vertical — not co-tagged modalities on the same deals.
   */
  focusModality?: string | null;
  /** When set, therapeutic-area chart keeps only this area key/label. */
  focusArea?: string | null;
  /** Empty = all stages. */
  stageFilter?: TractionStageBucket[];
  onToggleStage?: (stage: TractionStageBucket) => void;
  onClearStages?: () => void;
  cliffOnly?: boolean;
  onToggleCliff?: () => void;
}) {
  const lang = it ? "it" : "en";
  const focusYear = year === "all" ? "all" : (year ?? new Date().getFullYear());
  const yearTitle =
    focusYear === "all" ? (it ? "tutti gli anni" : "all years") : String(focusYear);

  const yearDeals = useMemo(() => {
    if (focusYear === "all") return deals;
    return deals.filter((d) => dealYear(d) === focusYear);
  }, [deals, focusYear]);

  /** Counts for stage chips before stage/cliff chart filter (so buttons stay usable). */
  const stageMix = useMemo(() => {
    const counts: Record<string, number> = { D: 0, P: 0, C: 0, A: 0, "?": 0, cliff: 0 };
    for (const d of yearDeals) {
      const code = stageCodeOf(d);
      counts[code] = (counts[code] || 0) + 1;
      if (d.patentCliff?.onCliff) counts.cliff += 1;
    }
    return counts;
  }, [yearDeals]);

  const chartDeals = useMemo(() => {
    const stages = new Set(stageFilter);
    return yearDeals.filter((d) => {
      if (cliffOnly && !d.patentCliff?.onCliff) return false;
      if (stages.size === 0) return true;
      const bucket = stageBucketOf(d);
      return bucket !== "unknown" && stages.has(bucket);
    });
  }, [yearDeals, stageFilter, cliffOnly]);

  const totals = useMemo(() => {
    let upfrontM = 0;
    let milestonesM = 0;
    let totalM = 0;
    let cliff = 0;
    for (const d of chartDeals) {
      const c = dealCostM(d);
      upfrontM += c.upfront;
      milestonesM += c.milestones;
      totalM += c.total;
      if (d.patentCliff?.onCliff) cliff += 1;
    }
    return {
      deals: chartDeals.length,
      cliff,
      upfrontM: Math.round(upfrontM * 10) / 10,
      milestonesM: Math.round(milestonesM * 10) / 10,
      totalM: Math.round(totalM * 10) / 10,
    };
  }, [chartDeals]);

  const modalityRows = useMemo(() => {
    const focus = String(focusModality || "")
      .trim()
      .toLowerCase();
    return aggregateBy(
      chartDeals,
      (d) => {
        const mods = (d.modality?.length ? d.modality : ["other"]).map((m) =>
          String(m || "").trim(),
        );
        if (!focus) return mods.length ? mods : ["other"];
        // Space = one modality: do not expand co-tags (radioligand on a peptide deal, etc.).
        return mods.some((m) => m.toLowerCase() === focus) ? [focus] : [];
      },
      (k) => MODALITY_LABEL[k]?.[lang] || k,
      0,
    );
  }, [chartDeals, lang, focusModality]);

  const yearRows = useMemo(() => {
    const startYear = 2018;
    const endYear = new Date().getFullYear();
    const map = new Map<
      string,
      {
        year: string;
        deals: number;
        cliffDeals: number;
        upfrontM: number;
        milestonesM: number;
        totalM: number;
      }
    >();
    for (let y = startYear; y <= endYear; y += 1) {
      map.set(String(y), {
        year: String(y),
        deals: 0,
        cliffDeals: 0,
        upfrontM: 0,
        milestonesM: 0,
        totalM: 0,
      });
    }
    for (const deal of chartDeals) {
      const y = dealYear(deal);
      if (y == null || y < startYear || y > endYear) continue;
      const key = String(y);
      let row = map.get(key);
      if (!row) {
        row = { year: key, deals: 0, cliffDeals: 0, upfrontM: 0, milestonesM: 0, totalM: 0 };
        map.set(key, row);
      }
      const cost = dealCostM(deal);
      row.deals += 1;
      if (deal.patentCliff?.onCliff) row.cliffDeals += 1;
      row.upfrontM += cost.upfront;
      row.milestonesM += cost.milestones;
      row.totalM += cost.total;
    }
    let cumTotal = 0;
    let cumUpfront = 0;
    let cumMilestones = 0;
    return [...map.values()]
      .sort((a, b) => a.year.localeCompare(b.year))
      .map((r) => {
        const upfrontM = Math.round(r.upfrontM * 10) / 10;
        const milestonesM = Math.round(r.milestonesM * 10) / 10;
        const totalM = Math.round(r.totalM * 10) / 10;
        cumTotal += totalM;
        cumUpfront += upfrontM;
        cumMilestones += milestonesM;
        const row: YearRow = {
          year: r.year,
          deals: r.deals,
          unrelatedDeals: Math.max(0, r.deals - r.cliffDeals),
          cliffDeals: r.cliffDeals,
          upfrontM,
          milestonesM,
          totalM,
          cumUpfrontM: Math.round(cumUpfront * 10) / 10,
          cumMilestonesM: Math.round(cumMilestones * 10) / 10,
          cumTotalM: Math.round(cumTotal * 10) / 10,
        };
        return row;
      });
  }, [chartDeals]);

  const activeStages = new Set(stageFilter);

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="m-0 text-[15px] font-semibold text-ink">
          {spaceLabel
            ? it
              ? `Traction · ${spaceLabel} · ${yearTitle}`
              : `Traction · ${spaceLabel} · ${yearTitle}`
            : it
              ? `Acquisizioni · ${yearTitle}`
              : `Acquisitions · ${yearTitle}`}
        </h2>
        <p className="mb-0 mt-0.5 max-w-[92ch] text-[12px] text-ink-muted">
          {it
            ? "Barre = deal patent cliff (rosa) vs altre aree (verde). Righine = upfront/milestones; linea = valore complessivo. Filtra con D/P/C/A."
            : "Bars = patent-cliff deals (pink) vs unrelated areas (green). Hatching = upfront/milestones; line = total value. Filter with D/P/C/A."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px]">
        {STAGE_BUCKET_ORDER.map((b) => {
          const selected = activeStages.has(b);
          const count = stageMix[STAGE_META[b].code] || 0;
          return (
            <button
              key={b}
              type="button"
              onClick={() => onToggleStage?.(b)}
              className={`rounded-md border px-2.5 py-1.5 font-medium transition-colors ${
                selected
                  ? "border-black/40 bg-black/[0.08] font-semibold text-ink ring-1 ring-black/20"
                  : activeStages.size === 0
                    ? "border-black/10 bg-white text-ink hover:bg-black/[0.03]"
                    : "border-black/10 bg-white text-ink-muted opacity-55 hover:opacity-100"
              }`}
              style={
                selected
                  ? { borderColor: STAGE_META[b].color, boxShadow: `inset 3px 0 0 ${STAGE_META[b].color}` }
                  : undefined
              }
              title={
                it
                  ? selected
                    ? `Rimuovi filtro ${STAGE_META[b].code}`
                    : `Mostra solo ${STAGE_META[b].it}`
                  : selected
                    ? `Clear ${STAGE_META[b].code} filter`
                    : `Show only ${STAGE_META[b].en}`
              }
            >
              <span className="font-semibold" style={{ color: STAGE_META[b].color }}>
                {STAGE_META[b].code}
              </span>{" "}
              {STAGE_META[b][lang]} · {count}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onToggleCliff?.()}
          className={`rounded-md border px-2.5 py-1.5 font-normal transition-colors ${
            cliffOnly
              ? "border-pink-400 bg-pink-100 ring-1 ring-pink-300/70"
              : "border-pink-200 bg-pink-50 hover:bg-pink-100"
          }`}
          style={{ color: CLIFF_TEXT }}
          title={it ? "Filtra solo patent cliff" : "Filter patent-cliff deals only"}
        >
          Patent cliff · {stageMix.cliff || 0}
        </button>
        {activeStages.size > 0 || cliffOnly ? (
          <button
            type="button"
            className="rounded-md border border-black/15 bg-black/[0.03] px-2.5 py-1.5 font-medium text-ink hover:bg-black/[0.06]"
            onClick={() => onClearStages?.()}
          >
            {it ? "Reset stadi" : "Reset stages"}
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 text-[11px]">
        <span className="rounded-md border border-black/10 bg-white px-2 py-1 font-medium text-ink">
          {it ? "Deal filtrati" : "Filtered deals"} · {totals.deals}
        </span>
        <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 font-medium text-sky-950">
          Upfront · {fmtMoneyM(totals.upfrontM)}
        </span>
        <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-1 font-medium text-violet-950">
          Milestones · {fmtMoneyM(totals.milestonesM)}
        </span>
        <span className="rounded-md border border-black/15 bg-black/[0.03] px-2 py-1 font-semibold text-ink">
          {it ? "Totale pagato" : "Total paid"} · {fmtMoneyM(totals.totalM)}
        </span>
      </div>

      {chartDeals.length === 0 ? (
        <p className="rounded-md border border-black/10 bg-white px-3 py-4 text-[13px] text-ink-muted">
          {it
            ? `Nessun deal in ${yearTitle} con i filtri stadio attuali.`
            : `No deals in ${yearTitle} with the current stage filters.`}
        </p>
      ) : (
        <>
          <div className="rounded-lg border border-black/10 bg-white px-3 py-3 shadow-sm">
            <div className="mb-2">
              <h3 className="m-0 text-[13px] font-semibold text-ink">
                {it
                  ? "Deal per anno · valore complessivo cumulativo"
                  : "Deals per year · cumulative total value"}
              </h3>
              <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">
                {it
                  ? "Barre = deal (verde altre aree, rosa patent cliff). Righine azzurre/grigie = Σ upfront + Σ milestones. Linea = Σ valore complessivo ($M)."
                  : "Bars = deals (green unrelated, pink patent cliff). Blue/gray hatching = Σ upfront + Σ milestones. Line = Σ total value ($M)."}
              </p>
            </div>
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={yearRows} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                  <defs>
                    <pattern
                      id={UPFRONT_HATCH_ID}
                      patternUnits="userSpaceOnUse"
                      width={7}
                      height={7}
                      patternTransform="rotate(35)"
                    >
                      <line
                        x1={0}
                        y1={0}
                        x2={0}
                        y2={7}
                        stroke="rgba(56, 189, 248, 0.55)"
                        strokeWidth={1.6}
                      />
                    </pattern>
                    <pattern
                      id={MILESTONE_HATCH_ID}
                      patternUnits="userSpaceOnUse"
                      width={7}
                      height={7}
                      patternTransform="rotate(-35)"
                    >
                      <line
                        x1={0}
                        y1={0}
                        x2={0}
                        y2={7}
                        stroke="rgba(100, 116, 139, 0.42)"
                        strokeWidth={1.5}
                      />
                    </pattern>
                  </defs>
                  <CartesianGrid stroke="rgba(15,23,42,0.08)" vertical={false} />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={-30}
                    textAnchor="end"
                    height={42}
                  />
                  <YAxis
                    yAxisId="deals"
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    width={28}
                  />
                  <YAxis
                    yAxisId="cost"
                    orientation="right"
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}B` : `${v}`)}
                  />
                  <Tooltip content={<YearTooltip it={it} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    yAxisId="deals"
                    dataKey="unrelatedDeals"
                    name={it ? "Altre aree / indicazioni" : "Unrelated areas"}
                    stackId="d"
                    fill={YEAR_UNRELATED_COLOR}
                    maxBarSize={28}
                  />
                  <Bar
                    yAxisId="deals"
                    dataKey="cliffDeals"
                    name="Patent cliff"
                    stackId="d"
                    fill={CLIFF_COLOR}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={28}
                  />
                  <Area
                    yAxisId="cost"
                    type="monotone"
                    dataKey="cumUpfrontM"
                    name={it ? "Σ Upfront $M" : "Σ Upfront $M"}
                    stackId="cum"
                    stroke="rgba(14, 165, 233, 0.7)"
                    strokeWidth={1}
                    fill={`url(#${UPFRONT_HATCH_ID})`}
                    fillOpacity={1}
                  />
                  <Area
                    yAxisId="cost"
                    type="monotone"
                    dataKey="cumMilestonesM"
                    name={it ? "Σ Milestones $M" : "Σ Milestones $M"}
                    stackId="cum"
                    stroke="rgba(100, 116, 139, 0.55)"
                    strokeWidth={1}
                    fill={`url(#${MILESTONE_HATCH_ID})`}
                    fillOpacity={1}
                  />
                  <Line
                    yAxisId="cost"
                    type="monotone"
                    dataKey="cumTotalM"
                    name={it ? "Σ Valore deal $M" : "Σ Deal value $M"}
                    stroke="#0f172a"
                    strokeWidth={2.5}
                    dot={{ r: 2.5, fill: "#0f172a" }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <StageLegend it={it} />
            <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
              <StageDimChart
                title={
                  focusModality
                    ? it
                      ? `Modality · ${MODALITY_LABEL[focusModality]?.[lang] || focusModality} · ${yearTitle}`
                      : `Modality · ${MODALITY_LABEL[focusModality]?.[lang] || focusModality} · ${yearTitle}`
                    : it
                      ? `Modality d'interesse · ${yearTitle}`
                      : `Modality interest · ${yearTitle}`
                }
                subtitle={
                  focusModality
                    ? it
                      ? `Solo lo spazio «${MODALITY_LABEL[focusModality]?.[lang] || focusModality}»: barre per stadio D/P/C/A. Bordo ambra = ≥1 patent cliff.`
                      : `Only the «${MODALITY_LABEL[focusModality]?.[lang] || focusModality}» space: bars by stage D/P/C/A. Amber edge = ≥1 patent cliff.`
                    : it
                      ? "Tutte le modality: barre stackate per stadio D/P/C/A. Bordo ambra = ≥1 patent cliff. Flag = cliff/totale deal."
                      : "All modalities: bars stacked by stage D/P/C/A. Amber edge = ≥1 patent cliff. Flag = cliff/total deals."
                }
                rows={modalityRows}
                it={it}
              />
              <AreaDrillChart
                deals={chartDeals}
                it={it}
                yearTitle={yearTitle}
                focusArea={focusArea}
              />
            </div>
          </div>

          <BuyerRollupBoard deals={chartDeals} it={it} yearTitle={yearTitle} />
        </>
      )}
    </section>
  );
}
