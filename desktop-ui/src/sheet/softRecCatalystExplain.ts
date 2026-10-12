/**
 * Soft Rec "Why" lines from Catalyst Days desk columns (heat before CD),
 * not from the legacy Soft BUY SDS/Top2 gate summary alone.
 */
import type {
  CatalystAccumulationRow,
  CatalystShortInterestRow,
  CatalystVsXbiRow,
  EventVolIndexRow,
  PreMktConvictionRow,
  SearchInterestRow,
  VolumeVsPrevSessionRow,
} from "../api/supernova";
import { formatBiasCell, priceVolKindFromLabel } from "./catalystBiasDisplay";
import {
  formatGovFlagCell,
  formatSilentMoneyCell,
} from "./catalystAccumulationDisplay";
import { formatShortInterestCell } from "./catalystShortInterestDisplay";
import { formatVsXbiCell } from "./catalystVsXbiDisplay";
import { formatIvrCell, formatSkewCell } from "./eventVolIndexDisplay";
import { formatPreMktConvictionCell } from "./preMktConvictionDisplay";
import {
  searchInterest1dDeltaPct,
  searchInterestDeltaPct,
} from "./searchInterestDisplay";
import {
  formatPriceVolDivergence,
  resolveDeskDelta24hPct,
} from "./volumeVsPrevSession";
import { dailyChangePctFromRow } from "./simulationPosition";

export type SoftRecCatalystDeskSnap = {
  ticker: string;
  daysUntil?: number | null;
  eventLabel?: string | null;
  simRow?: Record<string, unknown> | null;
  trend?: SearchInterestRow | null;
  vol?: VolumeVsPrevSessionRow | null;
  eventVol?: EventVolIndexRow | null;
  shortInterest?: CatalystShortInterestRow | null;
  vsXbi?: CatalystVsXbiRow | null;
  accum?: CatalystAccumulationRow | null;
  preMkt?: PreMktConvictionRow | null;
  priorSessionPct?: number | null;
};

function fmtPct(n: number | null | undefined, digits = 1): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

function usableLabel(label: string | null | undefined): string | null {
  const s = String(label ?? "").trim();
  if (!s || s === "—" || s === "…" || s === "n/a" || s === "N/A") return null;
  return s;
}

/**
 * Build Catalyst-desk explanation lines for Soft Rec modal (localized).
 * Leading line = overall bias; following lines = printed desk columns.
 */
export function buildSoftRecCatalystExplainLines(
  snap: SoftRecCatalystDeskSnap,
  it: boolean,
): string[] {
  const lines: string[] = [];
  const tk = snap.ticker.trim().toUpperCase();
  if (!tk) return lines;

  const diverge = formatPriceVolDivergence(snap.vol ?? undefined, it);
  const bias = formatBiasCell(
    {
      rr10: snap.eventVol?.rr10 ?? null,
      priceVolKind: priceVolKindFromLabel(diverge.label),
      insiderNetBuy30d: snap.accum?.insider_net_buy_30d ?? null,
      relativeMove: snap.vsXbi?.relative_move ?? null,
    },
    it,
  );

  const days =
    snap.daysUntil != null && Number.isFinite(snap.daysUntil)
      ? Math.round(snap.daysUntil)
      : null;
  const eventBit = snap.eventLabel?.trim() || null;
  lines.push(
    it
      ? `Catalyst desk${eventBit ? ` · ${eventBit}` : ""}${
          days != null ? ` · ${days}g a CD` : ""
        } · bias ${bias.label}`
      : `Catalyst desk${eventBit ? ` · ${eventBit}` : ""}${
          days != null ? ` · ${days}d to CD` : ""
        } · bias ${bias.label}`,
  );

  const trendDelta =
    searchInterest1dDeltaPct(snap.trend ?? undefined) ??
    searchInterestDeltaPct(snap.trend ?? undefined);
  const trendScore = snap.trend?.interest_score;
  if (trendDelta != null || (trendScore != null && Number.isFinite(trendScore))) {
    const parts: string[] = [];
    if (trendScore != null && Number.isFinite(trendScore)) {
      parts.push(`score ${Math.round(trendScore)}`);
    }
    const d = fmtPct(trendDelta);
    if (d) parts.push(`Δ ${d}`);
    if (parts.length) lines.push(`G-Trends · ${parts.join(" · ")}`);
  }

  const volPct = snap.vol?.pct_of_prev;
  const divergeLab = usableLabel(diverge.label);
  if (volPct != null && Number.isFinite(volPct)) {
    lines.push(
      it
        ? `Vol vs ieri · ${Math.round(volPct)}%${divergeLab ? ` · ${divergeLab}` : ""}`
        : `Vol vs prior · ${Math.round(volPct)}%${divergeLab ? ` · ${divergeLab}` : ""}`,
    );
  } else if (divergeLab) {
    lines.push(`Price/Vol · ${divergeLab}`);
  }

  const ivr = formatIvrCell(snap.eventVol ?? undefined, it, false);
  const skew = formatSkewCell(snap.eventVol ?? undefined, it, false);
  const ivrLab = usableLabel(ivr.label);
  const skewLab = usableLabel(skew.label);
  if (ivrLab) lines.push(it ? `Expectation · ${ivrLab}` : `Expectation · ${ivrLab}`);
  if (skewLab) lines.push(`Skew · ${skewLab}`);

  const si = formatShortInterestCell(snap.shortInterest ?? undefined, it, false);
  const siLab = usableLabel(si.label);
  if (siLab) lines.push(it ? `Short Δ · ${siLab}` : `Short Δ · ${siLab}`);

  const xbi = formatVsXbiCell(snap.vsXbi ?? undefined, it, false);
  const xbiLab = usableLabel(xbi.label);
  if (xbiLab) lines.push(`vs XBI · ${xbiLab}`);

  const hour = snap.vol?.hour_chg_pct;
  if (hour != null && Number.isFinite(hour)) {
    const h = fmtPct(hour);
    if (h) lines.push(it ? `Δ visit · ${h}` : `Δ visit · ${h}`);
  }

  const sheetDay = snap.simRow ? dailyChangePctFromRow(snap.simRow) : null;
  const d24 = resolveDeskDelta24hPct({
    ticker: tk,
    simDailyPct: sheetDay,
    priorSessionPct: snap.priorSessionPct ?? null,
    volRow: snap.vol ?? null,
  });
  if (d24 != null && Number.isFinite(d24)) {
    const d = fmtPct(d24);
    if (d) lines.push(`Δ24h · ${d}`);
  }

  const last = formatPreMktConvictionCell(snap.preMkt ?? undefined, it, false);
  const lastLab = usableLabel(last.label);
  if (lastLab) lines.push(it ? `Last Order · ${lastLab}` : `Last Order · ${lastLab}`);

  const insider = formatSilentMoneyCell(snap.accum ?? undefined, it, false);
  const insiderLab = usableLabel(insider.label);
  if (insiderLab) lines.push(it ? `Insider · ${insiderLab}` : `Insider · ${insiderLab}`);

  const gov = formatGovFlagCell(snap.accum ?? undefined, it, false);
  const govLab = usableLabel(gov.label);
  if (govLab) lines.push(it ? `Exec · ${govLab}` : `Exec · ${govLab}`);

  return lines;
}
