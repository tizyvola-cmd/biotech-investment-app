import { describe, expect, it } from "vitest";
import {
  ALL_EXIT_REASONS,
  ExitReason,
  classifyExitReason,
  manualExitReason,
} from "./exitReason";

const baseItem = {
  key: "AAA|2026-10-01",
  pnlPct: -5,
  pnlEur: -50,
  capital: 1000,
  investedAt: "2026-08-01T12:00:00.000Z",
  exitDecision: "hold" as const,
  recoveryProbabilityPct: 40,
  hasPosition: true,
};

describe("ExitReason enum coverage", () => {
  it("lists every documented SELL/TRIM path code", () => {
    expect(ALL_EXIT_REASONS).toEqual(
      expect.arrayContaining([
        ExitReason.G2_URGENT,
        ExitReason.GIVEBACK_25,
        ExitReason.SOFT_SELL_DEEP,
        ExitReason.SOFT_SELL_G1,
        ExitReason.SOFT_SELL_NEWS,
        ExitReason.PRECOVERY_SELL,
        ExitReason.PRECOVERY_TRIM,
        ExitReason.PCONT_EDGE,
        ExitReason.COOLDOWN_RELATED,
        ExitReason.UNATTRIBUTED,
        ExitReason.SYNC_CAPITAL_ZERO,
        ExitReason.MANUAL,
        ExitReason.OTHER,
      ]),
    );
  });

  it("classifies G2 urgent", () => {
    const rec = classifyExitReason({
      item: baseItem,
      enhanceCtx: { urgentSellG2Keys: new Set([baseItem.key]) },
      softSell: {
        hit: false,
        grade: 1,
        rule: "soft_sell_g1_pnl_risk",
        pnlPct: -5,
        reason: null,
      },
      suggestedAction: "sell",
      price: 12.5,
    });
    expect(rec.triggered_by).toBe(ExitReason.G2_URGENT);
    expect(rec.price).toBe(12.5);
    expect(rec.decision_ts).toBeTruthy();
  });

  it("classifies giveback before G2 when giveback hits", () => {
    const rec = classifyExitReason({
      item: { ...baseItem, pnlEur: -200, capital: 1000 },
      enhanceCtx: {
        peakPnlEur: 500,
        urgentSellG2Keys: new Set([baseItem.key]),
      },
      softSell: {
        hit: false,
        grade: 1,
        rule: "soft_sell_g1_pnl_risk",
        pnlPct: -20,
        reason: null,
      },
      suggestedAction: "sell",
    });
    expect(rec.triggered_by).toBe(ExitReason.GIVEBACK_25);
  });

  it("classifies soft sell deep / news / g1", () => {
    const deep = classifyExitReason({
      item: baseItem,
      softSell: {
        hit: true,
        grade: 1,
        rule: "soft_sell_g1_pnl_risk",
        pnlPct: -15,
        reason: "pnl≤-12% (deep loss)",
      },
      suggestedAction: "sell",
    });
    expect(deep.triggered_by).toBe(ExitReason.SOFT_SELL_DEEP);

    const news = classifyExitReason({
      item: baseItem,
      softSell: {
        hit: true,
        grade: 1,
        rule: "soft_sell_g1_pnl_risk",
        pnlPct: -3,
        reason: "pnl≤-2.5% · catalyst news Σ<0",
      },
      suggestedAction: "sell",
    });
    expect(news.triggered_by).toBe(ExitReason.SOFT_SELL_NEWS);

    const mild = classifyExitReason({
      item: baseItem,
      softSell: {
        hit: true,
        grade: 1,
        rule: "soft_sell_g1_pnl_risk",
        pnlPct: -3,
        reason: "pnl≤-2.5% · riskV2≥40",
      },
      suggestedAction: "sell",
    });
    expect(mild.triggered_by).toBe(ExitReason.SOFT_SELL_G1);
  });

  it("classifies PRECOVERY_SELL from exitDecision", () => {
    const rec = classifyExitReason({
      item: { ...baseItem, exitDecision: "exit" },
      softSell: {
        hit: false,
        grade: 1,
        rule: "soft_sell_g1_pnl_risk",
        pnlPct: -1,
        reason: null,
      },
      suggestedAction: "sell",
    });
    expect(rec.triggered_by).toBe(ExitReason.PRECOVERY_SELL);
  });

  it("manual path emits MANUAL + journal", () => {
    const rec = manualExitReason(9.1, "took profits into strength");
    expect(rec.triggered_by).toBe(ExitReason.MANUAL);
    expect(rec.journal_reason).toBe("took profits into strength");
    expect(rec.inputs).toEqual({ source: "portfolio_sell" });
  });
});
