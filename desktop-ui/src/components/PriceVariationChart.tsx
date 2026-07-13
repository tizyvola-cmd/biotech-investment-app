import { useCallback, useId, useMemo, useState } from "react";
import { useLang, useT } from "../shared/i18n";
import {
  formatPriceVariationPct,
  formatSignedPriceVariationUsd,
  priceVariationTone,
} from "../sheet/priceVariationHorizons";
import {
  getDeltaLabel,
  maxAbsPctForWindows,
  windowDelta,
  type TimeWindowData,
} from "../sheet/priceVariationVsMarket";
import { xbiSnapshotAvailable } from "../sheet/xbiMarketVariations";
import type { MarketContextSnapshotDoc } from "../sheet/marketContextScore";
import type { PriceVarWindow } from "../sheet/xbiMarketVariations";

const BAR_MAX_PX = 72;
const BAR_MAX_PX_DENSE = 48;
const BAR_MAX_PX_NARROW = 36;
const TICKER_POS = "#2a78d6";
const TICKER_NEG = "#185FA5";
const MARKET_FILL = "rgba(195, 194, 183, 0.65)";

export type PriceVariationChartProps = {
  ticker: string;
  windows: TimeWindowData[];
  marketLabel?: string;
  marketDoc?: MarketContextSnapshotDoc | null;
  /** When true, skip title block (parent tile already shows it). */
  embedded?: boolean;
  /** Tighter bars/padding for opportunity cards. */
  dense?: boolean;
  /** Half-width tile — smaller bars and badges. */
  narrow?: boolean;
};

function pctTextColor(pct: number | null): string {
  const tone = priceVariationTone(pct);
  if (tone === "up") return "rgb(var(--signal-up))";
  if (tone === "down") return "rgb(var(--signal-down))";
  return "rgb(var(--ink-muted))";
}

function windowLabel(w: PriceVarWindow, it: boolean): string {
  if (w === "1D") return it ? "1g" : "1D";
  if (w === "7D") return it ? "7g" : "7D";
  return w;
}

function windowTooltipTitle(w: PriceVarWindow, it: boolean): string {
  const map: Record<PriceVarWindow, [string, string]> = {
    "1D": ["1 giorno", "1 day"],
    "7D": ["7 giorni", "7 days"],
    "1M": ["1 mese (~21g)", "1 month (~21 trading days)"],
    "3M": ["3 mesi (~63g)", "3 months (~63 trading days)"],
    "6M": ["6 mesi (~126g)", "6 months (~126 trading days)"],
  };
  return it ? map[w][0] : map[w][1];
}

function barHeightPx(pct: number | null, maxAbs: number, barMaxPx: number): number {
  if (pct == null || !Number.isFinite(pct) || maxAbs <= 0) return 0;
  return Math.min(barMaxPx, (Math.abs(pct) / maxAbs) * barMaxPx);
}

function DualBarCell({
  data,
  ticker,
  maxAbs,
  it,
  marketLabel,
  index,
  total,
  onHover,
  onLeave,
  hovered,
  barMaxPx,
}: {
  data: TimeWindowData;
  ticker: string;
  maxAbs: number;
  it: boolean;
  marketLabel: string;
  index: number;
  total: number;
  onHover: (idx: number | null) => void;
  onLeave: () => void;
  hovered: boolean;
  barMaxPx: number;
}) {
  const delta = windowDelta(data.tickerChange, data.marketChange);
  const deltaInfo = delta != null ? getDeltaLabel(delta) : null;
  const tickerH = barHeightPx(data.tickerChange, maxAbs, barMaxPx);
  const marketH = barHeightPx(data.marketChange, maxAbs, barMaxPx);
  const tickerUp = (data.tickerChange ?? 0) >= 0;
  const marketUp = (data.marketChange ?? 0) >= 0;
  const tickerColor = tickerUp ? TICKER_POS : TICKER_NEG;
  const marketMissing = data.marketChange == null;
  const tickerMissing = data.tickerChange == null;
  const tickerIsZero =
    data.tickerChange != null && Number.isFinite(data.tickerChange) && data.tickerChange === 0;
  const marketIsZero =
    data.marketChange != null && Number.isFinite(data.marketChange) && data.marketChange === 0;

  const tooltipAlign =
    index === 0 ? "left-0" : index === total - 1 ? "right-0" : "left-1/2 -translate-x-1/2";

  return (
    <div
      className="relative flex flex-col items-center gap-1.5 min-w-0 px-0.5"
      onMouseEnter={() => onHover(index)}
      onMouseLeave={onLeave}
      onFocus={() => onHover(index)}
      onBlur={onLeave}
      tabIndex={0}
      role="group"
      aria-label={data.window}
    >
      <span className="text-xs font-bold uppercase tracking-wide text-ink">
        {windowLabel(data.window, it)}
      </span>
      <div className="flex w-full justify-center gap-3 text-[10px] font-semibold uppercase text-ink-muted">
        <span className="min-w-[2.75rem] text-center">{it ? "T" : "T"}</span>
        <span className="min-w-[2.75rem] text-center">{marketLabel.slice(0, 3)}</span>
      </div>

      <div
        className="relative w-full flex justify-center gap-3"
        style={{ height: BAR_MAX_PX * 2 + 3 }}
      >
        {/* baseline */}
        <div
          className="absolute left-1/2 -translate-x-1/2 w-[calc(100%-4px)] h-px z-10"
          style={{ top: BAR_MAX_PX + 1, background: "rgb(var(--border-strong))" }}
        />

        {/* ticker bar column */}
        <div className="relative w-6 flex flex-col" style={{ height: BAR_MAX_PX * 2 + 3 }}>
          {!tickerMissing && tickerH > 0 ? (
            tickerUp ? (
              <div
                className="absolute left-0 right-0 mx-auto w-full"
                style={{
                  bottom: BAR_MAX_PX + 2,
                  height: tickerH,
                  background: tickerColor,
                  borderRadius: "2px 2px 0 0",
                }}
              />
            ) : (
              <div
                className="absolute left-0 right-0 mx-auto w-full"
                style={{
                  top: BAR_MAX_PX + 2,
                  height: tickerH,
                  background: tickerColor,
                  borderRadius: "0 0 2px 2px",
                }}
              />
            )
          ) : tickerIsZero ? (
            <div
              className="absolute left-0 right-0 mx-auto w-full h-0.5 rounded-full"
              style={{
                top: BAR_MAX_PX,
                background: tickerColor,
                opacity: 0.85,
              }}
            />
          ) : null}
        </div>

        {/* market bar column */}
        <div className="relative w-6 flex flex-col" style={{ height: BAR_MAX_PX * 2 + 3 }}>
          {!marketMissing && marketH > 0 ? (
            marketUp ? (
              <div
                className="absolute left-0 right-0 mx-auto w-full"
                style={{
                  bottom: BAR_MAX_PX + 2,
                  height: marketH,
                  background: MARKET_FILL,
                  borderRadius: "2px 2px 0 0",
                }}
              />
            ) : (
              <div
                className="absolute left-0 right-0 mx-auto w-full"
                style={{
                  top: BAR_MAX_PX + 2,
                  height: marketH,
                  background: MARKET_FILL,
                  borderRadius: "0 0 2px 2px",
                }}
              />
            )
          ) : marketIsZero ? (
            <div
              className="absolute left-0 right-0 mx-auto w-full h-0.5 rounded-full"
              style={{
                top: BAR_MAX_PX,
                background: MARKET_FILL,
              }}
            />
          ) : marketMissing ? (
            <div
              className="absolute left-0 right-0 mx-auto w-full border border-dashed border-[rgb(var(--ink-muted))]/40 rounded-sm"
              style={{
                top: BAR_MAX_PX - 8,
                height: 16,
              }}
              title={it ? `${marketLabel} non disponibile` : `${marketLabel} unavailable`}
            />
          ) : null}
        </div>
      </div>

      <div className="flex w-full justify-center gap-3 text-[11px] tabular-nums font-bold leading-snug">
        <span
          className="min-w-[2.75rem] flex flex-col items-center leading-tight"
          style={{ color: tickerMissing ? undefined : pctTextColor(data.tickerChange) }}
        >
          <span>{tickerMissing ? "—" : formatPriceVariationPct(data.tickerChange)}</span>
          {!tickerMissing && data.tickerDeltaUsd != null ? (
            <span
              className="text-[9px] font-semibold opacity-80"
              title={
                it
                  ? "Variazione in $ nella finestra"
                  : "Dollar change over the window"
              }
            >
              {formatSignedPriceVariationUsd(data.tickerDeltaUsd)}
            </span>
          ) : null}
        </span>
        <span className="min-w-[2.75rem] flex flex-col items-center leading-tight text-ink-muted font-semibold">
          <span>{marketMissing ? "—" : formatPriceVariationPct(data.marketChange)}</span>
          {/* XBI is an index — no $ line to keep the row symmetric height, use a spacer. */}
          {!tickerMissing && data.tickerDeltaUsd != null ? (
            <span className="text-[9px] font-semibold opacity-0 select-none" aria-hidden>
              &nbsp;
            </span>
          ) : null}
        </span>
      </div>

      {deltaInfo ? (
        <span
          className={`text-[10px] font-semibold tabular-nums leading-tight ${
            deltaInfo.style === "out"
              ? "text-[rgb(var(--signal-up))]"
              : deltaInfo.style === "under"
                ? "text-[rgb(var(--signal-down))]"
                : "text-ink-muted"
          }`}
        >
          {deltaInfo.text}
        </span>
      ) : (
        <span className="text-[10px] text-ink-muted">—</span>
      )}

      {hovered ? (
        <div
          className={`absolute z-30 bottom-full mb-1 ${tooltipAlign} min-w-[10.5rem] rounded-md border border-[rgb(var(--border))]/60 bg-[rgb(var(--surface))] px-2.5 py-2 text-xs shadow-lg pointer-events-none`}
        >
          <p className="font-semibold text-ink mb-1">{windowTooltipTitle(data.window, it)}</p>
          <p className="tabular-nums text-ink">
            {ticker}:{" "}
            {tickerMissing ? "—" : formatPriceVariationPct(data.tickerChange)}
            {!tickerMissing && data.tickerDeltaUsd != null ? (
              <span className="text-ink-muted">
                {" "}
                ({formatSignedPriceVariationUsd(data.tickerDeltaUsd)})
              </span>
            ) : null}
          </p>
          <p className="tabular-nums text-ink-muted">
            {marketLabel}:{" "}
            {marketMissing ? "—" : formatPriceVariationPct(data.marketChange)}
          </p>
          {delta != null && deltaInfo ? (
            <p
              className={`tabular-nums mt-0.5 ${
                deltaInfo.style === "out"
                  ? "text-[rgb(var(--signal-up))]"
                  : deltaInfo.style === "under"
                    ? "text-[rgb(var(--signal-down))]"
                    : "text-ink-muted"
              }`}
            >
              Delta: {formatPriceVariationPct(delta)} (
              {deltaInfo.style === "out"
                ? it
                  ? "outperform"
                  : "outperform"
                : deltaInfo.style === "under"
                  ? it
                    ? "underperform"
                    : "underperform"
                  : "~mkt"}
              )
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SummaryBadge({
  delta,
  windowKey,
}: {
  delta: number | null;
  windowKey: PriceVarWindow;
}) {
  if (delta == null) {
    return (
      <span
        key={windowKey}
        className="inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold tabular-nums bg-[rgb(var(--surface-3))]/80 text-ink-muted"
      >
        {windowKey} —
      </span>
    );
  }
  const info = getDeltaLabel(delta);
  const cls =
    info.style === "out"
      ? "bg-[rgb(var(--signal-up))]/12 text-[rgb(var(--signal-up))]"
      : info.style === "under"
        ? "bg-[rgb(var(--signal-down))]/12 text-[rgb(var(--signal-down))]"
        : "bg-[rgb(var(--surface-3))]/80 text-ink-muted";
  const text =
    info.style === "inline"
      ? `${windowKey} ~mkt`
      : info.style === "out"
        ? `${windowKey} +${Math.abs(delta).toFixed(1)}%`
        : `${windowKey} −${Math.abs(delta).toFixed(1)}%`;
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold tabular-nums ${cls}`}
    >
      {text}
    </span>
  );
}

export function PriceVariationChart({
  ticker,
  windows,
  marketLabel = "XBI",
  marketDoc = null,
  embedded = false,
  dense = false,
  narrow = false,
}: PriceVariationChartProps) {
  const t = useT();
  const { lang } = useLang();
  const it = lang === "it";
  const uid = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const barMaxPx = narrow ? BAR_MAX_PX_NARROW : dense ? BAR_MAX_PX_DENSE : BAR_MAX_PX;

  const maxAbs = useMemo(() => maxAbsPctForWindows(windows), [windows]);
  const hasAnyTicker = windows.some(
    (w) => w.tickerChange != null && Number.isFinite(w.tickerChange),
  );
  const xbiReady = xbiSnapshotAvailable(marketDoc);

  const onLeave = useCallback(() => setHoveredIdx(null), []);

  if (!hasAnyTicker) {
    return (
      <p className="text-xs text-ink-muted h-full flex items-center justify-center text-center px-2 leading-snug py-4">
        {t("priceVarChart.unavailable")}
      </p>
    );
  }

  return (
    <div
      className={`w-full py-1${
        dense || narrow ? " space-y-1" : " space-y-2.5"
      }`}
      aria-labelledby={embedded ? undefined : `${uid}-title`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-0.5">
        {!embedded ? (
          <div className="min-w-0">
            <p id={`${uid}-title`} className="text-xs font-semibold text-ink leading-snug uppercase tracking-wide">
              {t("priceVarChart.title")}
            </p>
            <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
              {t("priceVarChart.subtitle", { ticker, market: marketLabel })}
            </p>
          </div>
        ) : null}
        <div
          className={`flex items-center gap-2.5 text-ink-muted shrink-0${embedded ? " ml-auto" : ""}${
            dense ? " text-[9px]" : " text-[10px]"
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: TICKER_POS }} />
            {ticker}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-sm"
              style={{ background: MARKET_FILL, border: "1px solid rgb(var(--ink-muted) / 0.25)" }}
            />
            {marketLabel}
          </span>
        </div>
      </div>

      {!xbiReady ? (
        <p className="text-[10px] text-amber-700/90 dark:text-amber-300/90 px-0.5 leading-snug">
          {t("priceVarChart.xbiUnavailable", { market: marketLabel })}
        </p>
      ) : null}

      <div
        className={dense || narrow ? "grid gap-1" : "grid gap-2.5"}
        style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}
      >
        {windows.map((w, i) => (
          <DualBarCell
            key={w.window}
            data={w}
            ticker={ticker}
            maxAbs={maxAbs}
            it={it}
            marketLabel={marketLabel}
            index={i}
            total={windows.length}
            hovered={hoveredIdx === i}
            onHover={setHoveredIdx}
            onLeave={onLeave}
            barMaxPx={barMaxPx}
          />
        ))}
      </div>

      {!narrow ? (
        <div className="flex flex-wrap gap-1.5 justify-center pt-1 border-t border-[rgb(var(--border))]/25">
          {windows.map((w) => (
            <SummaryBadge
              key={`badge-${w.window}`}
              windowKey={w.window}
              delta={windowDelta(w.tickerChange, w.marketChange)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export type { TimeWindowData };
