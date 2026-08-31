import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppScreen, ChartBundle, ChartPoint, SheetTable } from "../types";
import { loadSimulationChartsBundle } from "../data/simulationCharts";
import { useInvestSimInputs } from "../hooks/useInvestSimInputs";
import { forceRestoreOpenBookFromServer } from "../sheet/investSimStorage";
import {
  aggregateOpenPortfolioPnl,
  buildDashboardPortfolioChips,
  buildPortfolioDailyPnlLedger,
  isValidMarketTicker,
  rowHasActivePortfolio,
} from "../sheet/simulationPosition";
import type { InvestSimHistoryPoint, InvestSimInputs } from "../sheet/investSimStorage";
import { useInvestSimPortfolioHistory } from "../hooks/useInvestSimPortfolioHistory";
import { useDashboardPortfolioMetricsReady } from "../hooks/useDashboardPortfolioMetricsReady";
import {
  readLocalSdsSnapshot,
  fetchRegulatoryRiskSnapshot,
  fetchIntraday1h,
  type RegulatoryRiskSnapshot,
  type SdsRow,
} from "../api/supernova";
import { useClinicalPreCdRecords } from "../hooks/useClinicalPreCdRecords";
import { buildPriorSessionPctByTicker } from "../sheet/softBuyRisingStreak";
import { buildSdsByTicker, setCachedSdsForTopOpps } from "../sheet/sdsTopOppGate";
import { buildMigSolidityByKey } from "../sheet/entrySolidityMig";
import { daysToCdFromSimRow } from "../sheet/sdsCohortScope";
import { RefreshControls } from "./RefreshControls";
import { useLang, useT } from "../shared/i18n";
import { useDashboardAiFeed, type DashboardAiFeedTickerMeta } from "./DashboardAiFeedCard";
import {
  buildMobileDashboardSnapshot,
  scheduleMobileDashboardSnapshotPublish,
} from "../api/mobileDashboardSnapshot";
import { loadEisSuperScoreState } from "../api/eisSuperScore";
import { buildWhatIfCrownReadoutContext } from "../sheet/whatIfCrownReadout";
import {
  hydrateWhatIfReadoutDailySnapshot,
  maybeSnapshotUniverseReadouts,
} from "../sheet/whatIfReadoutDailySnapshot";
import { useWhatIfReadoutDailySnapshot } from "../hooks/useWhatIfReadoutDailySnapshot";
import { WhatIfForwardAnalysisCollectPanel } from "./WhatIfForwardAnalysisCollectPanel";
import { loadSdsReferenceCurves, type SdsRoiProfileId } from "../sheet/sdsRoiBlend";
import { useCdPatternPolygonOverview } from "../sheet/useCdPatternPolygonOverview";
import type { LossAnalysisProbOptions } from "../sheet/portfolioLossAnalysis";
import {
  getCachedMarketContextSnapshot,
  loadMarketContextSnapshot,
  type MarketContextSnapshotDoc,
} from "../sheet/marketContextScore";
import { GAIN_STAR_LEDGER_CHANGED_EVENT } from "../sheet/gainStarLedger";
import {
  syncEarlyPeakMinTargets,
} from "../sheet/earlyPeakMinPriceAlerts";
import type { EarlyPeakBuyMinTarget } from "../sheet/earlyPeakBuyMinTarget";
import { EarlyPeakMinPriceAlertModal } from "./EarlyPeakMinPriceAlertModal";
import { HighImpactEisToast } from "./HighImpactEisToast";
import { companyNameFromSimRow } from "../sheet/dashboardHeroEfficiency";
import {
  buildDashboardBuyEfficiency,
  buildDashboardSellEfficiency,
  dashboardBuyEfficiencyDisplay,
  dashboardSellEfficiencyDisplay,
} from "../sheet/dashboardBuySellEfficiency";
import { publishDashboardRecommendationsFromSimulation } from "../sheet/topOppsFromSimulation";
import { subscribeTopOpps } from "../sheet/topOppsStore";
import {
  filterOffPortfolioHotZoneSimRows,
  SIM_HOT_ZONE_DAYS,
} from "../sheet/simCdHorizonScope";
import { DashboardPulseTable } from "./DashboardPulseTable";
import { NewEntriesThisWeekTable } from "./NewEntriesThisWeekTable";
import { HomePortfolioPnlHistoryChart } from "./HomePortfolioPnlHistoryChart";

import { DashboardRecommendationsModal } from "./DashboardRecommendationsModal";
import { MarketContextWidget } from "./MarketContextWidget";
import { UpsideCutoffSweepPanel } from "./UpsideCutoffSweepPanel";
import { SimUniverse24hWhatIfChart } from "./SimUniverse24hWhatIfChart";
import {
  runWhatIfLiveSignalsForPanel,
  type WhatIfPanelRefreshPhase,
} from "../sheet/whatIfPanelRefresh";
import { buildOperationalRecResult } from "../sheet/operationalRecommendation";
import { subscribeTop2BuySell } from "../sheet/top2BuySellStore";
import { resolveDisplayPContinuation } from "../sheet/continuationScore";
import type { BreakevenLogicPosition } from "../sheet/breakevenRecLogicFill";
import {
  buildDashboardPulseData,
  buildDashboardVisitSnapshotFromState,
  buildSyntheticDayVisitBaseline,
  captureDashboardVisitBaseline,
} from "../sheet/dashboardPulseView";
import {
  saveDashboardVisitSnapshot,
  clearDashboardVisitSnapshot,
  loadDashboardVisitSnapshot,
  loadSessionVisitBaseline,
  saveSessionVisitBaseline,
  visitSnapshotLooksLikeSameSessionPoison,
  type DashboardVisitSnapshot,
} from "../sheet/dashboardVisitSnapshot";
import { useRefreshStatus } from "../shared/refreshStatusStore";
import { buildPnlRankIndexMap, piggyBankChipRankVisual } from "../sheet/dealRankIcon";
import { buildSimRowByKeyMap } from "../sheet/investSimKeys";
import {
  resolvePortfolioPositionActionForRow,
} from "../sheet/portfolioPositionAction";
import {
  PORTFOLIO_CHIP_CLS,
  portfolioPiggyBankChipDisplay,
  piggyChipToneFrom24h,
  piggyBankNeedsDayVsTotalNote,
  piggyBankPriorLegFromEntry,
} from "../sheet/portfolioGainLossStyle";
import { piggyTrendLooksLikeDataCorrection } from "../sheet/piggyBankTrend";
import { PortfolioHeroRankIcon, RankAnimalIcon } from "./DealRankBadge";
import { ClosedPiggyBankCompact } from "./ClosedPiggyBankBeerGlass";
import { useClosedPiggyBank } from "../hooks/useClosedPiggyBank";
import { ManualEisGainStarOnly } from "./ManualEisConfirmedCell";
import type { ClosedPiggyBankDisplay } from "../sheet/closedPiggyBank";
import {
  resolvePiggyChipMoveBadge,
  xbiDayReturnPctFromSnapshot,
} from "../sheet/piggyIdiosyncraticBadge";
import {
  softBuyGatePiggyTintClass,
  type SoftBuyGateStrength,
} from "../sheet/softBuyGateStrength";
import { SoftBuyGateStrengthMarks } from "./SoftBuyGateStrengthMarks";
import { buildSuggestionMonitorRows } from "../sheet/suggestionMonitor";
import {
  DECISION_SIM_CHANGED_EVENT,
  loadDecisionSimState,
} from "../sheet/investDecisionSimStorage";
import {
  ADVICE_FEEDBACK_CHANGED_EVENT,
  loadAdviceFeedback,
} from "../sheet/adviceFeedback";
import {
  lookupLossRisk,
  lookupLossRiskByRowKey,
  type LossRiskCatalog,
} from "../hooks/useLossRiskCatalog";
import { regRiskFromSignedScore } from "../sheet/decisionChartLogic";
import { resolveRegSignedScoreForTicker } from "../sheet/decisionChartBuild";
import type { LossRiskEntry } from "./LossRiskPoopCell";

/** Stable empties — never allocate per render (breaks operationalRec / monitor memos). */
const EMPTY_LOSS_RISK_CATALOG: LossRiskCatalog = new Map();
const EMPTY_LOSS_RISK_BY_ROW: Map<string, LossRiskEntry> = new Map();
import { useSimLoopSynthAllocation } from "../hooks/useSimLoopSynthAllocation";
import { loadUiPrefsLocal } from "../sheet/uiPrefs";

// ── Utility ──────────────────────────────────────────────────

function parseDMY(s: string): Date | null {
  if (!s) return null;
  const parts = s.split("/");
  if (parts.length !== 3) return null;
  const [d, m, y] = parts.map(Number);
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysFromToday(s: string): number | null {
  const d = parseDMY(s);
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

function fmtSignedUsd(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : v > 0 ? "+" : "";
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}k`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtUsd(v: number): string {
  return fmtSignedUsd(v).replace(/^\+/, "");
}

function tickerFromRow(row: Record<string, unknown>): string {
  return String(row["Ticker"] ?? "")
    .trim()
    .toUpperCase();
}

// ── PiggyBankBar ─────────────────────────────────────────────────────────────
// Horizontal full-width bar — sits between hero KPIs and main content.

function PiggyBankBar({
  simTable,
  inputs,
  history,
  metricsReady,
  closedPiggyDisplay,
  onResetClosedPiggy,
  onNavigateToPnl,
  reinvestedEur,
  openFromBudgetEur,
  gainsCashEur,
  gateStrengthByKey,
}: {
  simTable: SheetTable | null;
  inputs: InvestSimInputs;
  history: InvestSimHistoryPoint[];
  /** False while Simulation / inputs / history are still merging — hide P&L numbers. */
  metricsReady: boolean;
  closedPiggyDisplay: ClosedPiggyBankDisplay;
  onResetClosedPiggy: () => void;
  onNavigateToPnl?: () => void;
  /** Open-book amount from gains beyond budget (budget-first). */
  reinvestedEur?: number;
  /** Open-book amount still covered by the investment budget. */
  openFromBudgetEur?: number;
  /** Closed gains sitting in piggy cash (not drawn for open book). */
  gainsCashEur?: number;
  /** Soft BUY gate ticks — same engine as Suggested BUY chips. */
  gateStrengthByKey?: Map<string, SoftBuyGateStrength>;
}) {
  const { lang } = useLang();
  const t = useT();
  const it = lang === "it";

  const rowByKey = useMemo(
    () => buildSimRowByKeyMap(simTable?.rows ?? []),
    [simTable?.rows],
  );

  const chips = useMemo(
    () => buildDashboardPortfolioChips(simTable, inputs, history),
    [simTable, inputs, history],
  );

  const portfolioTotals = useMemo(
    () => aggregateOpenPortfolioPnl(simTable, inputs, history),
    [simTable, inputs, history],
  );

  /** XBI last-session % — idio badge when market flat and ticker Var.24h moves. */
  const xbiDayPct = useMemo(
    () => xbiDayReturnPctFromSnapshot(getCachedMarketContextSnapshot()),
    // Snapshot is cached by App boot; refresh when open P&L updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [metricsReady, portfolioTotals.pnlEur],
  );

  const totalCapital = portfolioTotals.capital;
  const totalPnl = portfolioTotals.pnlEur;
  const isPos = totalPnl > 0;
  const isNeg = totalPnl < 0;
  const noData = totalCapital === 0 || !metricsReady;
  const positionsReady = metricsReady && totalCapital > 0;
  const pnlPct = portfolioTotals.pnlPct;
  const fillPct = Math.min(100, Math.max(0, (pnlPct / 40) * 100));

  // Track piggy delta since the previous data refresh, so we can flag with
  // an up/down arrow whether the portfolio moved up or down from the last
  // observed value. Both the baseline AND the last detected trend are
  // persisted to localStorage so the arrow survives page reloads / tab
  // remounts — i.e. it always reflects "since the last time this tab was
  // updated" rather than only "since this React mount". Without persisting
  // the trend itself, the arrow vanished every time the page reloaded with
  // an unchanged value (very common: you reopen the dashboard, totalPnl
  // matches the saved baseline, no delta is recomputed → no arrow).
  const PIGGY_BASELINE_KEY = "dashboard.piggy.lastPnlEur";
  const PIGGY_TREND_KEY = "dashboard.piggy.lastTrend";
  // Stale trends past this age are ignored on hydration (default 48h) so a
  // very old arrow can't keep pointing forever after a long idle period.
  const PIGGY_TREND_MAX_AGE_MS = 48 * 60 * 60 * 1000;
  const prevPnlRef = useRef<number | null>(null);
  const [pnlTrend, setPnlTrend] = useState<{ delta: number; ts: number } | null>(null);
  // Hydrate baseline + last trend once on mount — synchronously, so the
  // FIRST totalPnl effect run can already compare against a real previous
  // value, and so the user immediately sees the last-known arrow direction
  // even when nothing has changed since the previous visit.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(PIGGY_BASELINE_KEY);
      if (raw != null) {
        const n = Number(raw);
        if (Number.isFinite(n)) prevPnlRef.current = n;
      }
    } catch {
      /* localStorage unavailable — non-fatal */
    }
    try {
      const raw = window.localStorage.getItem(PIGGY_TREND_KEY);
      if (raw != null) {
        const parsed = JSON.parse(raw) as { delta?: unknown; ts?: unknown };
        const d = typeof parsed?.delta === "number" ? parsed.delta : NaN;
        const ts = typeof parsed?.ts === "number" ? parsed.ts : NaN;
        if (
          Number.isFinite(d) &&
          d !== 0 &&
          Number.isFinite(ts) &&
          Date.now() - ts < PIGGY_TREND_MAX_AGE_MS
        ) {
          setPnlTrend({ delta: d, ts });
        }
      }
    } catch {
      /* localStorage unavailable / corrupted JSON — non-fatal */
    }
  }, []);
  useEffect(() => {
    if (noData || !metricsReady) {
      // Don't wipe the persisted baseline OR the persisted trend here: if
      // data is temporarily unavailable (e.g. mid-refresh, simTable empty
      // for an instant), we still want the next successful load to be able
      // to compare against the last known value AND to keep showing the
      // most recent arrow direction in the meantime.
      return;
    }
    const prev = prevPnlRef.current;
    const looksLikeCorrection =
      prev != null &&
      prev !== totalPnl &&
      piggyTrendLooksLikeDataCorrection(
        prev,
        totalPnl,
        portfolioTotals.pnlEurToday,
        portfolioTotals.todayCovered,
      );

    if (looksLikeCorrection) {
      setPnlTrend(null);
      try {
        window.localStorage.removeItem(PIGGY_TREND_KEY);
      } catch {
        /* localStorage unavailable — non-fatal */
      }
    } else if (prev != null && prev !== totalPnl) {
      const next = { delta: totalPnl - prev, ts: Date.now() };
      setPnlTrend(next);
      try {
        window.localStorage.setItem(PIGGY_TREND_KEY, JSON.stringify(next));
      } catch {
        /* localStorage unavailable — non-fatal */
      }
    }
    prevPnlRef.current = totalPnl;
    try {
      window.localStorage.setItem(PIGGY_BASELINE_KEY, String(totalPnl));
    } catch {
      /* localStorage unavailable — non-fatal */
    }
  }, [totalPnl, noData, metricsReady, portfolioTotals.pnlEurToday, portfolioTotals.todayCovered]);

  const positions = chips;

  const chipRank = useMemo(() => {
    const rows = positions.map((p) => ({
      ticker: p.ticker,
      pnlPct: p.pnlPct,
      pnlEur: p.pnlEur,
      pnlUnavailable: false,
    }));
    return buildPnlRankIndexMap(rows, "total", (r) => r.ticker);
  }, [positions]);

  /** Miglior → peggiore P&L totale (👑 … 🐔). */
  const positionsForChips = useMemo(() => {
    return [...positions]
      .sort((a, b) => {
        const ra = chipRank.rankByKey.get(a.ticker) ?? 999;
        const rb = chipRank.rankByKey.get(b.ticker) ?? 999;
        return ra - rb;
      })
      .slice(0, 6);
  }, [positions, chipRank]);

  const pnl24h = useMemo(
    () => ({
      eur: portfolioTotals.pnlEurToday,
      pct: portfolioTotals.pnlPctToday,
      covered: portfolioTotals.todayCovered,
      total: portfolioTotals.todayTotal,
    }),
    [portfolioTotals],
  );

  const pnlColor = noData
    ? "text-ink-muted"
    : isPos
      ? "text-[rgb(var(--signal-up))]"
      : isNeg
        ? "text-[rgb(var(--signal-down))]"
        : "text-ink";

  const has24h = pnl24h.covered > 0 && pnl24h.pct != null;
  const is24hPos = pnl24h.eur > 0;
  const is24hNeg = pnl24h.eur < 0;
  const priorLegEur = has24h ? piggyBankPriorLegFromEntry(totalPnl, pnl24h.eur) : null;
  const showDayVsTotalNote =
    has24h && piggyBankNeedsDayVsTotalNote(totalPnl, pnl24h.eur);
  const piggyTotalTitle = useMemo(() => {
    if (!metricsReady) {
      return lang === "it"
        ? "Caricamento prezzi e storico P&L…"
        : "Loading prices and P&L history…";
    }
    if (has24h && priorLegEur != null) {
      const todayStr = fmtUsd(pnl24h.eur);
      const priorStr = fmtUsd(priorLegEur);
      if (portfolioTotals.anyHistoryUncertainContamination) {
        return t("dashboard.piggy.priorLegUncertain", { today: todayStr, prior: priorStr });
      }
      if (portfolioTotals.priorLegIsImplicitEstimate) {
        return t("dashboard.piggy.priorLegImplicit", { today: todayStr, prior: priorStr });
      }
      if (showDayVsTotalNote) {
        return t("dashboard.piggy.priorLegVerified", { today: todayStr, prior: priorStr });
      }
    }
    return lang === "it"
      ? "Somma (valore attuale − capitale) su posizioni aperte"
      : "Sum of (current value − capital) on open positions";
  }, [
    metricsReady,
    lang,
    t,
    has24h,
    priorLegEur,
    pnl24h.eur,
    portfolioTotals.anyHistoryUncertainContamination,
    portfolioTotals.priorLegIsImplicitEstimate,
    showDayVsTotalNote,
  ]);
  const pnl24hColor = !has24h
    ? "text-ink-muted"
    : is24hPos
      ? "text-[rgb(var(--signal-up))]"
      : is24hNeg
        ? "text-[rgb(var(--signal-down))]"
        : "text-ink";

  return (
    <div
      className="piggy-bank-bar piggy-bank-bar--compact shrink-0 flex items-center gap-2 px-3 py-1.5 overflow-hidden relative rounded-xl border"
      title={
        lang === "it"
          ? "Salvadanaio portfolio: P&L totale dall'ingresso, variazione 24h, barra 0–40% del target gain, chip per ticker (verde=24h positiva, rosso=24h negativa)"
          : "Portfolio piggy bank: total P&L since entry, 24h move, 0–40% target gain bar, per-ticker chips (green=24h up, red=24h down)"
      }
    >
      {/* Portfolio rank pig (same tiers as P&L: 👑🐷 → 🐔) — clic → tab P&L */}
      <div className="relative select-none shrink-0 flex items-end justify-center min-w-[3rem]">
        {onNavigateToPnl && !noData ? (
          <button
            type="button"
            onClick={onNavigateToPnl}
            className="rounded-lg hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent))]/50 transition-opacity"
            title={
              lang === "it"
                ? "Apri tab P&L in Simulation"
                : "Open P&L tab in Simulation"
            }
            aria-label={
              lang === "it"
                ? "Apri tab P&L in Simulation"
                : "Open P&L tab in Simulation"
            }
          >
            <PortfolioHeroRankIcon gainPct={pnlPct} noData={noData} basePx={40} />
          </button>
        ) : (
          <PortfolioHeroRankIcon gainPct={pnlPct} noData={noData} basePx={40} />
        )}
        {isPos && !noData && (
          <span
            className="absolute -top-1 -right-1 text-sm leading-none"
            style={{ animation: "bounce 2s ease-in-out infinite" }}
          >
            🪙
          </span>
        )}
        {isNeg && !noData && (
          <span className="absolute -top-1 -right-1 text-xs leading-none">💸</span>
        )}
        {has24h && is24hNeg && isPos && !noData && (
          <span
            className="absolute -bottom-0.5 -right-1 text-[10px] leading-none"
            title={lang === "it" ? "Oggi in perdita" : "Down today"}
          >
            📉
          </span>
        )}
      </div>

      {/* P&L totale + 24h — blocco compatto */}
      <div className="shrink-0 min-w-[7.25rem] space-y-0.5">
        <p className="piggy-bank-bar-label text-[7px] uppercase tracking-widest font-semibold leading-none">
          Piggy Bank
        </p>
        <p
          className={`text-base font-bold tabular-nums leading-none ${pnlColor}`}
          title={piggyTotalTitle}
        >
          {noData ? (metricsReady ? "—" : "…") : `${totalPnl >= 0 ? "+" : ""}${fmtUsd(totalPnl)}`}
          {!noData && (
            <span className="text-[10px] font-semibold opacity-90">
              {" "}
              ({totalPnl >= 0 ? "+" : ""}
              {pnlPct.toFixed(1)}%)
            </span>
          )}
          {!noData && pnlTrend && pnlTrend.delta !== 0 ? (
            <span
              key={pnlTrend.ts}
              className={`piggy-refresh-trend inline-block ml-1 text-[11px] font-bold leading-none align-middle ${
                pnlTrend.delta > 0
                  ? "text-[rgb(var(--signal-up))]"
                  : "text-[rgb(var(--signal-down))]"
              }`}
              title={
                lang === "it"
                  ? `${pnlTrend.delta > 0 ? "+" : ""}${fmtUsd(pnlTrend.delta)} dall'ultimo refresh`
                  : `${pnlTrend.delta > 0 ? "+" : ""}${fmtUsd(pnlTrend.delta)} since last refresh`
              }
              aria-label={
                pnlTrend.delta > 0
                  ? lang === "it"
                    ? "Piggy bank in aumento dall'ultimo refresh"
                    : "Piggy bank up since last refresh"
                  : lang === "it"
                    ? "Piggy bank in calo dall'ultimo refresh"
                    : "Piggy bank down since last refresh"
              }
            >
              {pnlTrend.delta > 0 ? "▲" : "▼"}
            </span>
          ) : null}
        </p>
        <p
          className="text-[9px] tabular-nums leading-snug font-medium"
          title={
            pnl24h.covered > 0
              ? lang === "it"
                ? `Var. 24h · ${pnl24h.covered}/${pnl24h.total} ticker`
                : `24h move · ${pnl24h.covered}/${pnl24h.total} tickers`
              : undefined
          }
        >
          <span className="text-ink-muted/80 uppercase text-[7px] tracking-wide">
            {lang === "it" ? "24h " : "24h "}
          </span>
          {has24h ? (
            <span className={pnl24hColor}>
              {pnl24h.eur >= 0 ? "+" : ""}
              {fmtUsd(pnl24h.eur)} ({pnl24h.pct! >= 0 ? "+" : ""}
              {pnl24h.pct!.toFixed(2)}%)
            </span>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
        </p>
      </div>

      {/* Fill bar — stretches to fill the middle */}
      <div className="flex-1 min-w-0 px-2">
        {!metricsReady ? (
          <p className="piggy-bank-bar-meta text-xs text-ink-muted">
            {lang === "it" ? "Caricamento P&L portfolio…" : "Loading portfolio P&L…"}
          </p>
        ) : totalCapital <= 0 ? (
          <p className="piggy-bank-bar-meta text-xs">
            {lang === "it"
              ? "Inserisci capitale in Simulation per riempire il salvadanaio"
              : "Enter capital in Simulation to start filling the piggy bank"}
          </p>
        ) : (
          <>
            <div className="piggy-bank-bar-scale flex justify-between text-[7px] mb-0.5 leading-none">
              <span>0%</span>
              <span className="font-medium">
                {isPos ? "🪙" : isNeg ? "📉" : "●"} {Math.abs(pnlPct).toFixed(1)}% / 40%
              </span>
              <span>+40%</span>
            </div>
            <div className="piggy-bank-bar-track h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-1000 ease-out ${
                  isPos
                    ? "bg-gradient-to-r from-pink-300/80 via-emerald-400/80 to-[rgb(var(--signal-up))]"
                    : "bg-[rgb(var(--signal-down))]/70"
                }`}
                style={{ width: `${fillPct}%` }}
              />
            </div>
          </>
        )}
      </div>

      {/* Salvadanaio opportunità chiuse — bicchiere birra */}
      <ClosedPiggyBankCompact
        display={closedPiggyDisplay}
        onReset={onResetClosedPiggy}
        onOpenDetail={onNavigateToPnl}
        reinvestedEur={reinvestedEur}
        openFromBudgetEur={openFromBudgetEur}
        gainsCashEur={gainsCashEur}
      />

      {/* Per-ticker chips — same engine as Pulse (resolvePositionPnlBreakdown) */}
      {positionsReady && positions.length > 0 && (
        <div className="shrink-0 flex items-center gap-1 flex-wrap max-w-[280px]">
          {positionsForChips.map(({ ticker, key, pnlEur, pnlPct: pp, pnlEur24h, pnlPct24h }) => {
            const chip = portfolioPiggyBankChipDisplay(
              pnlEur,
              pp,
              pnlEur24h,
              pnlPct24h,
              lang,
            );
            const action = resolvePortfolioPositionActionForRow(rowByKey.get(key) ?? null, {
              pnlEur,
              pnlPct: pp,
            });
            const chipTone = piggyChipToneFrom24h(pnlEur24h, pnlPct24h);
            const rankIdx = chipRank.rankByKey.get(ticker);
            const rankVisual = piggyBankChipRankVisual(
              rankIdx ?? null,
              chipRank.total,
              action,
              pp,
            );
            const todayLbl = lang === "it" ? "oggi" : "24h";
            const idioBadge = resolvePiggyChipMoveBadge(pnlPct24h, xbiDayPct);
            const gate = gateStrengthByKey?.get(key) ?? null;
            const gateTint = gate
              ? softBuyGatePiggyTintClass(gate.tier, gate.ticks)
              : "";
            const chipTitle = [
              `${ticker}: ${chip.title}`,
              idioBadge ? (it ? idioBadge.titleIt : idioBadge.titleEn) : null,
              gate ? (it ? gate.summaryIt : gate.summaryEn) : null,
            ]
              .filter(Boolean)
              .join("\n");
            return (
              <span
                key={ticker}
                className={`piggy-bank-chip piggy-bank-chip--${chipTone} ${PORTFOLIO_CHIP_CLS[chipTone]}${gateTint ? ` ${gateTint}` : ""}`}
                title={chipTitle}
              >
                {rankVisual ? <RankAnimalIcon visual={rankVisual} basePx={12} /> : null}
                {gate && gate.ticks > 0 ? (
                  <SoftBuyGateStrengthMarks strength={gate} dense />
                ) : null}
                <ManualEisGainStarOnly ticker={ticker} pnlPct24h={pnlPct24h} />
                {idioBadge ? (
                  <span
                    className="rounded px-0.5 text-[8px] font-bold uppercase tracking-wide bg-amber-500/20 text-amber-900 dark:text-amber-100 border border-amber-500/35"
                    title={it ? idioBadge.titleIt : idioBadge.titleEn}
                  >
                    {it ? idioBadge.labelIt : idioBadge.labelEn}
                  </span>
                ) : null}
                <span className="text-[10px] leading-snug">
                  <span className="font-bold">{ticker}</span>{" "}
                  <span>{chip.mainUsd}</span>
                  {chip.dailySuffixUsd ? (
                    <span className="opacity-75 font-normal text-[9px]">
                      {" "}
                      · {todayLbl} {chip.dailySuffixUsd}
                    </span>
                  ) : null}
                </span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function HeroKpi({
  label,
  value,
  sub,
  accent,
  title,
  exportAuditLabel,
  onExportAudit,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "up" | "down" | "warn" | "accent";
  title?: string;
  exportAuditLabel?: string;
  onExportAudit?: () => void;
}) {
  const lineColor =
    accent === "up"
      ? "rgb(var(--signal-up))"
      : accent === "down"
        ? "rgb(var(--signal-down))"
        : accent === "warn"
          ? "rgb(var(--warn))"
          : "rgb(var(--accent))";

  const valueColor =
    accent === "up"
      ? "text-[rgb(var(--signal-up))]"
      : accent === "down"
        ? "text-[rgb(var(--signal-down))]"
        : accent === "warn"
          ? "text-[rgb(var(--warn))]"
          : "text-ink";

  return (
    <div
      className="flex-1 card px-4 py-3 relative overflow-hidden min-w-0"
      title={title}
    >
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: lineColor }}
      />
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted/70 truncate">
        {label}
      </p>
      <p className={`text-xl font-bold tabular-nums mt-0.5 leading-tight ${valueColor}`}>
        {value}
      </p>
      {sub && <p className="text-[11px] text-ink-muted mt-0.5">{sub}</p>}
      {onExportAudit && exportAuditLabel ? (
        <button
          type="button"
          className="mt-1 text-[10px] font-semibold text-[rgb(var(--accent))] hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            onExportAudit();
          }}
        >
          {exportAuditLabel}
        </button>
      ) : null}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────

export function MainDashboardView({
  simTable,
  simLoading,
  secK8Loading: _secK8Loading,
  onScreen: _onScreen,
  onOpenSecK8: _onOpenSecK8,
  onReload,
  onReloadSimulation,
  onNavigateToSimulationPnl,
  onOpenSimulationRow,
  onOpenSimulationSheet,
  onOpenSimulationWorkspace,
  onOpen24hAssessment,
  onRegisterBuy,
  onSellPosition,
  onOpenPredictionCharts: _onOpenPredictionCharts,
  onOpenCatalystFeed: _onOpenCatalystFeed,
  onOpenClinicalFeed: _onOpenClinicalFeed,
  onOpenSupernovaTab,
  sharedChartBundle = null,
  sharedLossRiskCatalog = null,
  sharedLossRiskByRowKey = null,
}: {
  simTable: SheetTable | null;
  simLoading: boolean;
  secK8Table: SheetTable | null;
  secK8Loading: boolean;
  onScreen: (s: AppScreen) => void;
  onOpenSecK8?: (ticker: string) => void;
  /** Full local reload of every snapshot used by the dashboard. */
  onReload?: () => void | Promise<void>;
  /** Reload Simulation snapshot only (what-if panel after live signals). */
  onReloadSimulation?: () => void | Promise<SheetTable | null | undefined>;
  onNavigateToSimulationPnl?: () => void;
  onOpenSimulationRow?: (focus: { ticker: string; cd?: string }) => void;
  onOpenSimulationSheet?: (focus: {
    ticker: string;
    cd?: string;
    action?: "buy" | "sell";
  }) => void;
  /** Open Simulation workspace (sheet Buy/Sell) — soft REC cutoff ops. */
  onOpenSimulationWorkspace?: (focus?: {
    ticker?: string;
    action?: "buy" | "sell";
    cd?: string;
  }) => void;
  onOpen24hAssessment?: (focus: {
    ticker: string;
    cd?: string;
    rowKey?: string;
  }) => void;
  onRegisterBuy?: import("../hooks/useInvestSimInputs").PortfolioRegisterBuyHandler;
  onSellPosition?: import("./PortfolioExitButton").PortfolioSellHandler;
  onOpenPredictionCharts?: (focus: { seriesKey: string | null; ticker: string }) => void;
  onOpenCatalystFeed?: () => void;
  onOpenClinicalFeed?: (ticker: string) => void;
  onOpenSupernovaTab?: (ticker: string) => void;
  /** Chart bundle from App — avoids duplicate loadSimulationChartsBundle on dashboard. */
  sharedChartBundle?: ChartBundle | null;
  /** Shared Risk v2 catalog from App (single build for Home + sim-loop Soft SELL). */
  sharedLossRiskCatalog?: LossRiskCatalog | null;
  sharedLossRiskByRowKey?: Map<string, LossRiskEntry> | null;
}) {
  const simRows = simTable?.rows ?? [];

  const t = useT();
  const { lang } = useLang();
  const { dataUpdatedAt } = useRefreshStatus();
  const [dashboardReloadToken, setDashboardReloadToken] = useState(0);
  /** Yahoo prior-session % — Soft BUY / Cutoff growth streak (↑≥2d). */
  const [priorSessionPctByTicker, setPriorSessionPctByTicker] = useState<
    Map<string, number>
  >(() => new Map());
  const [cdHorizonPublishRev, setCdHorizonPublishRev] = useState(0);
  const [dashboardRefreshing, setDashboardRefreshing] = useState(false);
  const [refreshPhaseLabel, setRefreshPhaseLabel] = useState<string | null>(null);
  const [livePricesBackground, setLivePricesBackground] = useState(false);
  const [mobilePublishContext, setMobilePublishContext] = useState<{
    autoRegSnap: RegulatoryRiskSnapshot | null;
    mcsDoc: MarketContextSnapshotDoc | null;
  }>({ autoRegSnap: null, mcsDoc: null });
  const [gainStarLedgerVersion, setGainStarLedgerVersion] = useState(0);
  const {
    records: clinicalPreCdRecordsMerged,
    reload: reloadClinicalPreCd,
  } = useClinicalPreCdRecords();
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [recStats, setRecStats] = useState({ total: 0, newCount: 0, keySig: "" });
  const recModalAckSigRef = useRef("");
  const inputs = useInvestSimInputs(simTable, dashboardReloadToken);
  const { history: portfolioHistory, historyReady } = useInvestSimPortfolioHistory(
    dashboardReloadToken,
  );
  const portfolioInputsReady = useDashboardPortfolioMetricsReady(
    simTable,
    simLoading,
    dashboardReloadToken,
  );
  const portfolioMetricsReady = portfolioInputsReady && historyReady;

  const [decisionSimState, setDecisionSimState] = useState(() => loadDecisionSimState());
  const [adviceFeedback, setAdviceFeedback] = useState(() =>
    typeof window !== "undefined" ? loadAdviceFeedback() : null,
  );
  useEffect(() => {
    const onSimChange = () => setDecisionSimState(loadDecisionSimState());
    window.addEventListener(DECISION_SIM_CHANGED_EVENT, onSimChange);
    return () => window.removeEventListener(DECISION_SIM_CHANGED_EVENT, onSimChange);
  }, []);

  useEffect(() => {
    const onFeedbackChange = () => setAdviceFeedback(loadAdviceFeedback());
    window.addEventListener(ADVICE_FEEDBACK_CHANGED_EVENT, onFeedbackChange);
    return () => window.removeEventListener(ADVICE_FEEDBACK_CHANGED_EVENT, onFeedbackChange);
  }, []);

  const [chartBundle, setChartBundle] = useState<ChartBundle | null>(sharedChartBundle);
  const [eisState, setEisState] = useState<Awaited<ReturnType<typeof loadEisSuperScoreState>> | null>(
    null,
  );
  const polygonOverview = useCdPatternPolygonOverview();
  const [refCurves, setRefCurves] = useState<
    Partial<Record<SdsRoiProfileId, (number | null)[]>>
  >({});
  const [sdsGateTick, setSdsGateTick] = useState(0);
  const [sdsRowsForMig, setSdsRowsForMig] = useState<SdsRow[] | null>(null);
  const readoutDailyStore = useWhatIfReadoutDailySnapshot();

  useEffect(() => {
    if (sharedChartBundle) setChartBundle(sharedChartBundle);
  }, [sharedChartBundle]);

  /** SDS, EIS, ref curves — riletti ad ogni Refresh; charts solo se non già in App. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const needCharts = !sharedChartBundle || dashboardReloadToken > 0;
      const [chartsRes, sdsDoc, eis, curves] = await Promise.all([
        needCharts ? loadSimulationChartsBundle() : Promise.resolve({ bundle: sharedChartBundle! }),
        readLocalSdsSnapshot(),
        loadEisSuperScoreState(),
        loadSdsReferenceCurves(),
      ]);
      if (cancelled) return;
      setChartBundle(chartsRes.bundle);
      setCachedSdsForTopOpps(buildSdsByTicker(sdsDoc?.rows));
      setSdsRowsForMig(sdsDoc?.rows ?? null);
      setEisState(eis);
      setRefCurves(curves.refs);
      if (dashboardReloadToken > 0) setSdsGateTick((n) => n + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [dashboardReloadToken, sharedChartBundle]);

  const portfolioRows = useMemo(
    () => simRows.filter((r) => rowHasActivePortfolio(r, inputs)),
    [simRows, inputs],
  );

  useEffect(() => {
    const unsubTopOpps = subscribeTopOpps(() => {});
    const unsubTop2 = subscribeTop2BuySell(() => {});
    return () => {
      unsubTopOpps();
      unsubTop2();
    };
  }, []);

  const sdsByTicker = useMemo(() => buildSdsByTicker(sdsRowsForMig), [sdsRowsForMig]);
  const migSolidityByKey = useMemo(
    () => buildMigSolidityByKey(simTable, chartBundle, sdsRowsForMig),
    [simTable, chartBundle, sdsRowsForMig],
  );

  const readoutSnapshotCtx = useMemo(
    () =>
      buildWhatIfCrownReadoutContext({
        sdsRows: sdsRowsForMig,
        eisSuperScoreState: eisState,
        simTable,
        chartBundle,
        inputs,
      }),
    [sdsRowsForMig, eisState, simTable, chartBundle, inputs],
  );

  useEffect(() => {
    void hydrateWhatIfReadoutDailySnapshot();
  }, []);

  useEffect(() => {
    if (!simTable?.rows?.length || !sdsRowsForMig?.length) return;
    maybeSnapshotUniverseReadouts({
      simTable,
      inputs,
      ctx: readoutSnapshotCtx,
    });
  }, [simTable, sdsRowsForMig, readoutSnapshotCtx, inputs]);

  const probOptionsForPublish = useMemo((): LossAnalysisProbOptions | null => {
    if (!simTable?.rows?.length) return null;
    return {
      sdsRows: sdsRowsForMig,
      migSolidityByKey,
      eisSuperScoreState: eisState,
      polygonOverview,
      lightweightPolygon: true,
      mergedInputs: inputs,
    };
  }, [simTable, sdsRowsForMig, migSolidityByKey, eisState, polygonOverview, inputs]);

  const lossRiskCatalog = sharedLossRiskCatalog ?? EMPTY_LOSS_RISK_CATALOG;
  const catalogByRowKey = sharedLossRiskByRowKey ?? EMPTY_LOSS_RISK_BY_ROW;

  const langCode = lang === "it" ? "it" : "en";

  const opportunityRows = useMemo(
    () => filterOffPortfolioHotZoneSimRows(simRows, inputs),
    [simRows, inputs],
  );

  const top2ChartPointsByKey = useMemo(() => {
    const m = new Map<string, ChartPoint[]>();
    if (!chartBundle) return m;
    for (const [key, series] of Object.entries(chartBundle.series)) {
      if (series.points?.length) m.set(key, series.points);
    }
    return m;
  }, [chartBundle]);

  const dashboardTopCapital = useMemo(() => {
    const pref = loadUiPrefsLocal().topCapital;
    if (pref != null && Number.isFinite(pref) && pref > 0) return pref;
    let sum = 0;
    for (const v of Object.values(inputs)) {
      if (v.capital > 0) sum += v.capital;
    }
    return sum > 0 ? sum : 5000;
  }, [inputs]);

  /** Portfolio investment budget (casella Portfolio) — budget-first open attribution. */
  const portfolioBudgetEur = useMemo(() => {
    const pref = loadUiPrefsLocal();
    const v = pref.topCapitalPortfolio ?? pref.topCapital;
    return v != null && Number.isFinite(v) && v > 0 ? v : 50_000;
  }, [inputs, dashboardReloadToken]);

  const sharedSynthAlloc = useSimLoopSynthAllocation({
    simTable,
    sdsRows: sdsRowsForMig,
    investInputs: inputs,
    pointsBySeriesKey: top2ChartPointsByKey,
    totalCapitalEur: dashboardTopCapital,
    enabled: Boolean(simTable?.rows?.length) && dashboardTopCapital > 0,
  });

  const sharedMonitorRows = useMemo(() => {
    if (!simTable?.rows?.length) return [];
    return buildSuggestionMonitorRows({
      simTable,
      inputs,
      pointsBySeriesKey: top2ChartPointsByKey,
      lang: langCode,
      probOptions: probOptionsForPublish,
      paperPortfolio: decisionSimState.paperPortfolio,
      adviceFeedback,
      synthAlloc: sharedSynthAlloc,
      history: portfolioHistory,
      lossRiskCatalog,
      catalogByRowKey,
      autoRegSnap: mobilePublishContext.autoRegSnap,
    });
  }, [
    simTable,
    inputs,
    top2ChartPointsByKey,
    langCode,
    probOptionsForPublish,
    decisionSimState.paperPortfolio,
    adviceFeedback,
    sharedSynthAlloc,
    portfolioHistory,
    lossRiskCatalog,
    catalogByRowKey,
    mobilePublishContext.autoRegSnap,
  ]);

  const closedLedger = useMemo(
    () => buildPortfolioDailyPnlLedger(simTable, inputs, portfolioHistory),
    [simTable, inputs, portfolioHistory],
  );
  const { display: closedPiggyDisplay, reset: resetClosedPiggy } =
    useClosedPiggyBank(closedLedger, inputs);

  /**
   * Visit baseline frozen at dashboard enter. Re-reading localStorage on each
   * price tick zeroes Δ visit after alt-tab (visibility save overwrites storage).
   * `undefined` = not captured yet; `null` = first visit / discarded stale.
   */
  const [visitBaseline, setVisitBaseline] = useState<
    DashboardVisitSnapshot | null | undefined
  >(undefined);
  const visitBaselineCapturedRef = useRef(false);

  useEffect(() => {
    if (!portfolioMetricsReady || simLoading || !simTable?.rows?.length) return;
    if (visitBaselineCapturedRef.current) return;
    const totals = aggregateOpenPortfolioPnl(simTable, inputs, portfolioHistory);
    // Prefer tab session freeze — Strict Mode remount used to re-read a leave
    // snapshot just written with live MTM and zero Δ visit for the whole visit.
    const sessionFrozen = loadSessionVisitBaseline();
    let baseline: DashboardVisitSnapshot | null = sessionFrozen;
    if (!baseline) {
      const prior = loadDashboardVisitSnapshot();
      const usablePrior =
        prior &&
        !visitSnapshotLooksLikeSameSessionPoison(prior, totals.pnlEur)
          ? prior
          : null;
      baseline = captureDashboardVisitBaseline(usablePrior, totals);
      if (prior && !usablePrior) {
        // Poisoned same-session leave — drop it so next real leave can rewrite.
        clearDashboardVisitSnapshot();
      } else if (prior && !baseline) {
        clearDashboardVisitSnapshot();
        try {
          window.localStorage.removeItem("dashboard.piggy.lastPnlEur");
          window.localStorage.removeItem("dashboard.piggy.lastTrend");
        } catch {
          /* non-fatal */
        }
      }
      if (!baseline) {
        // No usable leave snapshot — implied prior close (live − 24h) so Δ visit
        // shows up/down for the session instead of locking +€0 after first paint.
        baseline = buildSyntheticDayVisitBaseline({
          simTable,
          inputs,
          history: portfolioHistory,
          migByKey: migSolidityByKey,
        });
      }
      saveSessionVisitBaseline(baseline);
    }
    visitBaselineCapturedRef.current = true;
    setVisitBaseline(baseline);
  }, [
    portfolioMetricsReady,
    simLoading,
    simTable,
    inputs,
    portfolioHistory,
    migSolidityByKey,
  ]);

  const dashboardPulseData = useMemo(
    () =>
      buildDashboardPulseData({
        simTable,
        inputs,
        history: portfolioHistory,
        chartPointsByKey: top2ChartPointsByKey,
        sdsByTicker,
        migByKey: migSolidityByKey,
        /** Hold null until freeze — never live-reload storage mid-visit. */
        priorSnapshot: visitBaseline === undefined ? null : visitBaseline,
        lang,
        closedPiggyDisplay,
        startingCapitalEur: portfolioBudgetEur,
      }),
    [
      simTable,
      inputs,
      portfolioHistory,
      top2ChartPointsByKey,
      sdsByTicker,
      migSolidityByKey,
      visitBaseline,
      lang,
      closedPiggyDisplay,
      portfolioBudgetEur,
    ],
  );

  // Prior Nasdaq session returns (Yahoo 1h) — only open-book + near-CD tickers.
  // Full-universe fetch (80 names, up to 90s) was freezing Soft BUY + snapshot publish.
  useEffect(() => {
    if (!simTable?.rows?.length) {
      setPriorSessionPctByTicker(new Map());
      return;
    }
    const openTickers = new Set(
      portfolioRows
        .map((r) => String(r.Ticker ?? "").trim().toUpperCase())
        .filter((tk) => isValidMarketTicker(tk)),
    );
    const nearCd: string[] = [];
    for (const r of simTable.rows) {
      const tk = String(r.Ticker ?? "").trim().toUpperCase();
      if (!isValidMarketTicker(tk) || openTickers.has(tk)) continue;
      const d = daysToCdFromSimRow(r);
      if (d != null && d >= 0 && d <= 90) nearCd.push(tk);
    }
    const tickers = [...openTickers, ...nearCd].slice(0, 40);
    let cancelled = false;
    const run = () => {
      void (async () => {
        try {
          const payload = await fetchIntraday1h(tickers);
          if (cancelled) return;
          setPriorSessionPctByTicker(buildPriorSessionPctByTicker(payload));
        } catch {
          if (!cancelled) setPriorSessionPctByTicker(new Map());
        }
      })();
    };
    // Defer past first paint / Pulse layout.
    let idleHandle: number | null = null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      idleHandle = w.requestIdleCallback(run, { timeout: 4_000 });
    } else {
      timeoutHandle = window.setTimeout(run, 1_500);
    }
    return () => {
      cancelled = true;
      if (idleHandle != null && typeof w.cancelIdleCallback === "function") {
        w.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle != null) window.clearTimeout(timeoutHandle);
    };
  }, [simTable, portfolioRows, dashboardReloadToken]);

  /**
   * Single operative arbiter (Soft/Urgent enhance + history) — shared by
   * Pulse OPEN POSITIONS Rec and Home Cutoff BUY/SELL boxes.
   */
  const operationalRec = useMemo(() => {
    if (!simTable?.rows?.length) return null;
    return buildOperationalRecResult({
      simTable,
      inputs,
      pointsBySeriesKey: top2ChartPointsByKey,
      chartBundle,
      history: portfolioHistory,
      lang: langCode,
      sdsRows: sdsRowsForMig,
      probOptions: probOptionsForPublish,
      lossRiskCatalog,
      catalogByRowKey,
      autoRegSnap: mobilePublishContext.autoRegSnap,
      priorSessionPctByTicker,
    });
  }, [
    simTable,
    inputs,
    top2ChartPointsByKey,
    chartBundle,
    portfolioHistory,
    langCode,
    sdsRowsForMig,
    probOptionsForPublish,
    lossRiskCatalog,
    catalogByRowKey,
    mobilePublishContext.autoRegSnap,
    priorSessionPctByTicker,
  ]);

  const simRowByKey = useMemo(
    () => buildSimRowByKeyMap(simTable?.rows ?? []),
    [simTable?.rows],
  );

  const earlyPeakMinByKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of operationalRec?.buys ?? []) {
      if (
        b.isEarlyPeak &&
        b.buyAtMinTargetUsd != null &&
        Number.isFinite(b.buyAtMinTargetUsd) &&
        b.buyAtMinTargetUsd > 0
      ) {
        m.set(b.key, b.buyAtMinTargetUsd);
      }
    }
    return m;
  }, [operationalRec?.buys]);

  const [earlyPeakMinTargets, setEarlyPeakMinTargets] = useState<
    Map<string, EarlyPeakBuyMinTarget>
  >(() => new Map());

  useEffect(() => {
    if (!operationalRec) return;
    const active: EarlyPeakBuyMinTarget[] = [];
    for (const b of operationalRec.buys) {
      if (
        !b.isEarlyPeak ||
        b.buyAtMinTargetUsd == null ||
        !(b.buyAtMinTargetUsd > 0)
      ) {
        continue;
      }
      const simRow = simRowByKey.get(b.key) ?? null;
      const dayRaw = simRow ? simRow["Var. Giorn. %"] : null;
      const dayPct =
        typeof dayRaw === "number" && Number.isFinite(dayRaw)
          ? dayRaw
          : typeof dayRaw === "string"
            ? Number(String(dayRaw).replace(/,/g, ".").replace(/%/g, ""))
            : null;
      active.push({
        key: b.key,
        ticker: b.ticker,
        weekMinPriceUsd: b.weekMinPriceUsd ?? b.buyAtMinTargetUsd,
        buyAtMinTargetUsd: b.buyAtMinTargetUsd,
        signalDayPct: Number.isFinite(dayPct!) ? dayPct : null,
        setAtIso: new Date().toISOString(),
      });
    }
    setEarlyPeakMinTargets(syncEarlyPeakMinTargets(active));
  }, [operationalRec, simRowByKey]);

  // Suggested action per key — Pulse Rec column (= Cutoff operative lists).
  const pulseRecommendationByKey = useMemo(() => {
    const map = new Map<string, "buy" | "sell" | "hold" | "review" | "none">();
    const byTicker = new Map<string, "buy" | "sell" | "hold" | "review" | "none">();

    // Prefer full operational enhance (history + risk/reg + G2 prior session).
    // Open-book BUY → HOLD chip (same as Decision Chart / Actions).
    if (operationalRec) {
      const openKeys = new Set(dashboardPulseData.portfolioRows.map((pr) => pr.key));
      for (const [key, action] of operationalRec.byKey) {
        const display =
          action === "buy" && openKeys.has(key) ? ("hold" as const) : action;
        map.set(key, display);
        const itemTicker = key.split("|")[0]?.trim().toUpperCase();
        if (itemTicker) byTicker.set(itemTicker, display);
      }
    }

    // Fallback: suggestion-monitor rows (synth bridge) only when op map misses.
    for (const row of sharedMonitorRows) {
      if (!row.key || !row.suggestedAction) continue;
      if (!map.has(row.key)) map.set(row.key, row.suggestedAction);
      const tk = String(row.ticker ?? "")
        .trim()
        .toUpperCase();
      if (tk && !byTicker.has(tk)) byTicker.set(tk, row.suggestedAction);
    }

    for (const pr of dashboardPulseData.portfolioRows) {
      const existing = map.get(pr.key);
      if (existing && existing !== "none") continue;
      const viaTicker = byTicker.get(pr.ticker.trim().toUpperCase());
      if (viaTicker && viaTicker !== "none") {
        map.set(pr.key, viaTicker);
      } else if (pr.gainPlanRow.capital > 0 && (!existing || existing === "none")) {
        map.set(pr.key, "hold");
      }
    }
    return map;
  }, [operationalRec, sharedMonitorRows, dashboardPulseData.portfolioRows]);

  /** Index scores for Home breakeven under-curve Soft BUY/SELL fill. */
  const homeBreakevenLogicPositions = useMemo(() => {
    const autoReg = mobilePublishContext.autoRegSnap;
    const simByKey = simTable?.rows?.length
      ? buildSimRowByKeyMap(simTable.rows)
      : null;
    const out: BreakevenLogicPosition[] = [];
    for (const row of sharedMonitorRows) {
      if (!row.key || !row.hasPosition) continue;
      const lr =
        lookupLossRiskByRowKey(catalogByRowKey, row.key) ??
        lookupLossRisk(lossRiskCatalog, row.ticker);
      const simRow = simByKey?.get(row.key) ?? null;
      const regSigned = resolveRegSignedScoreForTicker(
        row.ticker,
        simRow,
        autoReg,
      );
      const entry = inputs[row.key];
      const capital =
        entry && Number.isFinite(entry.capital) && (entry.capital ?? 0) > 0
          ? Number(entry.capital)
          : 0;
      out.push({
        key: row.key,
        ticker: row.ticker,
        capital,
        pplan: row.probPct ?? null,
        sds: row.sdsScore ?? null,
        pcont: resolveDisplayPContinuation(simRow),
        pnlPct: row.pnlPct ?? null,
        riskV2: lr?.riskScore ?? null,
        regRisk: regRiskFromSignedScore(regSigned),
      });
    }
    return out;
  }, [
    sharedMonitorRows,
    catalogByRowKey,
    lossRiskCatalog,
    mobilePublishContext.autoRegSnap,
    simTable,
    inputs,
  ]);

  const persistVisitRef = useRef(() => {});
  persistVisitRef.current = () => {
    if (!portfolioMetricsReady || simLoading || !simTable?.rows?.length) return;
    saveDashboardVisitSnapshot(
      buildDashboardVisitSnapshotFromState({
        simTable,
        inputs,
        history: portfolioHistory,
        migByKey: migSolidityByKey,
      }),
    );
  };

  useEffect(() => {
    const persistVisit = () => persistVisitRef.current();
    /**
     * Do NOT persist on visibilitychange (alt-tab). That used to overwrite the
     * previous-visit leave snapshot with live MTM mid-session, so the next
     * enter saw prior ≈ live → Δ visit all "—" / €0.
     * Real leave: tab close / pagehide / navigate away from Home.
     */
    /** Skip Strict Mode's synthetic unmount so we don't wipe the enter baseline. */
    let persistOnUnmount = false;
    const arm = requestAnimationFrame(() => {
      persistOnUnmount = true;
    });
    window.addEventListener("beforeunload", persistVisit);
    // Electron / PWA often skip beforeunload — pagehide is the reliable leave hook.
    window.addEventListener("pagehide", persistVisit);
    return () => {
      cancelAnimationFrame(arm);
      window.removeEventListener("beforeunload", persistVisit);
      window.removeEventListener("pagehide", persistVisit);
      // Leaving Dashboard (navigate away) — next enter compares against this.
      if (persistOnUnmount) persistVisit();
    };
  }, []);

  useEffect(() => {
    if (recStats.newCount <= 0) return;
    if (recStats.keySig === recModalAckSigRef.current) return;
    setRecModalOpen(true);
  }, [recStats.newCount, recStats.keySig]);

  const handleRecModalClose = useCallback(() => {
    recModalAckSigRef.current = recStats.keySig;
    setRecModalOpen(false);
  }, [recStats.keySig]);

  useEffect(() => {
    if (simLoading || !simTable?.rows?.length) return;
    // Opening/refreshing the Dashboard is the recompute action the staleness
    // alert points users to — force the store timestamp so the age resets even
    // when the recomputed picks are identical to the stored ones.
    publishDashboardRecommendationsFromSimulation(simTable, inputs, top2ChartPointsByKey, {
      forceTimestamp: true,
    });
  }, [simTable, inputs, simLoading, top2ChartPointsByKey, sdsGateTick]);

  const feedScopeTickers = useMemo(() => {
    const s = new Set<string>();
    for (const r of portfolioRows) {
      const tk = tickerFromRow(r);
      if (tk && !tk.includes("TOTALE")) s.add(tk);
    }
    return s;
  }, [portfolioRows]);

  const feedTickerMeta = useMemo(() => {
    const map = new Map<string, DashboardAiFeedTickerMeta>();
    for (const r of portfolioRows) {
      const tk = tickerFromRow(r).trim().toUpperCase();
      if (!tk || tk.includes("TOTALE")) continue;
      map.set(tk, {
        inPortfolio: true,
        daysToCd: daysToCdFromSimRow(r),
      });
    }
    return map;
  }, [portfolioRows]);

  const portfolioMetrics = useMemo(() => {
    const totals = aggregateOpenPortfolioPnl(simTable, inputs, portfolioHistory);
    return { cap: totals.capital, pnl: totals.pnlEur };
  }, [simTable, inputs, portfolioHistory]);

  const totalCapital = portfolioMetrics.cap;
  const openPortfolioMtm = portfolioMetrics.pnl;

  const nextCatalyst = useMemo(() => {
    let best: { company: string; ticker: string; date: string; days: number } | null = null;
    for (const r of portfolioRows) {
      const date = String(r["Completion Date"] ?? "").trim();
      const days = daysFromToday(date);
      if (days == null || days < 0) continue;
      if (!best || days < best.days) {
        best = {
          company: companyNameFromSimRow(r),
          ticker: tickerFromRow(r),
          date,
          days,
        };
      }
    }
    return best;
  }, [portfolioRows]);

  const buyEfficiencyKpi = useMemo(() => {
    const kpi = buildDashboardBuyEfficiency({
      simTable,
      inputs,
      history: portfolioHistory,
      lang: langCode,
    });
    return dashboardBuyEfficiencyDisplay(kpi, langCode);
  }, [simTable, inputs, portfolioHistory, langCode]);

  const sellEfficiencyKpi = useMemo(() => {
    const kpi = buildDashboardSellEfficiency({
      simTable,
      inputs,
      lang: langCode,
    });
    return dashboardSellEfficiencyDisplay(kpi, langCode);
  }, [simTable, inputs, langCode]);

  const {
    feed: aiFeedTop,
    recentCount: aiFeedRecentCount,
    reload: reloadAiFeed,
  } = useDashboardAiFeed(feedScopeTickers, feedTickerMeta);

  const handleDashboardRefresh = useCallback(async () => {
    setDashboardRefreshing(true);
    setRefreshPhaseLabel(lang === "it" ? "Foglio…" : "Sheet…");
    const reloadSim = () =>
      onReloadSimulation
        ? Promise.resolve(onReloadSimulation()).then(() => undefined)
        : Promise.resolve(onReload?.()).then(() => undefined);
    try {
      // Fast path: re-read Simulation (+ AI feed) so the button unlocks quickly.
      // Previously we awaited Yahoo live-signals (up to 90s) THEN reloaded every
      // sheet (clinical/SEC/accuracy) — Refresh felt stuck and janked the page.
      await Promise.all([reloadSim(), reloadAiFeed()]);
      if (simTable?.rows?.length) {
        publishDashboardRecommendationsFromSimulation(
          simTable,
          inputs,
          top2ChartPointsByKey,
          { forceTimestamp: true },
        );
      }
      setDashboardReloadToken((n) => n + 1);
      setSdsGateTick((n) => n + 1);
    } finally {
      setDashboardRefreshing(false);
      setRefreshPhaseLabel(null);
    }

    // Background: force Yahoo prices, then pull Simulation again (same-day MTM).
    setLivePricesBackground(true);
    void (async () => {
      try {
        const live = await runWhatIfLiveSignalsForPanel({
          cdHorizon: 90,
          timeoutMs: 60_000,
        });
        if (!live.ok) {
          if (live.message) {
            console.warn("[dashboard refresh] live signals:", live.message);
          }
          return;
        }
        await reloadSim();
        setDashboardReloadToken((n) => n + 1);
      } finally {
        setLivePricesBackground(false);
      }
    })();
  }, [
    onReload,
    onReloadSimulation,
    reloadAiFeed,
    simTable,
    inputs,
    top2ChartPointsByKey,
    lang,
  ]);

  /** What-if scan table: live signals → Simulation sheet → book hydrate. */
  const handleWhatIfPanelRefresh = useCallback(
    async (opts?: {
      onPhase?: (phase: WhatIfPanelRefreshPhase) => void;
    }): Promise<{ warning?: string } | void> => {
      const live = await runWhatIfLiveSignalsForPanel({
        cdHorizon: 90,
        onPhase: opts?.onPhase,
      });
      opts?.onPhase?.("sheet");
      if (onReloadSimulation) {
        await Promise.resolve(onReloadSimulation());
      } else {
        await Promise.resolve(onReload?.());
      }
      opts?.onPhase?.("book");
      setDashboardReloadToken((n) => n + 1);
      if (!live.ok && live.message) {
        return { warning: live.message };
      }
    },
    [onReloadSimulation, onReload],
  );

  useEffect(() => {
    const onHorizon = () => setCdHorizonPublishRev((n) => n + 1);
    window.addEventListener("supernova-cd-horizon-changed", onHorizon);
    return () => window.removeEventListener("supernova-cd-horizon-changed", onHorizon);
  }, []);

  // Volatile visit Δ — read at publish time; don't re-queue on every MTM tick.
  const visitBaselinePublishRef = useRef(visitBaseline);
  visitBaselinePublishRef.current = visitBaseline;

  useEffect(() => {
    if (simLoading || !simTable?.rows?.length) return;
    const timer = window.setTimeout(() => {
      const vb = visitBaselinePublishRef.current;
      scheduleMobileDashboardSnapshotPublish(
        buildMobileDashboardSnapshot({
          simTable,
          inputs,
          history: portfolioHistory,
          chartBundle,
          probOptions: probOptionsForPublish,
          simTableVersion: null,
          portfolioRows,
          opportunityRows,
          totalCapital,
          aiFeed: aiFeedTop,
          aiFeedRecentCount,
          lang: langCode,
          refCurves,
          autoRegSnap: mobilePublishContext.autoRegSnap,
          mcsDoc: mobilePublishContext.mcsDoc,
          clinicalPreCdRecords: clinicalPreCdRecordsMerged,
          lossRiskCatalog,
          catalogByRowKey,
          paperPortfolio: decisionSimState.paperPortfolio,
          adviceFeedback,
          priorSessionPctByTicker,
          operationalRec,
          priorVisitSnapshot: vb === undefined ? null : vb,
        }),
      );
    }, 1_200);
    return () => window.clearTimeout(timer);
  }, [
    simLoading,
    simTable,
    inputs,
    portfolioHistory,
    chartBundle,
    probOptionsForPublish,
    portfolioRows,
    opportunityRows,
    totalCapital,
    aiFeedTop,
    aiFeedRecentCount,
    langCode,
    refCurves,
    mobilePublishContext,
    clinicalPreCdRecordsMerged,
    gainStarLedgerVersion,
    lossRiskCatalog,
    catalogByRowKey,
    cdHorizonPublishRev,
    decisionSimState.paperPortfolio,
    adviceFeedback,
    priorSessionPctByTicker,
    operationalRec,
  ]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchRegulatoryRiskSnapshot().catch(() => null),
      loadMarketContextSnapshot().catch(() => null),
    ]).then(([autoRegSnap, mcsDoc]) => {
      if (!cancelled) {
        setMobilePublishContext({
          autoRegSnap,
          mcsDoc,
        });
      }
    });
    // Force clinical / Global EIS snapshot pull on every dashboard reload.
    void reloadClinicalPreCd();
    return () => {
      cancelled = true;
    };
  }, [dashboardReloadToken, reloadClinicalPreCd]);

  useEffect(() => {
    const onGainStarsChanged = () => setGainStarLedgerVersion((v) => v + 1);
    window.addEventListener(GAIN_STAR_LEDGER_CHANGED_EVENT, onGainStarsChanged);
    return () => window.removeEventListener(GAIN_STAR_LEDGER_CHANGED_EVENT, onGainStarsChanged);
  }, []);

  return (
    <div className="sim-harmonize dashboard-home-page flex flex-col gap-3 pr-1 w-full shrink-0 pb-2">

      {/* Refresh toolbar */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div>
            <h2 className="text-base font-semibold">Dashboard</h2>
            <p className="text-[11px] text-ink-muted">
              Pulse · Piggy Bank · Portfolio · catalyst timeline
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-0.5 shrink-0">
          <RefreshControls
            onRefresh={handleDashboardRefresh}
            loading={dashboardRefreshing}
            loadingLabel={refreshPhaseLabel ?? (lang === "it" ? "Aggiorno…" : "Updating…")}
            tooltip={t("refresh.page.dashboard.tooltip")}
            dataUpdatedAt={dataUpdatedAt}
            extraInfo={
              simTable
                ? `${(simTable.rows ?? []).length} Simulation rows`
                : undefined
            }
          />
          {livePricesBackground ? (
            <span className="text-[10px] text-ink-muted/80 tabular-nums">
              {lang === "it" ? "Prezzi Yahoo in corso…" : "Yahoo prices running…"}
            </span>
          ) : null}
        </div>
      </div>

      {/* Hero KPI strip */}
      <div className="flex gap-2 shrink-0 flex-wrap">
        <WhatIfForwardAnalysisCollectPanel
          store={readoutDailyStore}
          it={lang === "it"}
          variant="compact"
        />
        <HeroKpi
          label={lang === "it" ? "Portafoglio / Opp." : "Portfolio / Opp."}
          value={`${portfolioRows.length} / ${opportunityRows.length}`}
          sub={
            lang === "it"
              ? `investiti · CD ≤${SIM_HOT_ZONE_DAYS}g fuori portafoglio`
              : `invested · off-portfolio CD ≤${SIM_HOT_ZONE_DAYS}d`
          }
        />
        <HeroKpi
          label={lang === "it" ? "Capitale investito" : "Invested capital"}
          value={totalCapital > 0 ? fmtUsd(totalCapital) : "—"}
          sub={
            portfolioRows.length > 0
              ? lang === "it"
                ? `${portfolioRows.length} pos. aperte · MTM ${fmtSignedUsd(openPortfolioMtm)}`
                : `${portfolioRows.length} open pos. · MTM ${fmtSignedUsd(openPortfolioMtm)}`
              : lang === "it"
                ? "portafoglio reale (tab Simulation)"
                : "real portfolio (Simulation tab)"
          }
          title={
            lang === "it"
              ? "Somma del capitale allocato sulle posizioni aperte nel portafoglio reale (non sim loop)."
              : "Sum of capital allocated to open positions in the real portfolio (not sim loop)."
          }
        />
        <HeroKpi
          label={lang === "it" ? "Prossimo CD" : "Next catalyst"}
          value={nextCatalyst?.company ?? "—"}
          accent={
            nextCatalyst != null && nextCatalyst.days <= 3
              ? "warn"
              : nextCatalyst != null && nextCatalyst.days <= 7
                ? "accent"
                : undefined
          }
          sub={
            nextCatalyst
              ? `${nextCatalyst.date} · ${nextCatalyst.days} d${
                  nextCatalyst.ticker && nextCatalyst.company !== nextCatalyst.ticker
                    ? ` · ${nextCatalyst.ticker}`
                    : ""
                }${nextCatalyst.days <= 7 ? " · ⚡" : ""}`
              : lang === "it"
                ? "nessun CD futuro in portafoglio"
                : "no upcoming CD in portfolio"
          }
          title={
            nextCatalyst
              ? lang === "it"
                ? `Prossimo Completion Date in portafoglio: ${nextCatalyst.company} (${nextCatalyst.ticker}) il ${nextCatalyst.date}.`
                : `Next portfolio Completion Date: ${nextCatalyst.company} (${nextCatalyst.ticker}) on ${nextCatalyst.date}.`
              : undefined
          }
        />
        <HeroKpi
          label={lang === "it" ? "Efficienza BUY" : "BUY efficiency"}
          value={buyEfficiencyKpi.value}
          sub={buyEfficiencyKpi.sub}
          title={buyEfficiencyKpi.title}
          accent={buyEfficiencyKpi.accent}
        />
        <HeroKpi
          label={lang === "it" ? "Efficienza SELL" : "SELL efficiency"}
          value={sellEfficiencyKpi.value}
          sub={sellEfficiencyKpi.sub}
          title={sellEfficiencyKpi.title}
          accent={sellEfficiencyKpi.accent}
        />
      </div>

      {/* Piggy bank bar — full-width, below KPIs */}
      <PiggyBankBar
        simTable={simTable}
        inputs={inputs}
        history={portfolioHistory}
        metricsReady={portfolioMetricsReady}
        closedPiggyDisplay={closedPiggyDisplay}
        onResetClosedPiggy={resetClosedPiggy}
        onNavigateToPnl={onNavigateToSimulationPnl}
        reinvestedEur={dashboardPulseData.portfolioTotals.gainsRecycledInOpenEur}
        openFromBudgetEur={dashboardPulseData.portfolioTotals.capitalNotFromGainsEur}
        gainsCashEur={
          (dashboardPulseData.portfolioTotals.gainsRecycledInOpenEur ?? 0) <= 0.5
            ? Math.max(0, closedPiggyDisplay.pnlEur)
            : Math.max(
                0,
                closedPiggyDisplay.pnlEur -
                  (dashboardPulseData.portfolioTotals.gainsRecycledInOpenEur ?? 0),
              )
        }
        gateStrengthByKey={operationalRec?.gateStrengthByKey}
      />

      <div className="dashboard-home-defer shrink-0 min-w-0">
        <MarketContextWidget lang={lang} />
      </div>

      {/* Soft BUY/SELL + prior-day bought/sold — one panel to judge signals vs book flow. */}
      <div className="dashboard-home-defer shrink-0 min-w-0">
        <UpsideCutoffSweepPanel
          simTable={simTable}
          inputs={inputs}
          sdsRows={sdsRowsForMig ?? []}
          chartBundle={chartBundle}
          history={portfolioHistory}
          lossRiskCatalog={lossRiskCatalog}
          catalogByRowKey={catalogByRowKey}
          operationalRec={operationalRec}
          priorSessionPctByTicker={priorSessionPctByTicker}
          onOpenSimulation={
            onOpenSimulationWorkspace
              ? (focus) => onOpenSimulationWorkspace(focus)
              : undefined
          }
          onOpenEvaluationTopKpi={onOpen24hAssessment}
        />
      </div>

      <HighImpactEisToast
        tickers={dashboardPulseData.portfolioRows.map((r) => r.ticker.trim().toUpperCase())}
        records={clinicalPreCdRecordsMerged}
        lang={lang === "it" ? "it" : "en"}
      />

      <EarlyPeakMinPriceAlertModal
        targets={earlyPeakMinTargets}
        rowByKey={simRowByKey}
        lang={lang === "it" ? "it" : "en"}
        onOpenEvaluation={
          onOpen24hAssessment
            ? (focus) =>
                onOpen24hAssessment({
                  ticker: focus.ticker,
                  rowKey: focus.rowKey,
                  cd: focus.rowKey?.includes("|")
                    ? focus.rowKey.split("|").slice(1).join("|")
                    : undefined,
                })
            : undefined
        }
      />

      {/* Real portfolio pulse — sim loop / synth scopes removed. */}
      <div className="dashboard-home-defer shrink-0 min-w-0">
        <DashboardPulseTable
          data={dashboardPulseData}
          history={portfolioHistory}
          simTable={simTable}
          inputs={inputs}
          sdsRows={sdsRowsForMig}
          chartBundle={chartBundle}
          reloadToken={dashboardReloadToken}
          clinicalPreCdRecords={clinicalPreCdRecordsMerged}
          onOpenSimulationRow={onOpenSimulationRow}
          onOpen24hAssessment={onOpen24hAssessment}
          onOpenSupernovaTab={onOpenSupernovaTab}
          onRestoreOpenBook={async () => {
            try {
              sessionStorage.removeItem("supernova_force_restore_open_book_v1");
            } catch {
              /* ignore */
            }
            const result = await forceRestoreOpenBookFromServer(simTable?.rows);
            // Pull server P&L history so restored names get equity curves again.
            try {
              const { hydrateInvestSimHistory } = await import("../sheet/investSimStorage");
              await hydrateInvestSimHistory();
            } catch {
              /* history optional */
            }
            // Force Pulse / Evaluation to re-hydrate from the restored book.
            setDashboardReloadToken((n) => n + 1);
            return result;
          }}
          recommendationByKey={pulseRecommendationByKey}
        />
      </div>

      {/* Equity / breakeven curve: −capital → $0 recovered → green when ahead. */}
      <div className="dashboard-home-defer">
        <HomePortfolioPnlHistoryChart
          history={portfolioHistory}
          inputs={inputs}
          simTable={simTable}
          logicPositions={homeBreakevenLogicPositions}
        />
      </div>

      {/* New this week — companies newly identified as having a catalyst
          within 4 months of CD. First-seen tracking lives in localStorage
          (`newEntriesLedger`); the table renders nothing when there are no
          new entries. */}
      <div className="dashboard-home-defer shrink-0 min-w-0">
        <NewEntriesThisWeekTable
          simTable={simTable}
          onOpen24hAssessment={onOpen24hAssessment}
        />
      </div>

      {/* Universe scan (what-if $5k) — not a second rec engine; Soft BUY/SELL stay above. */}
      <div className="shrink-0 min-w-0">
        <SimUniverse24hWhatIfChart
          simTable={simTable}
          inputs={inputs}
          sdsRows={sdsRowsForMig}
          eisSuperScoreState={eisState}
          chartBundle={chartBundle}
          it={lang === "it"}
          earlyPeakMinByKey={earlyPeakMinByKey}
          onOpenEvaluationTopKpi={onOpen24hAssessment}
          onRefreshPanel={handleWhatIfPanelRefresh}
        />
      </div>

      {/* Evaluation Lab → Top KPI (Decision Chart removed). */}

      {!recModalOpen && recStats.total > 0 ? (
        <div className="shrink-0 min-w-0 px-1">
          <button
            type="button"
            className="w-full rounded-lg border border-[rgb(var(--accent))]/35 bg-[rgb(var(--accent))]/8 px-3 py-2 text-left text-[11px] font-medium text-ink hover:bg-[rgb(var(--accent))]/12 transition"
            onClick={() => setRecModalOpen(true)}
          >
            {t("dashboard.rec.reviewOpen", {
              n: String(recStats.total),
              new: String(recStats.newCount),
            })}
          </button>
        </div>
      ) : null}

      <DashboardRecommendationsModal
        open={recModalOpen}
        onClose={handleRecModalClose}
        simTable={simTable}
        simLoading={simLoading}
        chartBundle={chartBundle}
        sdsRows={sdsRowsForMig}
        onOpenSimulationSheet={onOpenSimulationSheet}
        onOpen24hAssessment={onOpen24hAssessment}
        onRegisterBuy={onRegisterBuy}
        onSell={onSellPosition}
        onStatsChange={setRecStats}
        adviceFeedback={adviceFeedback}
        paperPortfolio={decisionSimState.paperPortfolio}
        synthAlloc={sharedSynthAlloc}
      />

      {/* "Charts & AI feed" section removed on user request. The Top AI feed
          is still reachable from the sidebar (Catalyst Feed tab). */}
    </div>
  );
}
