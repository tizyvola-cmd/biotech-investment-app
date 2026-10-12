import { describe, expect, it } from "vitest";
import { mergeInvestSimInputs, stampSyncCapitalZero } from "./investSimKeys";
import type { InvestSimInputEntry } from "./investSimStorage";

describe("mergeInvestSimInputs sold position", () => {
  it("does not reopen a row closed with soldAt when merging stale disk capital", () => {
    const sold: InvestSimInputEntry = {
      buyPrice: 0,
      capital: 0,
      ignoreSheet: true,
      soldAt: "2026-05-29T10:00:00.000Z",
      investedAt: "2026-05-01T10:00:00.000Z",
      exitTriggeredBy: "MANUAL",
    };
    const diskOpen: InvestSimInputEntry = {
      buyPrice: 12.5,
      capital: 5000,
      ignoreSheet: false,
    };
    const merged = mergeInvestSimInputs(
      { "TLX|2026-06-30": diskOpen },
      { "TLX|2026-06-30": sold },
    );
    const row = merged["TLX|2026-06-30"];
    expect(row?.capital).toBe(0);
    expect(row?.ignoreSheet).toBe(true);
    expect(row?.soldAt).toBeTruthy();
    expect(row?.exitTriggeredBy).toBe("MANUAL");
  });

  it("ignoreSheet merge without soldAt stamps SYNC_CAPITAL_ZERO", () => {
    const ghost: InvestSimInputEntry = {
      buyPrice: 0,
      capital: 0,
      ignoreSheet: true,
      investedAt: "2026-05-01T10:00:00.000Z",
    };
    const diskOpen: InvestSimInputEntry = {
      buyPrice: 12.5,
      capital: 5000,
      ignoreSheet: false,
    };
    const merged = mergeInvestSimInputs(
      { "TLX|2026-06-30": diskOpen },
      { "TLX|2026-06-30": ghost },
    );
    const row = merged["TLX|2026-06-30"];
    expect(row?.capital).toBe(0);
    expect(row?.ignoreSheet).toBe(true);
    expect(row?.exitTriggeredBy).toBe("SYNC_CAPITAL_ZERO");
  });
});

describe("stampSyncCapitalZero", () => {
  it("does not overwrite MANUAL / G2_URGENT", () => {
    const stamped = stampSyncCapitalZero({
      buyPrice: 0,
      capital: 100,
      ignoreSheet: false,
      exitTriggeredBy: "G2_URGENT",
    });
    expect(stamped.exitTriggeredBy).toBe("G2_URGENT");
    expect(stamped.capital).toBe(0);
  });
});

describe("sanitizeInvestSimEntry SYNC_CAPITAL_ZERO", () => {
  it("stamps SYNC when ignoreSheet wipe has no soldAt", async () => {
    const { sanitizeInvestSimEntry } = await import("./investSimStorage");
    const out = sanitizeInvestSimEntry({
      buyPrice: 0,
      capital: 0,
      ignoreSheet: true,
      investedAt: "2026-09-01T12:00:00.000Z",
    });
    expect(out.exitTriggeredBy).toBe("SYNC_CAPITAL_ZERO");
    expect(out.soldAt).toBeUndefined();
  });

  it("does not overwrite MANUAL when soldAt present", async () => {
    const { sanitizeInvestSimEntry } = await import("./investSimStorage");
    const out = sanitizeInvestSimEntry({
      buyPrice: 0,
      capital: 0,
      ignoreSheet: true,
      investedAt: "2026-09-01T12:00:00.000Z",
      soldAt: "2026-09-02T15:00:00.000Z",
      exitTriggeredBy: "MANUAL",
    });
    expect(out.exitTriggeredBy).toBe("MANUAL");
  });
});
