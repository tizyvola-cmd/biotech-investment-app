/**
 * Dashboard: equal-weight $5k what-if — dense ticker table with mini sparklines.
 * Same Strong/Crown/book/session logic as before; only the presentation changed
 * (replacing the overlapping multi-line chart).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SheetTable } from "../types";
import {
  investSimInputsUpdatedAtIso,
  type InvestSimInputs,
} from "../sheet/investSimStorage";
import { fetchIntraday1h, type Intraday1hPayload } from "../api/supernova";
import {
  buildSimUniverse24hWhatIf,
  buildWhatIfHourlyPnlSeries,
  computeWhatIfCurveStats,
  filterWhatIfRowsByBook,
  isWhatIfPortfolioStrongHit,
  isWhatIfStrongFaded,
  isWhatIfStrongNow,
  isWhatIfStrongWindContinuation,
  resolveWhatIfPriceBaselines,
  whatIfLastHourlyValues,
  whatIfSparklinePath,
  type SimUniverse24hWhatIf,
  type WhatIfBookFilter,
  type WhatIfPathFilter,
} from "../sheet/simUniverse24hWhatIf";
import { dailyChangePctFromRow, priceRefreshAtFromRow } from "../sheet/simulationPosition";
import { formatBuyMinPriceUsd } from "../sheet/earlyPeakBuyMinTarget";
import {
  ContG10Badge,
  ContPContBadge,
  contRunHeaderLabel,
  G10_HELP_EN,
  G10_HELP_IT,
} from "./ContG10Badge";
import {
  getCachedMarketContextSnapshot,
  loadMarketContextSnapshot,
  mcsBandLabel,
} from "../sheet/marketContextScore";
import {
  readWhatIfMarketContext,
  whatIfLowBreadthBannerText,
  type WhatIfMarketContextReadout,
} from "../sheet/whatIfMarketContextNote";
import type { WhatIfPanelRefreshPhase } from "../sheet/whatIfPanelRefresh";
import { buildSimRowByKeyMap } from "../sheet/investSimKeys";
import type { SdsRow } from "../api/supernova";
import type { EisSuperScoreState } from "../api/eisSuperScore";
import type { ChartBundle } from "../types";
import {
  buildWhatIfCrownReadoutContext,
  buildWhatIfCrownReadoutFromSimRow,
} from "../sheet/whatIfCrownReadout";
import {
  appendUniverseReadoutDailySnapshots,
  hydrateWhatIfReadoutDailySnapshot,
} from "../sheet/whatIfReadoutDailySnapshot";
import {
  crownHitDedupeKey,
  dismissWhatIfGrade3ReadyWindow,
  evaluateWhatIfGrade3Gate,
  listAllWhatIfCrownHits,
  loadWhatIfCrownHitStore,
  recordWhatIfCrownHits,
  shouldShowWhatIfGrade3ReadyWindow,
  summarizeWhatIfCrownSession,
  type WhatIfCrownSessionSummary,
} from "../sheet/whatIfCrownHitStore";
import { buildLiveNonCrownControlEvents } from "../sheet/whatIfNonCrownControlStore";
import { downloadWhatIfGrade3Excel } from "../sheet/whatIfGrade3Export";
import { WhatIfGrade3AnalysisPanel } from "./WhatIfGrade3AnalysisPanel";
import { WhatIfForwardAnalysisCollectPanel } from "./WhatIfForwardAnalysisCollectPanel";
import { useWhatIfReadoutDailySnapshot } from "../hooks/useWhatIfReadoutDailySnapshot";

const POLL_MS = 3 * 60 * 1000;
const SPARK_W = 80;
const SPARK_H = 18;
const SPARK_N = 7;

/** Compact briefcase mark — SVG so it always renders (emoji often missing in UI fonts). */
function PfIcon({ title, it }: { title?: string; it: boolean }) {
  return (
    <span
      className="inline-flex items-center shrink-0 text-[rgb(var(--accent))]"
      title={title ?? (it ? "In portafoglio" : "In portfolio")}
      aria-label={title ?? (it ? "In portafoglio" : "In portfolio")}
    >
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
        <path d="M5 3.5A1.5 1.5 0 0 1 6.5 2h3A1.5 1.5 0 0 1 11 3.5V4h2.5A1.5 1.5 0 0 1 15 5.5v7A1.5 1.5 0 0 1 13.5 14h-11A1.5 1.5 0 0 1 1 12.5v-7A1.5 1.5 0 0 1 2.5 4H5v-.5zM6.5 3a.5.5 0 0 0-.5.5V4h4v-.5a.5.5 0 0 0-.5-.5h-3zM8 8a.75.75 0 0 0-.75.75v.5h-2.5a.75.75 0 0 0 0 1.5h2.5v.5a.75.75 0 0 0 1.5 0v-.5h2.5a.75.75 0 0 0 0-1.5h-2.5v-.5A.75.75 0 0 0 8 8z" />
      </svg>
    </span>
  );
}

/** Crown = Strong continuous rise while already in the live portfolio. */
function CrownIcon({ title, it }: { title?: string; it: boolean }) {
  const label =
    title ??
    (it
      ? "Corona: in portafoglio e Strong oggi"
      : "Crown: in portfolio and Strong today");
  return (
    <span className="inline-flex items-center shrink-0 text-amber-600" title={label} aria-label={label}>
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
        <path d="M2.5 11.5 1 5.5l3.2 2.1L8 3.5l3.8 4.1L15 5.5l-1.5 6H2.5zm0 1h11V14h-11v-1.5z" />
      </svg>
    </span>
  );
}

/** Strong only (not in portfolio). */
function BoltIcon({ title, it }: { title?: string; it: boolean }) {
  const label =
    title ??
    (it
      ? "Strong: crescita continua e Δ giorno ≥ 0"
      : "Strong: continuous rise and day Δ ≥ 0");
  return (
    <span
      className="inline-flex items-center shrink-0 text-[rgb(var(--accent))]"
      title={label}
      aria-label={label}
    >
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
        <path d="M9.2 1.2 3.5 9.1h3.2l-.9 5.7 6.3-8.6H8.7l.5-5z" />
      </svg>
    </span>
  );
}

/** Path looked Strong but sheet day is red — not Strong-now. */
function FadeIcon({ title, it }: { title?: string; it: boolean }) {
  const label =
    title ??
    (it
      ? "Fade: path Strong ma Δ giorno rosso"
      : "Fade: path Strong but day Δ is red");
  return (
    <span
      className="inline-flex items-center shrink-0 text-rose-600"
      title={label}
      aria-label={label}
    >
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
        <path d="M8 2.5a.75.75 0 0 1 .75.75v6.19l2.22-2.22a.75.75 0 1 1 1.06 1.06l-3.5 3.5a.75.75 0 0 1-1.06 0l-3.5-3.5a.75.75 0 0 1 1.06-1.06l2.22 2.22V3.25A.75.75 0 0 1 8 2.5zM3.5 13.25h9a.75.75 0 0 1 0 1.5h-9a.75.75 0 0 1 0-1.5z" />
      </svg>
    </span>
  );
}

type SessionMode = "prior" | "live";
type SortDir = "desc" | "asc";

function sessionSeriesFromPayload(
  payload: Intraday1hPayload,
  mode: SessionMode,
): { series: Record<string, { t: string; price: number }[]>; sessionDate: string | null } {
  if (mode === "live") {
    const live = payload.live?.series;
    if (live && Object.values(live).some((a) => (a?.length ?? 0) > 0)) {
      return { series: live, sessionDate: payload.live?.session_date ?? null };
    }
  }
  const prior = payload.prior?.series;
  if (prior && Object.values(prior).some((a) => (a?.length ?? 0) > 0)) {
    return { series: prior, sessionDate: payload.prior?.session_date ?? null };
  }
  return { series: payload.series ?? {}, sessionDate: payload.prior?.session_date ?? null };
}

function fmtSessionDate(isoDate: string | null, it: boolean): string {
  if (!isoDate) return "—";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(it ? "it-IT" : "en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function fmtEur(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${Math.round(n).toLocaleString("it-IT")} €`;
}

function fmtPct(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
}

/** Newest live/sheet price stamp across Simulation rows (proxy for Var. Giorn. freshness). */
function sheetVarGiornUpdatedAt(simTable: SheetTable | null | undefined): string | null {
  let bestMs = 0;
  let bestIso: string | null = null;
  for (const r of simTable?.rows ?? []) {
    const iso = priceRefreshAtFromRow(r as Record<string, unknown>);
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || ms <= bestMs) continue;
    bestMs = ms;
    bestIso = iso;
  }
  return bestIso;
}

function fmtClock(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function GroupKpi({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "up" | "down" | "muted" | "accent";
}) {
  const cls =
    tone === "up"
      ? "text-[rgb(var(--signal-up))]"
      : tone === "down"
        ? "text-[rgb(var(--signal-down))]"
        : tone === "accent"
          ? "text-[rgb(var(--accent))]"
          : "text-ink";
  return (
    <div className="min-w-0">
      <p className="text-[9px] uppercase tracking-wide text-ink-muted font-semibold">{label}</p>
      <p className={`text-sm font-bold tabular-nums leading-tight ${cls}`}>{value}</p>
      {sub ? <p className="text-[9px] text-ink-muted tabular-nums leading-snug">{sub}</p> : null}
    </div>
  );
}

function BookChip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border transition ${
        active
          ? "border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/15 text-ink"
          : "border-[rgb(var(--border))]/50 bg-surface/40 text-ink-muted hover:bg-surface/70"
      }`}
    >
      {children}
    </button>
  );
}

function BadgeLegend({ it }: { it: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[9px] text-ink-muted">
      <span className="inline-flex items-center gap-1">
        <PfIcon it={it} />
        {it ? "in portafoglio" : "in portfolio"}
      </span>
      <span className="inline-flex items-center gap-1">
        <BoltIcon it={it} />
        Strong
      </span>
      <span className="inline-flex items-center gap-1">
        <CrownIcon it={it} />
        {it ? "corona = PF + Strong" : "crown = PF + Strong"}
      </span>
      <span className="inline-flex items-center gap-1">
        <FadeIcon it={it} />
        {it ? "fade = path Strong, giorno rosso" : "fade = path Strong, red day"}
      </span>
    </div>
  );
}

function RowBadge({
  inPortfolio,
  pathStrong,
  dailyPct24h,
  it,
}: {
  inPortfolio: boolean;
  pathStrong: boolean;
  dailyPct24h: number | null;
  it: boolean;
}) {
  const strongNow = isWhatIfStrongNow(pathStrong, dailyPct24h);
  const faded = isWhatIfStrongFaded(pathStrong, dailyPct24h);
  if (isWhatIfPortfolioStrongHit(inPortfolio, strongNow)) {
    return <CrownIcon it={it} />;
  }
  if (inPortfolio) {
    return (
      <span className="inline-flex items-center gap-0.5 shrink-0">
        <PfIcon it={it} />
        {faded ? <FadeIcon it={it} /> : null}
      </span>
    );
  }
  if (strongNow) return <BoltIcon it={it} />;
  if (faded) return <FadeIcon it={it} />;
  return <span className="inline-block w-[11px]" aria-hidden />;
}

function WhatIfMiniSparkline({
  values,
  deltaPct,
}: {
  values: number[];
  deltaPct: number | null;
}) {
  const path = whatIfSparklinePath(values, SPARK_W, SPARK_H);
  if (!path) {
    return <span className="text-[9px] text-ink-muted tabular-nums">—</span>;
  }
  const stroke =
    deltaPct == null
      ? "rgb(var(--ink-muted))"
      : deltaPct >= 0
        ? "rgb(var(--signal-up))"
        : "rgb(var(--signal-down))";
  return (
    <svg
      width={SPARK_W}
      height={SPARK_H}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className="block"
      aria-hidden
    >
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

type TableRow = {
  ticker: string;
  key: string;
  inPortfolio: boolean;
  /** Path Strong (hourly), before day-Δ demotion. */
  pathStrong: boolean;
  oscillating: boolean;
  dailyPct24h: number | null;
  /** 10-session growth % (cont_g10). */
  contG10: number | null;
  /** Display P(continuation) when in sell regime. */
  pCont: number | null;
  exhaustEdge: number | null;
  /** 10d%≥5% · P(cont)≥50 · day≥0 · edge≤0 — green underline. */
  strongWindCont: boolean;
  /** Early-peak BUY target — min price last 7d. */
  buyAtMinUsd: number | null;
  sparkValues: number[];
  endPnl: number | null;
};

export function SimUniverse24hWhatIfChart({
  simTable,
  inputs,
  sdsRows = null,
  eisSuperScoreState = null,
  chartBundle = null,
  it = false,
  earlyPeakMinByKey = null,
  onOpenEvaluationTopKpi,
  onRefreshPanel,
}: {
  simTable: SheetTable | null;
  inputs: InvestSimInputs;
  sdsRows?: SdsRow[] | null;
  eisSuperScoreState?: EisSuperScoreState | null;
  chartBundle?: ChartBundle | null;
  it?: boolean;
  /** key → 7d min USD buy target (early-peak Soft BUY). */
  earlyPeakMinByKey?: Map<string, number> | null;
  /** Open Evaluation → Top KPI with the cursor on this company. */
  onOpenEvaluationTopKpi?: (focus: {
    ticker: string;
    cd?: string;
    rowKey?: string;
  }) => void;
  /**
   * Full panel refresh from parent: live signals → Simulation sheet → book hydrate.
   * This component then reloads Yahoo curves + MCS (same refreshToken).
   */
  onRefreshPanel?: (opts: {
    onPhase?: (phase: WhatIfPanelRefreshPhase) => void;
  }) => void | Promise<{ warning?: string } | void>;
}) {
  const model = useMemo(
    () => buildSimUniverse24hWhatIf(simTable, inputs),
    [simTable, inputs],
  );

  const [book, setBook] = useState<WhatIfBookFilter>("all");
  const [pathFilter, setPathFilter] = useState<WhatIfPathFilter>("all");
  const [sessionMode, setSessionMode] = useState<SessionMode>("live");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [payload, setPayload] = useState<Intraday1hPayload | null>(null);
  const [chartRows, setChartRows] = useState<
    ReturnType<typeof buildWhatIfHourlyPnlSeries>["chartRows"]
  >([]);
  const [tickersWithData, setTickersWithData] = useState<string[]>([]);
  const [sessionDate, setSessionDate] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [panelRefreshing, setPanelRefreshing] = useState(false);
  const [panelPhase, setPanelPhase] = useState<WhatIfPanelRefreshPhase>("idle");
  const [panelErr, setPanelErr] = useState<string | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [crownSummary, setCrownSummary] = useState<WhatIfCrownSessionSummary | null>(null);
  const [grade3DismissTick, setGrade3DismissTick] = useState(0);
  const [grade3PanelOpen, setGrade3PanelOpen] = useState(false);
  const grade3PanelRef = useRef<HTMLDivElement>(null);
  const [crownStoreTick, setCrownStoreTick] = useState(0);
  const [mcsReadout, setMcsReadout] = useState<WhatIfMarketContextReadout | null>(() =>
    readWhatIfMarketContext(getCachedMarketContextSnapshot()),
  );
  const readoutDailyStore = useWhatIfReadoutDailySnapshot();

  const handleRefreshPanel = useCallback(async () => {
    if (panelRefreshing) return;
    setPanelRefreshing(true);
    setPanelErr(null);
    setPanelPhase("live_signals");
    try {
      let warning: string | undefined;
      if (onRefreshPanel) {
        const result = await onRefreshPanel({ onPhase: setPanelPhase });
        warning = result?.warning;
      }
      setPanelPhase("curves");
      setRefreshToken((n) => n + 1);
      if (warning) setPanelErr(warning);
    } catch (e) {
      setPanelErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPanelRefreshing(false);
      setPanelPhase("idle");
    }
  }, [onRefreshPanel, panelRefreshing]);

  // MCS/Breadth: own snapshot file — reload on mount and when user bumps refreshToken
  // (same button also reloads Yahoo curves; still does NOT reload sheet Var.% or book).
  useEffect(() => {
    let cancelled = false;
    void loadMarketContextSnapshot()
      .then((doc) => {
        if (!cancelled) setMcsReadout(readWhatIfMarketContext(doc));
      })
      .catch(() => {
        if (!cancelled) setMcsReadout(readWhatIfMarketContext(getCachedMarketContextSnapshot()));
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const bookRows = useMemo(
    () => (model ? filterWhatIfRowsByBook(model.rows, book) : []),
    [model, book],
  );

  const tickerMeta = useMemo(() => {
    const m = new Map<
      string,
      {
        inPortfolio: boolean;
        key: string;
        dailyPct24h: number | null;
        contG10: number | null;
        pCont: number | null;
        exhaustEdge: number | null;
      }
    >();
    for (const r of model?.rows ?? []) {
      if (!m.has(r.ticker)) {
        m.set(r.ticker, {
          inPortfolio: r.inPortfolio,
          key: r.key,
          dailyPct24h: r.dailyPct24h,
          contG10: r.contG10,
          pCont: r.pCont,
          exhaustEdge: r.exhaustEdge,
        });
      }
    }
    return m;
  }, [model]);

  const simRowByKey = useMemo(
    () => buildSimRowByKeyMap(simTable?.rows ?? []),
    [simTable],
  );

  const readoutCtx = useMemo(
    () =>
      buildWhatIfCrownReadoutContext({
        sdsRows,
        eisSuperScoreState,
        simTable,
        chartBundle,
        inputs,
      }),
    [sdsRows, eisSuperScoreState, simTable, chartBundle, inputs],
  );

  const allTickers = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of bookRows) {
      if (seen.has(r.ticker)) continue;
      seen.add(r.ticker);
      out.push(r.ticker);
    }
    return out;
  }, [bookRows]);

  const loadCurves = useCallback(
    async (tickers: string[], force: boolean) => {
      setLoadState("loading");
      setLoadErr(null);
      try {
        const next = await fetchIntraday1h(tickers, { force });
        setPayload(next);
        setUpdatedAt(next.updated_at);
        setAsOf(next.as_of ?? next.updated_at);
        const liveHas = Object.values(next.live?.series ?? {}).some((a) => (a?.length ?? 0) > 0);
        setSessionMode((prev) => (liveHas ? prev : "prior"));
        setLoadState("ok");
      } catch (e) {
        setLoadState("error");
        setLoadErr(e instanceof Error ? e.message : String(e));
        setPayload(null);
      }
    },
    [],
  );

  useEffect(() => {
    if (!model?.rows.length) return;
    const tickers = [...new Set(model.rows.map((r) => r.ticker))];
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await loadCurves(tickers, refreshToken > 0);
    })();
    return () => {
      cancelled = true;
    };
  }, [model, loadCurves, refreshToken]);

  // Rebuild series when payload or session mode changes (same as before).
  useEffect(() => {
    if (!payload || !model?.rows.length) {
      setChartRows([]);
      setTickersWithData([]);
      return;
    }
    const tickers = [...new Set(model.rows.map((r) => r.ticker))];
    const { series, sessionDate: sd } = sessionSeriesFromPayload(payload, sessionMode);
    const block = sessionMode === "live" ? payload.live : payload.prior;
    const dailyPctByTicker: Record<string, number | null> = {};
    if (sessionMode === "live" && simTable?.rows?.length) {
      for (const r of simTable.rows) {
        const tk = String(r.Ticker ?? "")
          .trim()
          .toUpperCase();
        if (!tk) continue;
        const pct = dailyChangePctFromRow(r);
        if (pct != null) dailyPctByTicker[tk] = pct;
      }
    }
    const baselines = resolveWhatIfPriceBaselines(tickers, series, {
      prevCloseByTicker: block?.prev_close,
      priorSeries: sessionMode === "live" ? payload.prior?.series : undefined,
      dailyPctByTicker: sessionMode === "live" ? dailyPctByTicker : undefined,
    });
    const built = buildWhatIfHourlyPnlSeries(tickers, series, undefined, baselines);
    setChartRows(built.chartRows);
    setTickersWithData(built.tickersWithData);
    setSessionDate(sd);
    if (!built.tickersWithData.length) {
      setLoadErr(
        payload.error ||
          (it
            ? sessionMode === "live"
              ? "Sessione live ancora vuota — prova «Ultima sessione Nasdaq»."
              : "Nessuna serie oraria disponibile (Yahoo / mercato chiuso)."
            : sessionMode === "live"
              ? "Live session empty — try «Last Nasdaq session»."
              : "No hourly series available (Yahoo / market closed)."),
      );
    } else {
      setLoadErr(null);
    }
  }, [payload, sessionMode, model, simTable, it]);

  useEffect(() => {
    if (!model?.rows.length) return;
    const tickers = [...new Set(model.rows.map((r) => r.ticker))];
    const id = window.setInterval(() => {
      void loadCurves(tickers, false);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [model, loadCurves]);

  const liveAvailable = useMemo(
    () => Object.values(payload?.live?.series ?? {}).some((a) => (a?.length ?? 0) > 0),
    [payload],
  );
  const priorAvailable = useMemo(
    () => Object.values(payload?.prior?.series ?? {}).some((a) => (a?.length ?? 0) > 0),
    [payload],
  );

  const curveStats = useMemo(
    () => computeWhatIfCurveStats(chartRows, tickersWithData),
    [chartRows, tickersWithData],
  );

  const pathFilteredTickers = useMemo(() => {
    const inBook = new Set(allTickers);
    if (pathFilter === "crown") {
      return tickersWithData.filter((t) =>
        isWhatIfPortfolioStrongHit(
          tickerMeta.get(t)?.inPortfolio,
          isWhatIfStrongNow(
            curveStats.get(t)?.strong,
            tickerMeta.get(t)?.dailyPct24h,
          ),
        ),
      );
    }
    const applyStrong = pathFilter === "strong" && book !== "portfolio";
    return tickersWithData.filter((t) => {
      if (!inBook.has(t)) return false;
      if (!applyStrong) return true;
      return isWhatIfStrongNow(
        curveStats.get(t)?.strong,
        tickerMeta.get(t)?.dailyPct24h,
      );
    });
  }, [allTickers, tickersWithData, curveStats, pathFilter, book, tickerMeta]);

  const strongCount = useMemo(() => {
    let n = 0;
    for (const t of tickersWithData) {
      if (
        isWhatIfStrongNow(
          curveStats.get(t)?.strong,
          tickerMeta.get(t)?.dailyPct24h,
        )
      ) {
        n += 1;
      }
    }
    return n;
  }, [tickersWithData, curveStats, tickerMeta]);

  const crownCount = useMemo(() => {
    let n = 0;
    for (const t of tickersWithData) {
      if (
        isWhatIfPortfolioStrongHit(
          tickerMeta.get(t)?.inPortfolio,
          isWhatIfStrongNow(
            curveStats.get(t)?.strong,
            tickerMeta.get(t)?.dailyPct24h,
          ),
        )
      ) {
        n += 1;
      }
    }
    return n;
  }, [tickersWithData, curveStats, tickerMeta]);

  const portfolioWithHourlyData = useMemo(() => {
    let n = 0;
    for (const t of tickersWithData) {
      if (tickerMeta.get(t)?.inPortfolio) n += 1;
    }
    return n;
  }, [tickersWithData, tickerMeta]);

  useEffect(() => {
    void hydrateWhatIfReadoutDailySnapshot();
  }, []);

  useEffect(() => {
    if (!sessionDate || !simTable?.rows?.length) return;
    appendUniverseReadoutDailySnapshots({
      sessionDate,
      simTable,
      inputs,
      ctx: readoutCtx,
    });
  }, [sessionDate, simTable, inputs, readoutCtx]);

  useEffect(() => {
    if (!sessionDate || !tickersWithData.length || !curveStats.size) {
      setCrownSummary(
        summarizeWhatIfCrownSession(sessionDate, portfolioWithHourlyData, loadWhatIfCrownHitStore()),
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const candidates = tickersWithData.map((t) => {
      const simKey = tickerMeta.get(t)?.key ?? null;
      const row = simKey ? simRowByKey.get(simKey) : null;
      return {
        ticker: t,
        simKey,
        inPortfolio: Boolean(tickerMeta.get(t)?.inPortfolio),
        dailyPct24h: tickerMeta.get(t)?.dailyPct24h ?? null,
        stats: curveStats.get(t) ?? null,
        readout: buildWhatIfCrownReadoutFromSimRow(row, {
          source: "capture" as const,
          frozenAt: nowIso,
          hasPosition: Boolean(tickerMeta.get(t)?.inPortfolio),
          ticker: t,
          simKey,
          ctx: readoutCtx,
        }),
      };
    });
    const { store } = recordWhatIfCrownHits(sessionDate, candidates, nowIso);
    setCrownSummary(summarizeWhatIfCrownSession(sessionDate, portfolioWithHourlyData, store));
  }, [sessionDate, tickersWithData, curveStats, tickerMeta, portfolioWithHourlyData, simRowByKey, readoutCtx]);

  /** Same membership as previous chip strip: PF lists every PF ticker; Crown = PF∩Strong. */
  const handleCrownStoreChange = useCallback(() => {
    setCrownStoreTick((n) => n + 1);
    setCrownSummary(
      summarizeWhatIfCrownSession(
        sessionDate,
        portfolioWithHourlyData,
        loadWhatIfCrownHitStore(),
      ),
    );
  }, [sessionDate, portfolioWithHourlyData]);

  const tableTickers = useMemo(() => {
    if (pathFilter === "crown") return pathFilteredTickers;
    if (book === "portfolio") return allTickers;
    return pathFilteredTickers;
  }, [pathFilter, book, allTickers, pathFilteredTickers]);

  const tableRows = useMemo((): TableRow[] => {
    const rows: TableRow[] = tableTickers.map((tk) => {
      const meta = tickerMeta.get(tk);
      const st = curveStats.get(tk);
      const contG10 = meta?.contG10 ?? null;
      const pCont = meta?.pCont ?? null;
      const dailyPct24h = meta?.dailyPct24h ?? null;
      const exhaustEdge = meta?.exhaustEdge ?? null;
      return {
        ticker: tk,
        key: meta?.key ?? tk,
        inPortfolio: Boolean(meta?.inPortfolio),
        pathStrong: Boolean(st?.strong),
        oscillating: Boolean(st?.oscillating),
        dailyPct24h,
        contG10,
        pCont,
        exhaustEdge,
        strongWindCont: isWhatIfStrongWindContinuation({
          contG10,
          pCont,
          dailyPct24h,
          exhaustEdge,
        }),
        buyAtMinUsd: earlyPeakMinByKey?.get(meta?.key ?? tk) ?? null,
        sparkValues: whatIfLastHourlyValues(chartRows, tk, SPARK_N),
        endPnl: st?.endPnl ?? null,
      };
    });
    const sign = sortDir === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      const av = a.dailyPct24h;
      const bv = b.dailyPct24h;
      if (av == null && bv == null) {
        return sign * ((b.endPnl ?? -Infinity) - (a.endPnl ?? -Infinity));
      }
      if (av == null) return 1;
      if (bv == null) return -1;
      if (av !== bv) return sign * (bv - av);
      return a.ticker.localeCompare(b.ticker);
    });
    return rows;
  }, [tableTickers, tickerMeta, curveStats, chartRows, sortDir, earlyPeakMinByKey]);

  const greenCount = useMemo(
    () =>
      model
        ? model.rows.filter((r) => r.dailyPct24h != null && r.dailyPct24h > 0).length
        : 0,
    [model],
  );

  const lowBreadthBanner = useMemo(() => {
    if (!mcsReadout) return null;
    return whatIfLowBreadthBannerText(mcsReadout, it, {
      greenCount,
      universeWith24h: model?.all.nWith24h ?? null,
    });
  }, [mcsReadout, it, greenCount, model?.all.nWith24h]);

  const sheetUpdatedAt = useMemo(() => sheetVarGiornUpdatedAt(simTable), [simTable]);
  const bookUpdatedAt = investSimInputsUpdatedAtIso();

  const crownSummaryEffective = useMemo(
    () =>
      crownSummary ??
      summarizeWhatIfCrownSession(sessionDate, portfolioWithHourlyData, loadWhatIfCrownHitStore()),
    [crownSummary, sessionDate, portfolioWithHourlyData],
  );

  const liveNonCrownEvents = useMemo(() => {
    if (!grade3PanelOpen || !sessionDate || !tickersWithData.length || !curveStats.size) {
      return [];
    }
    const crownKeys = new Set(
      listAllWhatIfCrownHits().map((e) => crownHitDedupeKey(e.sessionDate, e.ticker)),
    );
    return buildLiveNonCrownControlEvents({
      sessionDate,
      tickersWithData,
      curveStats,
      tickerMeta,
      simRowByKey,
      readoutCtx,
      excludeCrownKeys: crownKeys,
      frozenAt: new Date().toISOString(),
    });
  }, [
    grade3PanelOpen,
    sessionDate,
    tickersWithData,
    curveStats,
    tickerMeta,
    simRowByKey,
    readoutCtx,
    crownStoreTick,
  ]);

  const openGrade3Analysis = useCallback(() => {
    setGrade3PanelOpen(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        grade3PanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  }, []);

  const closeGrade3Analysis = useCallback(() => {
    setGrade3PanelOpen(false);
  }, []);

  const downloadGrade3Excel = useCallback(() => {
    let liveNonCrown: ReturnType<typeof buildLiveNonCrownControlEvents> = [];
    if (sessionDate && tickersWithData.length && curveStats.size) {
      const crownKeys = new Set(
        listAllWhatIfCrownHits().map((e) => crownHitDedupeKey(e.sessionDate, e.ticker)),
      );
      liveNonCrown = buildLiveNonCrownControlEvents({
        sessionDate,
        tickersWithData,
        curveStats,
        tickerMeta,
        simRowByKey,
        readoutCtx,
        excludeCrownKeys: crownKeys,
        frozenAt: new Date().toISOString(),
      });
    }
    void downloadWhatIfGrade3Excel({
      lang: it ? "it" : "en",
      liveNonCrown,
    }).then(({ controlExportCount }) => {
      if (controlExportCount === 0) {
        window.alert(
          it
            ? "Controllo storico non caricato (0 righe da data/whatif_noncrown_export.json).\n\nRigenera:\ncd desktop-ui\nnpx tsx scripts/export-grade3-excel.ts\n\nPoi riavvia SuperNova e scarica di nuovo."
            : "Historical control not loaded (0 rows from data/whatif_noncrown_export.json).\n\nRegenerate:\ncd desktop-ui\nnpx tsx scripts/export-grade3-excel.ts\n\nThen restart SuperNova and download again.",
        );
      }
    });
  }, [
    it,
    sessionDate,
    tickersWithData,
    curveStats,
    tickerMeta,
    simRowByKey,
    readoutCtx,
  ]);

  if (!model) return null;

  return (
    <>
    <section className="shrink-0 min-w-0 rounded-xl border border-[rgb(var(--border))]/50 bg-surface/30 px-3 py-2.5 space-y-2">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-ink">
            {it
              ? "What-if 24h · $5.000 per titolo (Simulation)"
              : "24h what-if · $5,000 per name (Simulation)"}
          </h3>
          <p className="text-[10px] text-ink-muted leading-snug max-w-prose">
            {it
              ? `1 punto/ora · ${model.rows.length} titoli · tabella ordinabile · badge = PF / Strong / corona / fade.`
              : `1 read/hour · ${model.rows.length} names · sortable table · badges = PF / Strong / crown / fade.`}
          </p>
          <div className="mt-1">
            <BadgeLegend it={it} />
          </div>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          {mcsReadout?.mcsAvailable || mcsReadout?.breadth != null ? (
            <>
              <GroupKpi
                label="MCS"
                value={
                  mcsReadout.mcs != null
                    ? `${mcsReadout.weatherIcon} ${Math.round(mcsReadout.mcs)}`
                    : "—"
                }
                sub={mcsBandLabel(mcsReadout.mcsBand, it)}
                tone="accent"
              />
              <GroupKpi
                label="Breadth"
                value={
                  mcsReadout.breadth != null ? String(Math.round(mcsReadout.breadth)) : "—"
                }
                sub={
                  mcsReadout.lowBreadth
                    ? it
                      ? "low · pochi verdi attesi"
                      : "low · few greens expected"
                    : it
                      ? "partecipazione mercato"
                      : "market participation"
                }
                tone={mcsReadout.lowBreadth ? "down" : "muted"}
              />
            </>
          ) : null}
          <GroupKpi
            label={it ? "Cattura upside" : "Upside capture"}
            value={model.capturePct != null ? `${model.capturePct.toFixed(0)}%` : "—"}
            sub={it ? "portafoglio / universo (+)" : "portfolio / universe (+)"}
            tone="accent"
          />
          <GroupKpi
            label={it ? "Upside perso" : "Missed upside"}
            value={fmtEur(model.missedUpsideEur)}
            sub={it ? "fuori PF, solo gain" : "off-book, gains only"}
            tone={model.missedUpsideEur > 0 ? "down" : "muted"}
          />
          <GroupKpi
            label={it ? "PF 24h" : "PF 24h"}
            value={fmtEur(model.portfolio.pnlEur)}
            sub={`${model.portfolio.nWith24h}/${model.portfolio.n} · μ ${fmtPct(model.portfolio.meanPct)}`}
            tone={model.portfolio.pnlEur >= 0 ? "up" : "down"}
          />
          <GroupKpi
            label={it ? "Universo 24h" : "Universe 24h"}
            value={fmtEur(model.all.pnlEur)}
            sub={`${model.all.nWith24h}/${model.all.n} · μ ${fmtPct(model.all.meanPct)}`}
            tone={model.all.pnlEur >= 0 ? "up" : "down"}
          />
        </div>
      </header>

      <p
        className="text-[9px] text-ink-muted leading-snug tabular-nums"
        title={
          it
            ? "Quattro sorgenti. «Aggiorna pannello» esegue live signals (Var. Giorn. %) → ricarica foglio → hydrate book → curve Yahoo + MCS."
            : "Four sources. «Refresh panel» runs live signals (Var. Giorn. %) → reload sheet → hydrate book → Yahoo curves + MCS."
        }
      >
        {it ? "Fonti" : "Sources"}
        {" · "}
        <span className="text-ink">
          {it ? "Curve" : "Curves"} {fmtClock(updatedAt)}
        </span>
        {" · "}
        <span className="text-ink">
          {it ? "Foglio Var.%" : "Sheet Var.%"} {fmtClock(sheetUpdatedAt)}
        </span>
        {" · "}
        <span className="text-ink">
          {it ? "Book PF" : "Book PF"} {fmtClock(bookUpdatedAt)}
        </span>
        {" · "}
        <span className="text-ink">
          MCS {fmtClock(mcsReadout?.updatedAt ?? null)}
        </span>
        {" · "}
        <span className="opacity-80">
          {it
            ? "KPI sopra = foglio×book · pulsante = tutte e 4"
            : "KPIs above = sheet×book · button = all 4"}
        </span>
        {panelErr ? (
          <>
            {" · "}
            <span className="text-rose-700 dark:text-rose-300">{panelErr}</span>
          </>
        ) : null}
      </p>

      {lowBreadthBanner ? (
        <p
          role="status"
          className="text-[10px] leading-snug rounded-md border border-sky-500/35 bg-sky-50/80 dark:bg-sky-950/25 px-2.5 py-1.5 text-sky-950 dark:text-sky-100"
        >
          {lowBreadthBanner}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <BookChip
          active={sessionMode === "prior"}
          onClick={() => priorAvailable && setSessionMode("prior")}
        >
          {it
            ? `Ultima sessione Nasdaq (${fmtSessionDate(payload?.prior?.session_date ?? null, true)})`
            : `Last Nasdaq session (${fmtSessionDate(payload?.prior?.session_date ?? null, false)})`}
        </BookChip>
        <BookChip
          active={sessionMode === "live"}
          onClick={() => liveAvailable && setSessionMode("live")}
        >
          {it
            ? `Live fino a ora (${fmtSessionDate(payload?.live?.session_date ?? sessionDate, true)})`
            : `Live to now (${fmtSessionDate(payload?.live?.session_date ?? sessionDate, false)})`}
        </BookChip>
        {!liveAvailable ? (
          <span className="text-[9px] text-amber-700">
            {it ? "Live non ancora disponibile" : "Live not available yet"}
          </span>
        ) : null}
        <span className="text-ink-muted text-[10px]">·</span>
        <BookChip
          active={book === "all" && pathFilter !== "crown"}
          onClick={() => {
            setBook("all");
            if (pathFilter === "crown") setPathFilter("all");
          }}
        >
          {it ? `Tutti (${model.all.n})` : `All (${model.all.n})`}
        </BookChip>
        <BookChip
          active={book === "portfolio" && pathFilter !== "crown"}
          onClick={() => {
            setBook("portfolio");
            setPathFilter("all");
          }}
        >
          <span className="inline-flex items-center gap-1">
            <PfIcon it={it} />
            {it ? `Portafoglio (${model.portfolio.n})` : `Portfolio (${model.portfolio.n})`}
          </span>
        </BookChip>
        <BookChip
          active={book === "off" && pathFilter !== "crown"}
          onClick={() => {
            setBook("off");
            if (pathFilter === "crown") setPathFilter("all");
          }}
        >
          {it ? `Fuori PF (${model.offPortfolio.n})` : `Off-book (${model.offPortfolio.n})`}
        </BookChip>
        <span className="text-ink-muted text-[10px]">·</span>
        <BookChip active={pathFilter === "all"} onClick={() => setPathFilter("all")}>
          {it ? "Path tutti" : "All paths"}
        </BookChip>
        <BookChip
          active={pathFilter === "strong"}
          onClick={() => {
            setPathFilter("strong");
            if (book === "portfolio") setBook("all");
          }}
          title={
            it
              ? "Crescita continua oraria e Δ giorno ≥ 0 (esclude i fade)"
              : "Continuous hourly rise and day Δ ≥ 0 (excludes fades)"
          }
        >
          {it ? `Strong (${strongCount})` : `Strong (${strongCount})`}
        </BookChip>
        <BookChip
          active={pathFilter === "crown"}
          onClick={() => {
            setPathFilter("crown");
          }}
          title={
            it
              ? "Corona: in portafoglio e Strong (crescita continua) oggi"
              : "Crown: in portfolio and Strong (continuous rise) today"
          }
        >
          <span className="inline-flex items-center gap-1">
            <CrownIcon it={it} />
            {it ? `Corona (${crownCount})` : `Crown (${crownCount})`}
          </span>
        </BookChip>
        <span className="text-ink-muted text-[10px]">·</span>
        <button
          type="button"
          className="text-[10px] font-semibold px-2 py-0.5 rounded-md border border-amber-400/60 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          disabled={panelRefreshing || loadState === "loading"}
          onClick={() => void handleRefreshPanel()}
          title={
            it
              ? "Aggiorna tutte le fonti del pannello: live signals (Var. Giorn. %) → foglio Simulation → book PF → curve Yahoo 1h → MCS. Può richiedere ~20–60s."
              : "Refresh every source on this panel: live signals (Var. Giorn. %) → Simulation sheet → PF book → Yahoo 1h curves → MCS. May take ~20–60s."
          }
        >
          {panelRefreshing
            ? panelPhase === "live_signals"
              ? it
                ? "Live signals…"
                : "Live signals…"
              : panelPhase === "sheet"
                ? it
                  ? "Foglio…"
                  : "Sheet…"
                : panelPhase === "book"
                  ? it
                    ? "Book…"
                    : "Book…"
                  : it
                    ? "Curve…"
                    : "Curves…"
            : loadState === "loading"
              ? it
                ? "Aggiorno…"
                : "Updating…"
              : it
                ? "Aggiorna pannello"
                : "Refresh panel"}
        </button>
        <span className="text-[9px] text-ink-muted ml-auto tabular-nums">
          {sessionMode === "live"
            ? it
              ? `Live → ${fmtClock(asOf)}`
              : `Live → ${fmtClock(asOf)}`
            : it
              ? `Sessione ${fmtSessionDate(sessionDate, true)}`
              : `Session ${fmtSessionDate(sessionDate, false)}`}
          {" · "}
          {it ? "Agg." : "Upd."} {fmtClock(updatedAt)}
          {" · "}
          {tableRows.length}/{model.rows.length} {it ? "righe" : "rows"}
        </span>
      </div>

      <div className="rounded-lg border border-[rgb(var(--border))]/40 bg-surface/40 overflow-hidden">
        {(!chartRows.length || Boolean(loadErr)) && loadState !== "loading" && tableRows.every((r) => r.sparkValues.length < 2) ? (
          <p className="text-[11px] text-ink-muted py-8 text-center px-4">
            {loadErr ||
              (it
                ? "Curve orarie non disponibili — KPI 24h dal foglio restano sopra."
                : "Hourly curves unavailable — sheet 24h KPIs remain above.")}
          </p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead className="sticky top-0 z-[1] bg-[rgb(var(--surface-elevated))] border-b border-[rgb(var(--border))]/50">
                <tr className="text-[9px] uppercase tracking-wide text-ink-muted">
                  <th className="text-left font-semibold px-2 py-1.5 w-[1%] whitespace-nowrap">
                    {it ? "Ticker" : "Ticker"}
                  </th>
                  <th className="text-left font-semibold px-2 py-1.5 w-[90px]">
                    {it ? "Path 24h" : "24h path"}
                  </th>
                  <th className="text-right font-semibold px-2 py-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 hover:text-ink"
                      onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                      title={it ? "Ordina per Δ 24h" : "Sort by Δ 24h"}
                    >
                      Δ 24h
                      <span className="tabular-nums opacity-70" aria-hidden>
                        {sortDir === "desc" ? "↓" : "↑"}
                      </span>
                    </button>
                  </th>
                  <th
                    className="text-right font-semibold px-2 py-1.5 whitespace-nowrap"
                    title={it ? G10_HELP_IT : G10_HELP_EN}
                  >
                    {contRunHeaderLabel(it)}
                  </th>
                  <th
                    className="text-right font-semibold px-2 py-1.5 whitespace-nowrap"
                    title={
                      it
                        ? "P(continuation) — solo in regime sell (10g % ≥ +5%). Fuori: in calo / corsa nascente."
                        : "P(continuation) — sell regime only (10d % ≥ +5%). Else: declining / early run."
                    }
                  >
                    {it ? "P(cont)" : "P(cont)"}
                  </th>
                  <th
                    className="text-right font-semibold px-2 py-1.5 whitespace-nowrap"
                    title={
                      it
                        ? "Minimo 7g — target BUY picco nascente"
                        : "7d min — early-peak BUY target"
                    }
                  >
                    {it ? "Min 7g" : "7d min"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((row) => {
                  const deltaCls =
                    row.dailyPct24h == null
                      ? "text-ink-muted"
                      : row.dailyPct24h >= 0
                        ? "text-[rgb(var(--signal-up))]"
                        : "text-[rgb(var(--signal-down))]";
                  const openEval = () => {
                    if (!onOpenEvaluationTopKpi) return;
                    const rowKey = row.key;
                    const cd = rowKey.includes("|")
                      ? rowKey.split("|").slice(1).join("|")
                      : undefined;
                    onOpenEvaluationTopKpi({
                      ticker: row.ticker,
                      cd: cd && cd !== "—" ? cd : undefined,
                      rowKey,
                    });
                  };
                  return (
                    <tr
                      key={row.key}
                      className={`h-6 border-b border-[rgb(var(--border))]/25 ${
                        row.strongWindCont
                          ? "bg-emerald-50/70 hover:bg-emerald-50"
                          : "hover:bg-[rgb(var(--accent))]/6"
                      }`}
                      title={
                        row.strongWindCont
                          ? it
                            ? "Vento forte / picco nascente: (10d≥5%·P≥50%) oppure (0≤10d<5%·Δ≥8%) · giorno ≥0 · edge ≤0"
                            : "Strong wind / early peak: (10d≥5%·P≥50%) or (0≤10d<5%·Δ≥8%) · day ≥0 · edge ≤0"
                          : undefined
                      }
                    >
                      <td className="px-2 py-0 align-middle">
                        <button
                          type="button"
                          disabled={!onOpenEvaluationTopKpi}
                          onClick={openEval}
                          className={`inline-flex items-center gap-1 min-w-0 font-semibold tabular-nums ${
                            onOpenEvaluationTopKpi
                              ? "text-ink hover:text-[rgb(var(--accent))] cursor-pointer"
                              : "text-ink cursor-default"
                          }`}
                          title={
                            onOpenEvaluationTopKpi
                              ? it
                                ? `${row.ticker} → Evaluation · Top KPI`
                                : `${row.ticker} → Evaluation · Top KPI`
                              : row.ticker
                          }
                        >
                          <RowBadge
                            inPortfolio={row.inPortfolio}
                            pathStrong={row.pathStrong}
                            dailyPct24h={row.dailyPct24h}
                            it={it}
                          />
                          <span
                            className={
                              row.strongWindCont
                                ? "text-emerald-800 underline decoration-emerald-500 decoration-2 underline-offset-2"
                                : undefined
                            }
                          >
                            {row.ticker}
                          </span>
                          {row.oscillating ? (
                            <span className="text-[9px] text-ink-muted font-normal" title={it ? "oscillante" : "oscillating"}>
                              ≈
                            </span>
                          ) : null}
                        </button>
                      </td>
                      <td className="px-2 py-0 align-middle">
                        <WhatIfMiniSparkline
                          values={row.sparkValues}
                          deltaPct={row.dailyPct24h}
                        />
                      </td>
                      <td className={`px-2 py-0 align-middle text-right font-semibold tabular-nums ${deltaCls}`}>
                        {fmtPct(row.dailyPct24h)}
                      </td>
                      <td className="px-2 py-0 align-middle text-right">
                        <ContG10Badge g10={row.contG10} it={it} dense />
                      </td>
                      <td className="px-2 py-0 align-middle text-right">
                        <ContPContBadge
                          pCont={row.pCont}
                          g10={row.contG10}
                          it={it}
                          dense
                        />
                      </td>
                      <td className="px-2 py-0 align-middle text-right tabular-nums text-[11px]">
                        {row.buyAtMinUsd != null ? (
                          <span
                            className="font-semibold text-emerald-800 dark:text-emerald-300"
                            title={
                              it
                                ? `BUY al minimo settimanale ${formatBuyMinPriceUsd(row.buyAtMinUsd)}`
                                : `BUY at weekly minimum ${formatBuyMinPriceUsd(row.buyAtMinUsd)}`
                            }
                          >
                            {formatBuyMinPriceUsd(row.buyAtMinUsd)}
                          </span>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[10px] leading-snug text-emerald-800/90 px-0.5">
        <span className="font-semibold underline decoration-emerald-500 decoration-2 underline-offset-2">
          {it ? "Ticker sottolineato verde" : "Green-underlined ticker"}
        </span>
        {it
          ? " = vento forte / picco nascente: (10d≥5%·P≥50%) oppure (0≤10d<5%·Δ≥8%) · edge ≤0."
          : " = strong wind / early peak: (10d≥5%·P≥50%) or (0≤10d<5%·Δ≥8%) · edge ≤0."}
      </p>
      <CaptureHint model={model} it={it} />
      {crownSummary ? <CrownHitKpi summary={crownSummary} liveCrown={crownCount} it={it} /> : null}
      {crownSummary ? (
        <Grade3ReadyWindow
          summary={crownSummary}
          it={it}
          dismissTick={grade3DismissTick}
          onDismiss={() => setGrade3DismissTick((n) => n + 1)}
          onOpenAnalysis={openGrade3Analysis}
          onDownloadExcel={downloadGrade3Excel}
        />
      ) : null}
      {grade3PanelOpen ? (
        <WhatIfGrade3AnalysisPanel
          summary={crownSummaryEffective}
          simTable={simTable}
          readoutCtx={readoutCtx}
          liveNonCrownEvents={liveNonCrownEvents}
          it={it}
          open={grade3PanelOpen}
          onClose={closeGrade3Analysis}
          storeTick={crownStoreTick}
          onStoreChange={handleCrownStoreChange}
          variant="inline"
          panelRef={grade3PanelRef}
        />
      ) : null}
      <WhatIfForwardAnalysisCollectPanel store={readoutDailyStore} it={it} variant="full" />
      <p className="text-[9px] text-ink-muted leading-snug">
        {it
          ? "Baseline = chiusura precedente (come Var. Giorn. %) · Strong = crescita continua e Δ giorno ≥ 0 · fade = path Strong ma giorno rosso · corona = PF + Strong · sottolineatura verde = vento forte o picco nascente (Δ≥8% se 10d<5%) · click ticker → Evaluation · Top KPI · refresh ogni 3 min."
          : "Baseline = previous close (same as daily Var. %) · Strong = continuous rise and day Δ ≥ 0 · fade = path Strong but red day · crown = PF + Strong · green underline = strong wind or early peak (Δ≥8% when 10d<5%) · click ticker → Evaluation · Top KPI · refresh every 3 min."}
      </p>
    </section>
    </>
  );
}

function CrownHitKpi({
  summary,
  liveCrown,
  it,
}: {
  summary: WhatIfCrownSessionSummary;
  liveCrown: number;
  it: boolean;
}) {
  const denom = summary.portfolioWithData;
  const logged = summary.crownHits;
  const tickers =
    summary.tickers.length > 0
      ? summary.tickers.join(", ")
      : liveCrown > 0
        ? it
          ? "(in aggiornamento)"
          : "(updating)"
        : "—";
  return (
    <p
      className="text-[10px] leading-snug tabular-nums rounded-md border border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 px-2 py-1 text-amber-950 dark:text-amber-100"
      title={
        it
          ? "Log locale Grado 2: primo hit Strong∩PF per giorno di sessione (dedup). Serve a misurare quanto spesso il portafoglio becca uno Strong."
          : "Grade 2 local log: first Strong∩PF hit per session day (deduped). Measures how often the portfolio catches a Strong."
      }
    >
      <span className="inline-flex items-center gap-1 font-semibold">
        <CrownIcon it={it} />
        {it ? "Corona oggi" : "Crown today"}{" "}
        {logged}/{denom > 0 ? denom : "—"} PF
      </span>
      <span className="text-ink-muted font-normal">
        {" · "}
        {tickers}
        {summary.historyDays > 0
          ? it
            ? ` · storico ${summary.historyHits} hit / ${summary.historyDays}g`
            : ` · history ${summary.historyHits} hits / ${summary.historyDays}d`
          : null}
      </span>
    </p>
  );
}

function Grade3ProgressBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.min(100, Math.round((value / Math.max(1, max)) * 100));
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between gap-2 text-[9px] tabular-nums text-ink-muted">
        <span>{label}</span>
        <span>
          {value}/{max}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-[rgb(var(--border))]/40 overflow-hidden">
        <div
          className="h-full rounded-full bg-amber-500/70 transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function Grade3ReadyWindow({
  summary,
  it,
  dismissTick,
  onDismiss,
  onOpenAnalysis,
  onDownloadExcel,
}: {
  summary: WhatIfCrownSessionSummary;
  it: boolean;
  dismissTick: number;
  onDismiss: () => void;
  onOpenAnalysis: () => void;
  onDownloadExcel: () => void;
}) {
  const gate = useMemo(() => evaluateWhatIfGrade3Gate(summary), [summary]);
  const showLit = useMemo(
    () => shouldShowWhatIfGrade3ReadyWindow(gate),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
    [gate, dismissTick],
  );

  if (gate.ready && !showLit) {
    return (
      <div className="relative z-20 flex flex-wrap items-center gap-2 px-0.5 [content-visibility:visible]">
        <p className="text-[9px] text-ink-muted/80 leading-snug">
          {it
            ? `Grado 3 sbloccato (campione ${gate.historyHits} hit / ${gate.historyDays}g) — finestra chiusa.`
            : `Grade 3 unlocked (sample ${gate.historyHits} hits / ${gate.historyDays}d) — window dismissed.`}
        </p>
        <button
          type="button"
          className="relative z-20 pointer-events-auto text-[9px] font-semibold px-2 py-0.5 rounded border border-emerald-600/50 bg-emerald-50/90 text-emerald-950 hover:bg-emerald-100"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onDownloadExcel();
          }}
        >
          {it ? "Scarica Excel Grado 3" : "Download Grade 3 Excel"}
        </button>
        <button
          type="button"
          className="relative z-20 pointer-events-auto text-[9px] font-semibold px-2 py-0.5 rounded border border-amber-500/50 bg-amber-50/80 text-amber-950 hover:bg-amber-100"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onOpenAnalysis();
          }}
        >
          {it ? "Apri analisi Grado 3" : "Open Grade 3 analysis"}
        </button>
      </div>
    );
  }

  if (gate.ready && showLit) {
    return (
      <div
        role="status"
        className="rounded-lg border-2 border-amber-400 bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 dark:from-amber-950/50 dark:via-amber-900/30 dark:to-amber-950/50 px-3 py-2 shadow-md shadow-amber-500/25 ring-2 ring-amber-300/60"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-bold text-amber-950 dark:text-amber-50 inline-flex items-center gap-1.5">
              <CrownIcon it={it} />
              {it ? "Grado 3 pronto" : "Grade 3 ready"}
            </p>
            <p className="text-[10px] leading-snug text-amber-900/90 dark:text-amber-100/90">
              {it
                ? `Campione corona sufficiente (${gate.historyHits} hit · ${gate.historyDays} giorni). Apri l’analisi per vedere SDS / EIS / P(plan) / P(cont) congelati sui crown hit.`
                : `Crown sample is enough (${gate.historyHits} hits · ${gate.historyDays} days). Open analysis to see frozen SDS / EIS / P(plan) / P(cont) on crown hits.`}
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <button
              type="button"
              className="relative z-20 pointer-events-auto text-[10px] font-semibold px-2 py-0.5 rounded-md border border-emerald-600/40 bg-emerald-50/90 text-emerald-950 hover:bg-emerald-100"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onDownloadExcel();
              }}
            >
              {it ? "Scarica Excel" : "Download Excel"}
            </button>
            <button
              type="button"
              className="relative z-20 pointer-events-auto text-[10px] font-semibold px-2 py-0.5 rounded-md border border-amber-600/40 bg-white/80 text-amber-950 hover:bg-white"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onOpenAnalysis();
              }}
            >
              {it ? "Apri analisi" : "Open analysis"}
            </button>
            <button
              type="button"
              className="text-[10px] font-semibold px-2 py-0.5 rounded-md border border-amber-600/40 bg-white/80 text-amber-950 hover:bg-white"
              onClick={() => {
                dismissWhatIfGrade3ReadyWindow(gate);
                onDismiss();
              }}
            >
              {it ? "Ok" : "OK"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-md border border-[rgb(var(--border))]/45 bg-[rgb(var(--surface-3))]/40 px-2.5 py-1.5 opacity-80"
      title={
        it
          ? "Finestra Grado 3: si illumina quando hai abbastanza giorni e hit corona nel log."
          : "Grade 3 window: lights up when crown-log days and hits reach the threshold."
      }
    >
      <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-muted mb-1">
        {it ? "Grado 3 — in raccolta" : "Grade 3 — collecting"}
        <span className="normal-case font-normal ml-1 tabular-nums">
          ({Math.round(gate.progress * 100)}%)
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Grade3ProgressBar
          label={it ? "Giorni sessione" : "Session days"}
          value={gate.historyDays}
          max={gate.minDays}
        />
        <Grade3ProgressBar
          label={it ? "Hit corona" : "Crown hits"}
          value={gate.historyHits}
          max={gate.minHits}
        />
      </div>
    </div>
  );
}

function CaptureHint({ model, it }: { model: SimUniverse24hWhatIf; it: boolean }) {
  const cap = model.capturePct;
  let msg: string;
  if (cap == null) {
    msg = it
      ? "Nessun upside 24h nell’universo oggi — cattura non calcolabile."
      : "No universe upside today — capture not computable.";
  } else if (cap >= 70) {
    msg = it
      ? `Buona cattura (${cap.toFixed(0)}%): il portafoglio copre gran parte dei gain 24h potenziali a stake uguale.`
      : `Strong capture (${cap.toFixed(0)}%): portfolio covers most equal-stake 24h upside.`;
  } else if (cap >= 40) {
    msg = it
      ? `Cattura media (${cap.toFixed(0)}%): restano ${fmtEur(model.missedUpsideEur)} di upside fuori portafoglio.`
      : `Moderate capture (${cap.toFixed(0)}%): ${fmtEur(model.missedUpsideEur)} upside still off-book.`;
  } else {
    msg = it
      ? `Cattura bassa (${cap.toFixed(0)}%): upside perso ${fmtEur(model.missedUpsideEur)} — possibili investimenti validi fuori PF.`
      : `Low capture (${cap.toFixed(0)}%): missed upside ${fmtEur(model.missedUpsideEur)} — possible valid names off-book.`;
  }
  return <p className="text-[10px] text-ink-muted leading-snug">{msg}</p>;
}
