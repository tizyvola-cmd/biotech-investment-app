/**
 * Permanent REC parity guard vs fa1ca8e baseline.
 * Fails on any REC difference for the frozen universe unless
 * CHANGELOG_DECISION_REGIME.md declares a non-fa1ca8e regime.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { deriveSuggestedAction } from "./investDecisionSimLoop";
import type { PortfolioLossAnalysisItem } from "./portfolioLossAnalysis";

vi.mock("./softSellFireSnapshotStore", () => ({
  recordSoftSellFireOnce: vi.fn((s: unknown) => s),
}));

const ROOT = path.resolve(import.meta.dirname, "../../..");
const FIXTURE = path.join(ROOT, "desktop-ui/fixtures/rec_parity_fa1ca8e.json");
const CHANGELOG = path.join(ROOT, "CHANGELOG_DECISION_REGIME.md");
const HISTORICAL_53 = path.join(
  ROOT,
  "desktop-ui/fixtures/rec_parity_fa1ca8e_historical_53.json",
);

function declaredRegime(): string {
  if (!fs.existsSync(CHANGELOG)) return "";
  const text = fs.readFileSync(CHANGELOG, "utf8");
  const matches = [...text.matchAll(/decision logic\s*=\s*([^\n*`]+)/gi)];
  if (!matches.length) return "";
  return matches[matches.length - 1][1].trim();
}

describe("REC parity vs fa1ca8e", () => {
  it("frozen universe items match baseline RECs (or CHANGELOG declares new regime)", () => {
    const regime = declaredRegime();
    if (regime && !/fa1ca8e/i.test(regime)) {
      console.log(`[rec-parity] SKIP — regime "${regime}"`);
      return;
    }
    expect(fs.existsSync(FIXTURE), `missing ${FIXTURE}`).toBe(true);
    const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as {
      n: number;
      recs: Record<string, string>;
      items?: Record<string, PortfolioLossAnalysisItem>;
    };
    expect(fixture.items && Object.keys(fixture.items).length).toBeGreaterThan(0);
    const diffs: string[] = [];
    for (const [key, item] of Object.entries(fixture.items || {})) {
      const expected = fixture.recs[key];
      const got = deriveSuggestedAction(item, Boolean(item.hasPosition));
      if (got !== expected) diffs.push(`${key}: ${expected}→${got}`);
    }
    expect(diffs, diffs.slice(0, 20).join("\n")).toEqual([]);
    console.log(`[rec-parity] frozen OK n=${Object.keys(fixture.items || {}).length}`);
  });

  it("historical 53-key map still agrees on overlapping frozen keys", () => {
    const regime = declaredRegime();
    if (regime && !/fa1ca8e/i.test(regime)) return;
    if (!fs.existsSync(HISTORICAL_53) || !fs.existsSync(FIXTURE)) return;
    const hist = JSON.parse(fs.readFileSync(HISTORICAL_53, "utf8")) as {
      recs: Record<string, string>;
    };
    const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as {
      recs: Record<string, string>;
    };
    const diffs: string[] = [];
    let overlap = 0;
    for (const [key, expected] of Object.entries(hist.recs || {})) {
      if (!(key in fixture.recs)) continue;
      overlap += 1;
      if (fixture.recs[key] !== expected) {
        diffs.push(`${key}: hist ${expected}→fixture ${fixture.recs[key]}`);
      }
    }
    expect(diffs, diffs.join("\n")).toEqual([]);
    console.log(`[rec-parity] historical-53 overlap OK n=${overlap}`);
  });
});
