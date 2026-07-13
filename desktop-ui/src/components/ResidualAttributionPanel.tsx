import { useMemo, useState } from "react";
import type { ResidualMoveBreakdown } from "../sheet/residualMoveAttribution";
import {
  formatResidualSummary,
  residualDominantChannel,
} from "../sheet/residualMoveAttribution";
import {
  listManualFeedEventsForTicker,
  resolveManualEventEis,
  resolveManualFeedEventLink,
  type ManualFeedEventDraft,
  type ManualInvestigationOutcome,
} from "../sheet/manualFeedEvents";
import { useT } from "../shared/i18n";
import { ManualNewsDetailModal } from "./ManualNewsDetailModal";

function fmtSignedPct(v: number): string {
  const sign = v >= 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

function outcomeLabel(outcome: ManualInvestigationOutcome | null | undefined, it: boolean): string {
  if (!outcome) return it ? "non classificato" : "unclassified";
  const map: Record<ManualInvestigationOutcome, { en: string; it: string }> = {
    no_catalyst: { en: "no catalyst", it: "nessun catalizzatore" },
    negative_catalyst: { en: "negative catalyst", it: "catalizzatore negativo" },
    positive_catalyst: { en: "positive catalyst", it: "catalizzatore positivo" },
    neutral: { en: "neutral / mixed", it: "neutro / misto" },
  };
  return it ? map[outcome].it : map[outcome].en;
}

function ChannelRow({
  label,
  hint,
  value,
  muted,
  highlight,
}: {
  label: string;
  hint: string;
  value: number;
  muted?: boolean;
  highlight?: boolean;
}) {
  const abs = Math.abs(value);
  const barW = Math.min(100, (abs / 20) * 100);
  return (
    <div
      className={`flex items-start gap-2 text-[10px] leading-snug ${
        muted ? "opacity-55" : highlight ? "ring-1 ring-sky-200/80 rounded-md px-1 py-0.5 -mx-1 bg-sky-50/40" : ""
      }`}
    >
      <div className="w-[5.5rem] shrink-0">
        <p className="font-medium text-ink">{label}</p>
        <p className="text-[9px] text-ink-muted">{hint}</p>
      </div>
      <div className="flex-1 min-w-0 pt-0.5">
        <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700/50 overflow-hidden">
          <div
            className={`h-full rounded-full ${value >= 0 ? "bg-emerald-500/70" : "bg-rose-500/70"}`}
            style={{ width: `${barW}%` }}
          />
        </div>
      </div>
      <span className="w-[3.25rem] shrink-0 text-right tabular-nums font-semibold text-ink">
        {fmtSignedPct(value)}
      </span>
    </div>
  );
}

function ManualNoteRow({
  note,
  it,
  onOpen,
}: {
  note: ManualFeedEventDraft;
  it: boolean;
  onOpen: (note: ManualFeedEventDraft) => void;
}) {
  const t = useT();
  const excerpt = (note.body || note.title || "").trim();
  const clipped = excerpt.length > 120 ? `${excerpt.slice(0, 117)}…` : excerpt;
  const link = resolveManualFeedEventLink(note);
  return (
    <li className="rounded border border-[rgb(var(--border))]/40 bg-white/60 dark:bg-surface/30 px-2 py-1.5 space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0 text-[9px] text-ink-muted">
        <span className="font-medium text-ink">{note.eventDate || note.createdAt?.slice(0, 10)}</span>
        {note.investigationOutcome ? (
          <span className="rounded bg-violet-100/80 dark:bg-violet-900/30 px-1 py-px text-violet-800 dark:text-violet-200">
            {outcomeLabel(note.investigationOutcome, it)}
          </span>
        ) : null}
        {note.source ? <span>· {note.source}</span> : null}
        {note.priceDropPct != null ? (
          <span className="tabular-nums">· Δ {fmtSignedPct(note.priceDropPct)}</span>
        ) : null}
      </div>
      {note.title && note.title !== excerpt ? (
        <p className="text-[10px] font-medium text-ink leading-snug line-clamp-2">{note.title}</p>
      ) : null}
      {clipped ? (
        <p className="text-[10px] text-ink-muted leading-relaxed line-clamp-3">{clipped}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          className="text-[9px] font-semibold text-[rgb(var(--accent))] hover:underline"
          onClick={() => onOpen(note)}
        >
          {t("manualFeed.detail.openFull")}
        </button>
        {link ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[9px] text-ink-muted hover:text-[rgb(var(--accent))] hover:underline truncate max-w-[14rem]"
            onClick={(e) => e.stopPropagation()}
          >
            {link.replace(/^https?:\/\/(www\.)?/i, "").slice(0, 48)}
            {link.length > 52 ? "…" : ""}
          </a>
        ) : null}
      </div>
    </li>
  );
}

export function ResidualAttributionPanel({
  breakdown,
  ticker,
  lang,
}: {
  breakdown: ResidualMoveBreakdown | null | undefined;
  ticker: string;
  lang: "it" | "en";
}) {
  const t = useT();
  const it = lang === "it";
  const [detailNote, setDetailNote] = useState<ManualFeedEventDraft | null>(null);

  const manualNotes = useMemo(() => listManualFeedEventsForTicker(ticker), [ticker]);

  if (!breakdown) return null;

  const summary = formatResidualSummary(breakdown, lang);
  const dominant = residualDominantChannel(breakdown);
  const tone = breakdown.flags.splitContaminationSuspect
    ? "border-amber-300/70 bg-amber-50/50 dark:bg-amber-950/20"
    : breakdown.flags.needsInvestigation
      ? "border-rose-300/60 bg-rose-50/40 dark:bg-rose-950/20"
      : breakdown.explainedSharePct >= 55
        ? "border-emerald-300/50 bg-emerald-50/35 dark:bg-emerald-950/15"
        : "border-[rgb(var(--border))]/50 bg-surface/25";

  const summaryTone = breakdown.flags.splitContaminationSuspect
    ? "text-amber-900 dark:text-amber-200"
    : breakdown.flags.needsInvestigation
      ? "text-rose-800 dark:text-rose-300"
      : breakdown.explainedSharePct >= 55
        ? "text-emerald-800 dark:text-emerald-300"
        : "text-ink-muted";

  return (
    <>
      <details className={`mt-1.5 rounded-lg border group ${tone}`}>
        <summary className="cursor-pointer select-none list-none px-2.5 py-1.5 [&::-webkit-details-marker]:hidden">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[9px] text-ink-muted/80 transition-transform group-open:rotate-180" aria-hidden>
              ▾
            </span>
            <span className="text-[10px] font-semibold text-ink shrink-0">
              {t("sim.lossAnalysis.residual.title")}
            </span>
            <span className="text-[10px] tabular-nums text-ink-muted shrink-0">
              {fmtSignedPct(breakdown.observedPct)}
            </span>
            <span className={`text-[10px] font-medium tabular-nums leading-snug min-w-0 ${summaryTone}`}>
              {summary}
            </span>
            {manualNotes.length > 0 ? (
              <span className="text-[9px] text-violet-700 dark:text-violet-300 shrink-0">
                · {t("sim.lossAnalysis.residual.notesCount", { n: String(manualNotes.length) })}
              </span>
            ) : null}
          </div>
        </summary>

        <div className="px-2.5 pb-2 pt-0 space-y-2 border-t border-[rgb(var(--border))]/30">
          <p className="text-[9px] text-ink-muted leading-relaxed pt-1.5">{t("sim.lossAnalysis.residual.lead")}</p>

          <div className="space-y-1.5">
            <ChannelRow
              label={t("sim.lossAnalysis.residual.channelMarket")}
              hint={t("sim.lossAnalysis.residual.channelMarketHint")}
              value={breakdown.marketExplainedPct}
              highlight={dominant === "market"}
            />
            <ChannelRow
              label={t("sim.lossAnalysis.residual.channelEis")}
              hint={t("sim.lossAnalysis.residual.channelEisHint", {
                n: String(breakdown.eventCountInWindow),
              })}
              value={breakdown.eisExplainedPct}
              muted={breakdown.eventCountInWindow === 0 && Math.abs(breakdown.eisExplainedPct) < 0.05}
            />
            <ChannelRow
              label={t("sim.lossAnalysis.residual.channelModel")}
              hint={t("sim.lossAnalysis.residual.channelModelHint")}
              value={breakdown.modelExplainedPct}
              muted={Math.abs(breakdown.modelExplainedPct) < 0.05}
            />
          </div>

          <div className="border-t border-[rgb(var(--border))]/40 pt-1.5 space-y-0.5">
            <p className="text-[9px] text-ink-muted tabular-nums">
              {t("sim.lossAnalysis.residual.totals", {
                explained: fmtSignedPct(breakdown.explainedPct),
                share: breakdown.explainedSharePct.toFixed(0),
                residual: fmtSignedPct(breakdown.unexplainedPct),
              })}
            </p>
            {breakdown.flags.lowConfidence ? (
              <p className="text-[9px] text-amber-800 dark:text-amber-300">
                {t("sim.lossAnalysis.residual.lowConfidence")}
              </p>
            ) : null}
            {breakdown.flags.needsInvestigation ? (
              <p className="text-[9px] text-rose-700 dark:text-rose-300">
                {t("sim.lossAnalysis.residual.investigateHint")}
              </p>
            ) : null}
          </div>

          <div className="border-t border-[rgb(var(--border))]/40 pt-1.5 space-y-1">
            <p className="text-[10px] font-semibold text-ink">{t("sim.lossAnalysis.residual.notesTitle")}</p>
            <p className="text-[9px] text-ink-muted leading-relaxed">{t("sim.lossAnalysis.residual.notesLead")}</p>
            {manualNotes.length > 0 ? (
              <ul className="space-y-1">
                {manualNotes.map((note) => (
                  <ManualNoteRow key={note.id} note={note} it={it} onOpen={setDetailNote} />
                ))}
              </ul>
            ) : (
              <p className="text-[9px] text-ink-muted italic">{t("sim.lossAnalysis.residual.notesEmpty")}</p>
            )}
          </div>
        </div>
      </details>

      {detailNote ? (
        <ManualNewsDetailModal
          payload={{
            ticker: detailNote.ticker,
            eventDate: detailNote.eventDate,
            title: detailNote.title,
            body: detailNote.body || detailNote.title,
            source: detailNote.source,
            link: resolveManualFeedEventLink(detailNote),
            eisScore: resolveManualEventEis(detailNote).score,
          }}
          it={it}
          onClose={() => setDetailNote(null)}
        />
      ) : null}
    </>
  );
}
