/**
 * UK vs IT comparison: patents · papers · clinical studies · start-ups.
 * Each bar is the country total; the darker segment is the share in the
 * six patent-cliff areas (Top 5 LOE + Alzheimer).
 */
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchPlatformsDesk } from "../api/supernova";
import {
  applyPlatformsDeskOverlay,
  ukItDeskCorpusStats,
  type UkItDeskCorpusStats,
} from "../sheet/modalityPlatformPatentScreen";

const EMPTY: UkItDeskCorpusStats = {
  patents: 0,
  patentsInSix: 0,
  papers: 0,
  papersInSix: 0,
  clinicalStudies: 0,
  clinicalStudiesInSix: 0,
  companies: 0,
  companiesInSix: 0,
  clinicalCompanies: 0,
};

const UK_SIX = "#0284c7";
const UK_REST = "#bae6fd";
const IT_SIX = "#059669";
const IT_REST = "#a7f3d0";

type ChartRow = {
  key: string;
  name: string;
  ukSix: number;
  ukRest: number;
  ukTotal: number;
  itSix: number;
  itRest: number;
  itTotal: number;
};

function split(total: number, inSix: number | undefined): { six: number; rest: number } {
  const six = Math.max(0, Math.min(total, Number(inSix) || 0));
  return { six, rest: Math.max(0, total - six) };
}

function buildRows(uk: UkItDeskCorpusStats, itStats: UkItDeskCorpusStats, it: boolean): ChartRow[] {
  const clinicalUk = uk.clinicalStudies ?? uk.clinicalCompanies;
  const clinicalIt = itStats.clinicalStudies ?? itStats.clinicalCompanies;
  const specs: Array<{
    key: string;
    name: string;
    totalUk: number;
    sixUk: number | undefined;
    totalIt: number;
    sixIt: number | undefined;
  }> = [
    {
      key: "patents",
      name: it ? "Brevetti" : "Patents",
      totalUk: uk.patents,
      sixUk: uk.patentsInSix,
      totalIt: itStats.patents,
      sixIt: itStats.patentsInSix,
    },
    {
      key: "papers",
      name: it ? "Paper" : "Papers",
      totalUk: uk.papers,
      sixUk: uk.papersInSix,
      totalIt: itStats.papers,
      sixIt: itStats.papersInSix,
    },
    {
      key: "clinical",
      name: it ? "Studi clinici" : "Clinical studies",
      totalUk: clinicalUk,
      sixUk: uk.clinicalStudiesInSix,
      totalIt: clinicalIt,
      sixIt: itStats.clinicalStudiesInSix,
    },
    {
      key: "startups",
      name: it ? "Start-up" : "Start-ups",
      totalUk: uk.companies,
      sixUk: uk.companiesInSix,
      totalIt: itStats.companies,
      sixIt: itStats.companiesInSix,
    },
  ];
  return specs.map((row) => {
    const ukSplit = split(row.totalUk, row.sixUk);
    const itSplit = split(row.totalIt, row.sixIt);
    return {
      key: row.key,
      name: row.name,
      ukSix: ukSplit.six,
      ukRest: ukSplit.rest,
      ukTotal: row.totalUk,
      itSix: itSplit.six,
      itRest: itSplit.rest,
      itTotal: row.totalIt,
    };
  });
}

/** One grouped stacked bar chart: UK vs IT, total vs six areas. */
export function UkItCorpusCompareChart({ it = false }: { it?: boolean }) {
  const seeded = ukItDeskCorpusStats();
  const [uk, setUk] = useState<UkItDeskCorpusStats>(seeded.uk);
  const [itStats, setItStats] = useState<UkItDeskCorpusStats>(seeded.it);
  const [loading, setLoading] = useState(
    !seeded.uk.patents && !seeded.uk.companies && !seeded.it.companies,
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const desk = await fetchPlatformsDesk({
          include: "biweeklyNotice",
          timeoutMs: 45_000,
        });
        if (cancelled) return;
        if (desk.ukItCorpus) {
          applyPlatformsDeskOverlay({ ukItCorpus: desk.ukItCorpus });
          setUk(desk.ukItCorpus.uk);
          setItStats(desk.ukItCorpus.it);
        } else {
          const live = ukItDeskCorpusStats();
          setUk(live.uk);
          setItStats(live.it);
        }
      } catch {
        if (!cancelled) {
          setUk(EMPTY);
          setItStats(EMPTY);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const data = buildRows(uk, itStats, it);

  return (
    <section
      className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5"
      aria-label={it ? "Statistiche UK e IT" : "UK and IT statistics"}
    >
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-ink">
            {it ? "Confronto desk UK · IT" : "UK · IT desk comparison"}
          </h2>
          <p className="mb-0 mt-0.5 text-[12px] text-ink-muted">
            {it
              ? "Brevetti, paper, studi clinici (lead sponsor = istituto della lista UK/IT), start-up. Barra piena = totale; segmento scuro = Top 5 LOE + Alzheimer."
              : "Patents, papers, clinical studies (lead sponsor = institute on the UK/IT roster), start-ups. Full bar = total; dark segment = Top 5 LOE + Alzheimer."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: UK_SIX }} />
            UK · 6 areas
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: UK_REST }} />
            UK · other
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: IT_SIX }} />
            IT · 6 areas
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: IT_REST }} />
            IT · other
          </span>
        </div>
      </div>

      {loading ? (
        <p className="m-0 py-10 text-center text-[12px] text-ink-muted">
          {it ? "Carico statistiche…" : "Loading statistics…"}
        </p>
      ) : (
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }} barGap={6} barCategoryGap="16%">
              <CartesianGrid vertical={false} stroke="rgba(15,23,42,0.08)" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 10, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <Tooltip
                contentStyle={{ fontSize: 12 }}
                formatter={(value: number, name: string, item) => {
                  const row = item?.payload as ChartRow | undefined;
                  if (name === "ukSix") return [value, row ? `UK · 6 areas (of ${row.ukTotal})` : "UK · 6 areas"];
                  if (name === "ukRest") return [value, row ? `UK · other (of ${row.ukTotal})` : "UK · other"];
                  if (name === "itSix") return [value, row ? `IT · 6 areas (of ${row.itTotal})` : "IT · 6 areas"];
                  if (name === "itRest") return [value, row ? `IT · other (of ${row.itTotal})` : "IT · other"];
                  return [value, name];
                }}
              />
              <Legend
                verticalAlign="top"
                height={0}
                content={() => null}
              />
              <Bar dataKey="ukSix" name="ukSix" stackId="uk" fill={UK_SIX} maxBarSize={34} />
              <Bar dataKey="ukRest" name="ukRest" stackId="uk" fill={UK_REST} radius={[3, 3, 0, 0]} maxBarSize={34} />
              <Bar dataKey="itSix" name="itSix" stackId="it" fill={IT_SIX} maxBarSize={34} />
              <Bar dataKey="itRest" name="itRest" stackId="it" fill={IT_REST} radius={[3, 3, 0, 0]} maxBarSize={34} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {!loading ? (
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {data.map((row) => (
            <div
              key={row.key}
              className="rounded-md border border-[rgb(var(--border))]/50 bg-white/40 px-2.5 py-1.5 text-center"
            >
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                {row.name}
              </p>
              <p className="mb-0 mt-0.5 font-mono text-[12px] tabular-nums text-ink">
                <span style={{ color: UK_SIX }} className="font-semibold">
                  {row.ukSix}
                </span>
                <span className="text-ink-muted">/</span>
                <span style={{ color: UK_REST }} className="font-semibold text-sky-700">
                  {row.ukTotal}
                </span>
                <span className="text-ink-muted"> · </span>
                <span style={{ color: IT_SIX }} className="font-semibold">
                  {row.itSix}
                </span>
                <span className="text-ink-muted">/</span>
                <span style={{ color: IT_REST }} className="font-semibold text-emerald-700">
                  {row.itTotal}
                </span>
              </p>
              <p className="m-0 text-[9px] text-ink-muted">
                {it ? "6 aree / totale" : "6 areas / total"}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
