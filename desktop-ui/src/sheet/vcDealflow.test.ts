import { describe, expect, it } from "vitest";
import {
  DEALFLOW_COLUMNS,
  draftFromCompany,
  draftToCreateBody,
  loadDealflowColumnOrder,
  moveDealflowColumn,
  type DealflowColumnId,
} from "./vcDealflow";
import type { PlatformCompany } from "./modalityPlatformPatentScreen";

describe("vcDealflow", () => {
  it("maps company fields without inventing contacted", () => {
    const company = {
      id: "co-1",
      name: "NovaBio",
      founders: [{ name: "Jane Doe", founder: true }],
      technology: { en: "mRNA delivery", it: "delivery mRNA" },
      modalities: ["rna"],
      developmentStage: "preclinical",
      therapeuticArea: "oncology",
      indication: { en: "Solid tumors", it: "Tumori solidi" },
      universityName: "Imperial College London",
    } as PlatformCompany;
    const draft = draftFromCompany(company, "en");
    expect(draft.df_name).toBe("NovaBio");
    expect(draft.founder).toBe("Jane Doe");
    expect(draft.technology).toContain("mRNA");
    expect(draft.university).toBe("Imperial College London");
    expect(draft.contacted).toBeNull();
    expect(draft.status).toBe("open");
    const body = draftToCreateBody(draft);
    expect(body.contacted).toBe(false);
    expect(body.status).toBe("open");
  });

  it("reorders columns", () => {
    const order = [...DEALFLOW_COLUMNS] as DealflowColumnId[];
    const next = moveDealflowColumn(order, "status", "df_name");
    expect(next[0]).toBe("status");
    expect(next).toContain("university");
    expect(loadDealflowColumnOrder().length).toBe(DEALFLOW_COLUMNS.length);
  });
});
