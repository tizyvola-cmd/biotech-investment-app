import { describe, expect, it } from "vitest";
import {
  CATALYST_REC_BUY_MIN_TICKS,
  evaluateCatalystDeskRec,
} from "./catalystDeskRec";
import type { SoftRecCatalystDeskSnap } from "./softRecCatalystExplain";

function snap(partial: Partial<SoftRecCatalystDeskSnap> = {}): SoftRecCatalystDeskSnap {
  return {
    ticker: "TEST",
    ...partial,
  };
}

describe("evaluateCatalystDeskRec", () => {
  it("HOLD when Momentum is not bullish build", () => {
    const rec = evaluateCatalystDeskRec(
      snap({
        eventVol: { ticker: "TEST", event_date: "", rr10: 0 } as never,
        vol: { ticker: "TEST", pct_of_prev: 200, hour_chg_pct: 1 } as never,
        vsXbi: { ticker: "TEST", relative_move: 2 } as never,
        priorSessionPct: 1,
      }),
      { it: false, hasPosition: false },
    );
    expect(rec.action).toBe("hold");
    expect(rec.gates.find((g) => g.id === "momentum")?.pass).toBe(false);
  });

  it("BUY when Momentum + ≥4 desk gates green", () => {
    const rec = evaluateCatalystDeskRec(
      snap({
        eventVol: { ticker: "TEST", event_date: "", rr10: 0.1 } as never,
        vol: {
          date: "2026-10-10",
          volume: 2e6,
          prev_date: "2026-10-09",
          prev_volume: 1e6,
          pct_of_prev: 200,
          last_close: 12,
          prev_close: 10,
          volume_delta_signed: 1e6,
          obv_divergence_flag: false,
        } as never,
        vsXbi: { ticker: "TEST", relative_move: 1.5 } as never,
        accum: { ticker: "TEST", insider_net_buy_30d: 1000 } as never,
        priorSessionPct: 1.2,
      }),
      { it: false, hasPosition: false },
    );
    expect(rec.maxTicks).toBe(5);
    expect(rec.gates.find((g) => g.id === "momentum")?.pass).toBe(true);
    expect(rec.ticks).toBeGreaterThanOrEqual(CATALYST_REC_BUY_MIN_TICKS);
    expect(rec.action).toBe("buy");
  });

  it("Soft SELL override wins on open book", () => {
    const rec = evaluateCatalystDeskRec(snap(), {
      it: true,
      hasPosition: true,
      softSellActive: true,
      softSellTag: "G1",
    });
    expect(rec.action).toBe("sell");
    expect(rec.sellStatus.toLowerCase()).toContain("soft sell");
  });

  it("Exec Exit blocks BUY even with heat", () => {
    const rec = evaluateCatalystDeskRec(
      snap({
        eventVol: { ticker: "TEST", event_date: "", rr10: 0.12 } as never,
        vol: { ticker: "TEST", pct_of_prev: 200 } as never,
        vsXbi: { ticker: "TEST", relative_move: 3 } as never,
        accum: {
          ticker: "TEST",
          insider_net_buy_30d: 5000,
          officer_departure: true,
        } as never,
        priorSessionPct: 2,
      }),
      { it: false, hasPosition: false },
    );
    expect(rec.execVeto).toBe(true);
    expect(rec.action).not.toBe("buy");
  });
});
