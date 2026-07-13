import { useState } from "react";
import type { ResidualMoveBreakdown } from "../sheet/residualMoveAttribution";
import {
  formatResidualCompactSummary,
  formatResidualSummary,
} from "../sheet/residualMoveAttribution";
import { ResidualAttributionDetailModal } from "./ResidualAttributionDetailModal";

export function ResidualAttributionBadge({
  breakdown,
  lang,
  compact = true,
  ticker,
}: {
  breakdown: ResidualMoveBreakdown | null | undefined;
  lang: "it" | "en";
  compact?: boolean;
  /**
   * When provided, the badge becomes clickable and opens a detail modal
   * with the full channel breakdown + EIS events + manual notes for the ticker.
   */
  ticker?: string;
}) {
  const [modalOpen, setModalOpen] = useState(false);

  if (!breakdown) return null;
  const it = lang === "it";
  const clickable = Boolean(ticker && ticker.trim().length > 0);
  const summary = compact
    ? formatResidualCompactSummary(breakdown, lang)
    : formatResidualSummary(breakdown, lang);
  const tone = breakdown.flags.splitContaminationSuspect
    ? "border-amber-300/80 bg-amber-50/80 text-amber-900"
    : breakdown.flags.needsInvestigation
      ? "border-rose-300/70 bg-rose-50/70 text-rose-800"
      : breakdown.explainedSharePct >= 55
        ? "border-emerald-300/60 bg-emerald-50/60 text-emerald-800"
        : "border-slate-300/60 bg-slate-50/70 text-ink-muted";

  const fullSummary = formatResidualSummary(breakdown, lang);
  const channelLine = it
    ? `Mercato ${breakdown.marketExplainedPct.toFixed(1)}% · EIS ${breakdown.eisExplainedPct.toFixed(1)}% · modello ${breakdown.modelExplainedPct.toFixed(1)}% · eventi ${breakdown.eventCountInWindow}`
    : `Market ${breakdown.marketExplainedPct.toFixed(1)}% · EIS ${breakdown.eisExplainedPct.toFixed(1)}% · model ${breakdown.modelExplainedPct.toFixed(1)}% · events ${breakdown.eventCountInWindow}`;
  const clickHint = clickable
    ? it
      ? "\n\nClicca per il dettaglio"
      : "\n\nClick to open detail"
    : "";

  const commonBadgeInner = compact
    ? // Compact: two lines "Expl X%" · "Res Y%".
      (summary.includes(" · ") ? summary.split(" · ") : [summary]).map((p, i) => (
        <span key={i} className="whitespace-nowrap">
          {p}
        </span>
      ))
    : [
        <span key="full" className="whitespace-nowrap">
          {summary}
        </span>,
      ];

  const cursorClass = clickable ? "cursor-pointer hover:brightness-[0.97]" : "";
  const focusClass = clickable
    ? "focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent))]/50"
    : "";

  const handleOpen = (e: React.MouseEvent) => {
    if (!clickable) return;
    e.stopPropagation();
    e.preventDefault();
    setModalOpen(true);
  };

  const layoutClass = compact
    ? "inline-flex flex-col items-start rounded px-1 py-0.5 text-[9px] leading-tight tabular-nums border"
    : "inline-block rounded px-1.5 py-0.5 text-[9px] leading-snug tabular-nums border";

  return (
    <>
      <div className={compact ? "mt-0.5" : "mt-1"}>
        {clickable ? (
          <button
            type="button"
            className={`${layoutClass} ${tone} ${cursorClass} ${focusClass}`.trim()}
            title={`${fullSummary}\n${channelLine}${clickHint}`}
            aria-label={
              it
                ? `Apri dettaglio attribuzione ${ticker}`
                : `Open attribution detail ${ticker}`
            }
            onClick={handleOpen}
          >
            {commonBadgeInner}
          </button>
        ) : (
          <span
            className={`${layoutClass} ${tone}`.trim()}
            title={`${fullSummary}\n${channelLine}`}
          >
            {commonBadgeInner}
          </span>
        )}
      </div>

      {clickable && modalOpen ? (
        <ResidualAttributionDetailModal
          ticker={ticker!.trim().toUpperCase()}
          breakdown={breakdown}
          lang={lang}
          onClose={() => setModalOpen(false)}
        />
      ) : null}
    </>
  );
}
