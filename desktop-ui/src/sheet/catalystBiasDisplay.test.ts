import { describe, expect, it } from "vitest";
import { computeBiasScore } from "./catalystBiasDisplay";

describe("BiasScore rr_illiquid", () => {
  it("zeros RR sign when rrIlliquid", () => {
    const liquid = computeBiasScore({
      rr10: 0.2,
      rrIlliquid: false,
      priceVolKind: "other",
      insiderNetBuy30d: null,
      relativeMove: null,
    });
    const illiquid = computeBiasScore({
      rr10: 0.2,
      rrIlliquid: true,
      priceVolKind: "other",
      insiderNetBuy30d: null,
      relativeMove: null,
    });
    expect(liquid.score).not.toBeNull();
    expect(illiquid.score).toBeNull();
  });

  it("still scores from other components when RR illiquid", () => {
    const { score, label } = computeBiasScore({
      rr10: 0.2,
      rrIlliquid: true,
      priceVolKind: "together_up",
      insiderNetBuy30d: 1,
      relativeMove: 0.05,
    });
    expect(score).not.toBeNull();
    expect(label).toBe("bullish_build");
  });
});
