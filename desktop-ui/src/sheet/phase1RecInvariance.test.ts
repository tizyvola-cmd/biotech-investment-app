/**
 * Soft REC regime: enhanceCtx Soft SELL / G2 must reach deriveSuggestedAction.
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

describe("Soft REC (enhanceCtx live)", () => {
  it("position + exitDecision=hold stays hold without Soft sell enhance", () => {
    expect(deriveSuggestedAction(item(), false, null, null)).toBe("hold");
  });

  it("Urgent G2 keys force sell when MTM underwater and day not green", () => {
    expect(
      deriveSuggestedAction(
        item({ pnlPct: -4, pnlEur: -40, pnlPct24h: -2 }),
        false,
        null,
        null,
        { urgentSellG2Keys: new Set(["ZZZ|2026-10-01"]) },
      ),
    ).toBe("sell");
  });

  it("exitDecision=exit still sells when recovery guards fail", () => {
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

  it("off-book Soft G1d day-1 catalyst: vol surge + bullish news → buy", () => {
    expect(
      deriveSuggestedAction(
        item({
          hasPosition: false,
          capital: 0,
          pnlPct: null,
          pnlEur: null,
          pnlPct24h: 2,
          exitDecision: "review",
          investVerdict: "wait",
          recoveryProbabilityPct: 55,
          sdsScore: 60,
          precatKind: "enter",
        }),
        false,
        null,
        null,
        {
          volSurgePct: 180,
          newsScores: {
            eis: 0,
            clinical: 1,
            financial: 0,
            corporate: 0,
            marketAccess: 0,
          },
        },
      ),
    ).toBe("buy");
  });
});
