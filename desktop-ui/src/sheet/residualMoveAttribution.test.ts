import { describe, expect, it } from "vitest";
import {
  buildResidualMoveBreakdown,
  detectSplitContaminationSuspect,
  formatResidualCompactSummary,
  residualDominantChannel,
  RESIDUAL_EXPLAINED_MIN_SHARE_PCT,
  RESIDUAL_INVESTIGATION_THRESHOLD_PCT,
} from "./residualMoveAttribution";

describe("residualMoveAttribution", () => {
  it("flags split contamination on extreme single-day moves", () => {
    expect(detectSplitContaminationSuspect(-42)).toBe(true);
    expect(detectSplitContaminationSuspect(-5, [-1, 1.2, -0.8, 2])).toBe(false);
    expect(detectSplitContaminationSuspect(-18, [-1, 1, -0.5, 2])).toBe(true);
  });

  it("decomposes observed move with market and EIS channels", () => {
    const b = buildResidualMoveBreakdown({
      observedPct: -8,
      externalAlignmentScore: 20,
      eisEventDeltaSum: -2,
      curveGapPct: -5,
      eventCountInWindow: 2,
    });
    expect(b).not.toBeNull();
    expect(b!.marketExplainedPct).toBeLessThan(0);
    expect(b!.eisExplainedPct).toBeLessThan(0);
    expect(Math.abs(b!.unexplainedPct)).toBeLessThan(8);
    expect(b!.explainedSharePct).toBeGreaterThan(0);
  });

  it("requests investigation when residual is large and explained share low", () => {
    const b = buildResidualMoveBreakdown({
      observedPct: -6,
      externalAlignmentScore: 10,
      eisEventDeltaSum: 0,
      eventCountInWindow: 0,
    });
    expect(b!.flags.needsInvestigation).toBe(true);
    expect(Math.abs(b!.unexplainedPct)).toBeGreaterThanOrEqual(
      RESIDUAL_INVESTIGATION_THRESHOLD_PCT,
    );
    expect(b!.explainedSharePct).toBeLessThan(RESIDUAL_EXPLAINED_MIN_SHARE_PCT);
  });

  it("suppresses investigation when split contamination suspected", () => {
    const b = buildResidualMoveBreakdown({
      observedPct: -40,
      externalAlignmentScore: 5,
    });
    expect(b!.flags.splitContaminationSuspect).toBe(true);
    expect(b!.flags.needsInvestigation).toBe(false);
  });

  it("returns null for negligible moves", () => {
    expect(buildResidualMoveBreakdown({ observedPct: 0.02 })).toBeNull();
    expect(buildResidualMoveBreakdown({ observedPct: null })).toBeNull();
  });

  it("market-only day: 88% explained with EIS and model at zero", () => {
    const b = buildResidualMoveBreakdown({
      observedPct: -4,
      externalAlignmentScore: 87.5,
      eisEventDeltaSum: null,
      eventCountInWindow: 0,
      curveGapPct: null,
    });
    expect(b).not.toBeNull();
    expect(b!.marketExplainedPct).toBe(-3.5);
    expect(b!.eisExplainedPct).toBe(0);
    expect(b!.modelExplainedPct).toBe(0);
    expect(b!.explainedPct).toBe(-3.5);
    expect(b!.unexplainedPct).toBe(-0.5);
    expect(b!.explainedSharePct).toBe(87.5);
    expect(residualDominantChannel(b!)).toBe("market");
  });

  describe("formatResidualCompactSummary", () => {
    it("renders the ultra-compact Expl/Res one-liner in English", () => {
      const b = buildResidualMoveBreakdown({
        observedPct: -4,
        externalAlignmentScore: 87.5,
      })!;
      const s = formatResidualCompactSummary(b, "en");
      expect(s).toMatch(/^Expl \d+% · Res [+-]\d+\.\d+%$/);
      expect(s.length).toBeLessThan(28);
      expect(s).not.toContain("mix");
      expect(s).not.toContain("investigate");
      expect(s).not.toContain("(");
    });

    it("uses Spieg/Res in Italian", () => {
      const b = buildResidualMoveBreakdown({
        observedPct: -4,
        externalAlignmentScore: 87.5,
      })!;
      const s = formatResidualCompactSummary(b, "it");
      expect(s).toMatch(/^Spieg \d+% · Res [+-]\d+\.\d+%$/);
    });

    it("returns short split marker when contamination is suspected", () => {
      const b = buildResidualMoveBreakdown({
        observedPct: -42,
        externalAlignmentScore: 5,
      })!;
      expect(b.flags.splitContaminationSuspect).toBe(true);
      expect(formatResidualCompactSummary(b, "en")).toBe("Split? verify");
      expect(formatResidualCompactSummary(b, "it")).toBe("Split? verifica");
    });

    it("stays compact even when investigation is flagged (no arrow suffix)", () => {
      const b = buildResidualMoveBreakdown({
        observedPct: -6,
        externalAlignmentScore: 10,
      })!;
      expect(b.flags.needsInvestigation).toBe(true);
      const s = formatResidualCompactSummary(b, "en");
      expect(s).not.toContain("→");
      expect(s).not.toContain("investigate");
    });
  });
});
