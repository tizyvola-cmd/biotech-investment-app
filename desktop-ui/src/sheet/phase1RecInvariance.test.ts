/**
 * fa1ca8e REC regime: Soft BUY/SELL enhanceCtx must not change deriveSuggestedAction.
 * Soft grades remain for ExitReason logging / UI only (gen-wip-softgates holds Soft REC).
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
    pnlPct24h: 0,
    investedAt: "2026-08-01T12:00:00.000Z",
    exitDecision: "hold",
    investVerdict: "no",
    recoveryProbabilityPct: 40,
    recoveryCoversLoss: false,
    planReturnPct: null,
    curveRisingHold: false,
    curvePeakReturnPct: null,
    daysToCurvePeak: null,
    daysToCd: 20,
    stabilityVerdict: "hold",
    exitReason: "top2 hold",
    ...over,
  } as PortfolioLossAnalysisItem;
}

describe("Phase 1 REC invariance (fa1ca8e regime)", () => {
  it("position + exitDecision=hold stays hold (no Soft enhance)", () => {
    expect(deriveSuggestedAction(item(), false, null, null)).toBe("hold");
  });

  it("giveback Soft inputs do not force sell (Soft REC parked)", () => {
    // Gen Soft giveback would sell; fa1ca8e ignores Soft enhance and stays on exitDecision.
    expect(
      deriveSuggestedAction(
        item({ pnlPct: -5, pnlEur: -200, pnlPct24h: -1 }),
        false,
        null,
        null,
      ),
    ).toBe("hold");
  });

  it("G2 keys do not force sell via deriveSuggestedAction (G2 closes via executePortfolioSell)", () => {
    expect(
      deriveSuggestedAction(item({ pnlPct: -4, pnlEur: -40, pnlPct24h: -2 }), false, null, null),
    ).toBe("hold");
  });

  it("exitDecision=exit still sells (fa1ca8e precovery path)", () => {
    expect(
      deriveSuggestedAction(
        item({
          exitDecision: "exit",
          recoveryProbabilityPct: 10,
          recoveryCoversLoss: false,
          investVerdict: "no",
          planReturnPct: -5,
          curveRisingHold: false,
          curvePeakReturnPct: null,
          pnlPct24h: -3,
          stabilityVerdict: "exit",
        }),
        false,
      ),
    ).toBe("sell");
  });
});
