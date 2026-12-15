/**
 * Structured exit / SELL reason logging (Phase 1).
 * Additive — does not change deriveSuggestedAction outputs.
 *
 * Sell paths found in the decision stack (no TRIM action exists today):
 *   G2_URGENT          — urgentSellG2Keys
 *   GIVEBACK_25        — evaluateSoftSellGiveback (live threshold remains 20%)
 *   SOFT_SELL_DEEP     — Soft SELL G1 deep floor (−12%)
 *   SOFT_SELL_G1       — mild Soft SELL G1
 *   SOFT_SELL_NEWS     — Soft SELL G1 with catalyst bearish news boost
 *   PRECOVERY_SELL     — exitDecision === "exit" → suggested sell
 *   PRECOVERY_TRIM     — reserved (no TRIM path in stack today)
 *   PCONT_EDGE         — shouldContinuationExhaustedSell
 *   COOLDOWN_RELATED   — reserved (cooldown blocks BUY, does not emit SELL)
 *   MANUAL             — user portfolio sell
 *   OTHER              — fallback
 */

import {
  evaluateSoftSellGiveback,
  softSellG1IsDeepFloor,
  type SoftSellG1Result,
} from "./softSignalGrades";
import { shouldContinuationExhaustedSell } from "./continuationScore";
import type { PortfolioLossAnalysisItem } from "./portfolioLossAnalysis";

/** Minimal enhance ctx — avoids circular import with investDecisionSimLoop. */
export type ExitReasonEnhanceCtx = {
  urgentSellG2Keys?: ReadonlySet<string> | null;
  peakPnlEur?: number | null;
  simRow?: Record<string, unknown> | null;
};

export const ExitReason = {
  G2_URGENT: "G2_URGENT",
  GIVEBACK_25: "GIVEBACK_25",
  SOFT_SELL_DEEP: "SOFT_SELL_DEEP",
  SOFT_SELL_G1: "SOFT_SELL_G1",
  SOFT_SELL_NEWS: "SOFT_SELL_NEWS",
  PRECOVERY_SELL: "PRECOVERY_SELL",
  PRECOVERY_TRIM: "PRECOVERY_TRIM",
  PCONT_EDGE: "PCONT_EDGE",
  COOLDOWN_RELATED: "COOLDOWN_RELATED",
  /** Exit with no registered Soft Soft / rule firing (was CAPITAL_REALLOCATION / capital_removed). */
  UNATTRIBUTED: "UNATTRIBUTED",
  /**
   * Capital collapsed to 0 via sheet/hydrate sync without Sell button / G2 auto-sell.
   * Distinct from MANUAL (UI) and UNATTRIBUTED (Python log fallback).
   */
  SYNC_CAPITAL_ZERO: "SYNC_CAPITAL_ZERO",
  MANUAL: "MANUAL",
  OTHER: "OTHER",
} as const;

export type ExitReasonCode = (typeof ExitReason)[keyof typeof ExitReason];

export const ALL_EXIT_REASONS: readonly ExitReasonCode[] = Object.values(ExitReason);

/** Legacy research / Python labels → current code (old reports only). */
export const EXIT_REASON_LEGACY_ALIASES: Record<string, ExitReasonCode> = {
  CAPITAL_REALLOCATION: "UNATTRIBUTED",
  capital_removed: "UNATTRIBUTED",
};

export type ExitReasonRecord = {
  triggered_by: ExitReasonCode;
  decision_ts: string;
  price: number | null;
  inputs: Record<string, unknown>;
  /** Optional free-text journal line (manual sells). */
  journal_reason?: string | null;
};

export type ClassifyExitReasonArgs = {
  item: Pick<
    PortfolioLossAnalysisItem,
    | "key"
    | "pnlPct"
    | "pnlEur"
    | "capital"
    | "investedAt"
    | "exitDecision"
    | "recoveryProbabilityPct"
    | "hasPosition"
  >;
  enhanceCtx?: ExitReasonEnhanceCtx | null;
  softSell?: SoftSellG1Result | null;
  suggestedAction: "buy" | "sell" | "hold" | "review" | "none";
  price?: number | null;
  nowIso?: string;
};

/**
 * Mirror the priority order of deriveSuggestedActionRaw sell branches.
 * Must only be called when suggestedAction === "sell" (or for MANUAL).
 * Does not influence the action itself.
 */
export function classifyExitReason(args: ClassifyExitReasonArgs): ExitReasonRecord {
  const { item, enhanceCtx, softSell, suggestedAction } = args;
  const ts = args.nowIso ?? new Date().toISOString();
  const price = args.price ?? null;
  const baseInputs = {
    pnlPct: item.pnlPct ?? null,
    pnlEur: item.pnlEur ?? null,
    capital: item.capital ?? null,
    exitDecision: item.exitDecision,
    pplan: item.recoveryProbabilityPct ?? null,
    g2: Boolean(enhanceCtx?.urgentSellG2Keys?.has(item.key)),
    softSellHit: Boolean(softSell?.hit),
    softSellDeep: softSell ? softSellG1IsDeepFloor(softSell) : false,
    softSellRule: softSell?.rule ?? null,
    catalystBearish: Boolean(softSell && "catalystBearish" in (softSell as object)),
  };

  if (suggestedAction !== "sell") {
    return {
      triggered_by: ExitReason.OTHER,
      decision_ts: ts,
      price,
      inputs: { ...baseInputs, note: "not_a_sell" },
    };
  }

  const giveback = evaluateSoftSellGiveback({
    hasPosition: true,
    peakPnlEur: enhanceCtx?.peakPnlEur,
    pnlEur: item.pnlEur,
    capitalEur: item.capital,
    investedAt: item.investedAt,
  });
  if (giveback.hit) {
    return {
      triggered_by: ExitReason.GIVEBACK_25,
      decision_ts: ts,
      price,
      inputs: { ...baseInputs, givebackEur: giveback.givebackEur, peakPnlEur: enhanceCtx?.peakPnlEur ?? null },
    };
  }

  if (
    shouldContinuationExhaustedSell({
      hasPosition: true,
      pnlPct: item.pnlPct,
      simRow: enhanceCtx?.simRow,
    })
  ) {
    return {
      triggered_by: ExitReason.PCONT_EDGE,
      decision_ts: ts,
      price,
      inputs: baseInputs,
    };
  }

  if (enhanceCtx?.urgentSellG2Keys?.has(item.key)) {
    return {
      triggered_by: ExitReason.G2_URGENT,
      decision_ts: ts,
      price,
      inputs: baseInputs,
    };
  }

  if (softSell?.hit) {
    if (softSellG1IsDeepFloor(softSell)) {
      return {
        triggered_by: ExitReason.SOFT_SELL_DEEP,
        decision_ts: ts,
        price,
        inputs: { ...baseInputs, reason: softSell.reason },
      };
    }
    // News-boosted Soft SELL G1 uses catalystBearish in evaluateSoftSellGrade1.
    const newsBoost =
      typeof softSell.reason === "string" &&
      /news|catalyst|bearish/i.test(softSell.reason);
    return {
      triggered_by: newsBoost ? ExitReason.SOFT_SELL_NEWS : ExitReason.SOFT_SELL_G1,
      decision_ts: ts,
      price,
      inputs: { ...baseInputs, reason: softSell.reason },
    };
  }

  if (item.exitDecision === "exit") {
    return {
      triggered_by: ExitReason.PRECOVERY_SELL,
      decision_ts: ts,
      price,
      inputs: baseInputs,
    };
  }

  return {
    triggered_by: ExitReason.OTHER,
    decision_ts: ts,
    price,
    inputs: baseInputs,
  };
}

export function manualExitReason(
  price: number | null | undefined,
  journalReason?: string | null,
  nowIso?: string,
): ExitReasonRecord {
  return {
    triggered_by: ExitReason.MANUAL,
    decision_ts: nowIso ?? new Date().toISOString(),
    price: price ?? null,
    inputs: { source: "portfolio_sell" },
    journal_reason: journalReason?.trim() || null,
  };
}
