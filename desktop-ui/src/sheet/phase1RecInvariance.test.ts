/**
 * Phase 1 proof: Soft BUY/SELL decision outputs unchanged by additive logging.
 * deriveSuggestedAction return value must not depend on exit-reason side effects.
 */
import { describe, expect, it, vi } from "vitest";
import { deriveSuggestedAction } from "./investDecisionSimLoop";
import type { PortfolioLossAnalysisItem } from "./portfolioLossAnalysis";

vi.mock("./softSellFireSnapshotStore", () => ({
  recordSoftSellFireOnce: vi.fn((s: unknown) => s),
}));

function item(over: Partial<PortfolioLossAnalysisItem> = {}): PortfolioLossAnalysisItem {
  return {
    key: "ZZZ|2026-10-01",
    ticker: "ZZZ",
    hasPosition: true,
    capital: 1000,
    pnlPct: -1,
    pnlEur: -10,
    pnlPct24h: 1,
    investedAt: "2026-08-01T12:00:00.000Z",
    exitDecision: "hold",
    investVerdict: "yes",
    recoveryProbabilityPct: 60,
    recoveryCoversLoss: true,
    planReturnPct: 5,
    curveRisingHold: false,
    curvePeakReturnPct: null,
    daysToCurvePeak: null,
    daysToCd: 20,
    stabilityVerdict: "hold",
    exitReason: "top2 hold",
    ...over,
  } as PortfolioLossAnalysisItem;
}

describe("Phase 1 REC invariance", () => {
  it("hold stays hold when green session + mild loss", () => {
    const a = deriveSuggestedAction(item(), false, null, null, {
      urgentSellG2Keys: new Set(),
      peakPnlEur: 5,
    });
    expect(a).toBe("hold");
  });

  it("giveback still sells (threshold unchanged)", () => {
    const a = deriveSuggestedAction(
      item({ pnlPct: -5, pnlEur: -200, pnlPct24h: -1 }),
      false,
      null,
      null,
      {
        urgentSellG2Keys: new Set(),
        peakPnlEur: 500,
      },
    );
    expect(a).toBe("sell");
  });

  it("G2 still sells", () => {
    const a = deriveSuggestedAction(
      item({ pnlPct: -4, pnlEur: -40, pnlPct24h: -2 }),
      false,
      null,
      null,
      {
        urgentSellG2Keys: new Set(["ZZZ|2026-10-01"]),
        peakPnlEur: 0,
      },
    );
    expect(a).toBe("sell");
  });
});
