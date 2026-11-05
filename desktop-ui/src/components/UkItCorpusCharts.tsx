/**
 * Single UK vs IT grouped bar chart for the UK & IT sidebar tab:
 * patents · papers · start-ups · clinical start-ups.
 */
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  papers: 0,
  companies: 0,
  clinicalCompanies: 0,
};

const UK_FILL = "#38bdf8";
const IT_FILL = "#34d399";

/** One grouped bar chart: UK vs IT for patents, papers, start-ups, clinical. */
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

  const data = [
    {
      key: "patents",
      name: it ? "Brevetti" : "Patents",
      uk: uk.patents,
      it: itStats.patents,
    },
    {
      key: "papers",
      name: it ? "Paper" : "Papers",
      uk: uk.papers,
      it: itStats.papers,
    },
    {
      key: "startups",
      name: it ? "Start-up" : "Start-ups",
      uk: uk.companies,
      it: itStats.companies,
    },
    {
      key: "clinical",
      name: it ? "Start-up cliniche" : "Clinical start-ups",
      uk: uk.clinicalCompanies,
      it: itStats.clinicalCompanies,
    },
  ];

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
              ? "Brevetti, paper, start-up. «Cliniche» = stage clinico sul desk e/o lead sponsor CT.gov (match stretto sul nome) — non un censimento completo di tutti gli sponsor."
              : "Patents, papers, start-ups. “Clinical” = desk clinical stage and/or CT.gov lead sponsor (strict name match) — not a full sponsor census."}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: UK_FILL }} />
            UK
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: IT_FILL }} />
            IT
          </span>
        </div>
      </div>

      {loading ? (
        <p className="m-0 py-10 text-center text-[12px] text-ink-muted">
          {it ? "Carico statistiche…" : "Loading statistics…"}
        </p>
      ) : (
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }} barGap={4} barCategoryGap="18%">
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
                formatter={(value: number, name: string) => [
                  value,
                  name === "uk" ? "UK" : "IT",
                ]}
              />
              <Bar dataKey="uk" name="uk" fill={UK_FILL} radius={[3, 3, 0, 0]} maxBarSize={36} />
              <Bar dataKey="it" name="it" fill={IT_FILL} radius={[3, 3, 0, 0]} maxBarSize={36} />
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
                <span style={{ color: UK_FILL }} className="font-semibold">
                  {row.uk}
                </span>
                <span className="text-ink-muted"> · </span>
                <span style={{ color: IT_FILL }} className="font-semibold">
                  {row.it}
                </span>
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
