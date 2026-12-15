import { describe, expect, it } from "vitest";
import type {
  NextGenEvidencePaper,
  NextGenEvidencePatent,
  NextGenEvidencePerson,
  NextGenEvidenceProduct,
} from "./nextGenScoutMeta";
import {
  deepDiveMode,
  isHighImpactJournal,
  isPublicPatent,
  paperIsRecentHighImpact,
  paperPublishedWithinLast12Months,
  personHasAssetSignal,
  selectDeepDiveProducts,
} from "./nextGenAssetSignal";

const NOW = new Date("2026-10-22T12:00:00Z");

function paper(partial: Partial<NextGenEvidencePaper>): NextGenEvidencePaper {
  return { title: partial.title || "Untitled", ...partial };
}

function patent(partial: Partial<NextGenEvidencePatent>): NextGenEvidencePatent {
  return { title: partial.title || "Untitled filing", ...partial };
}

function product(partial: Partial<NextGenEvidenceProduct>): NextGenEvidenceProduct {
  const empty = { en: "", it: "" };
  return {
    name: partial.name || "Asset",
    technology: partial.technology || { en: "Small molecule", it: "Small molecule" },
    indication: partial.indication || { en: "Lung cancer", it: "Tumore del polmone" },
    moa: partial.moa || empty,
    targetProtein: partial.targetProtein || empty,
    pathway: partial.pathway || empty,
    biologicalProcess: partial.biologicalProcess || empty,
    ...partial,
  };
}

function person(partial: Partial<NextGenEvidencePerson>): NextGenEvidencePerson {
  return {
    name: "Ada Lovelace",
    role: "PI",
    focus: "oncology",
    ...partial,
  };
}

describe("deep dive patent framework", () => {
  it("treats a numbered filing as public and a search stub as unpublished", () => {
    expect(isPublicPatent(patent({ number: "US123", title: "EGFR blockade response" }))).toBe(
      true,
    );
    expect(
      isPublicPatent(
        patent({ number: "n/a", title: "Google Patents inventor portfolio" }),
      ),
    ).toBe(false);
  });

  it("keeps papers up to 2 years old inside the desk paper window", () => {
    expect(paperPublishedWithinLast12Months(paper({ year: 2026 }), NOW)).toBe(true);
    expect(paperPublishedWithinLast12Months(paper({ year: 2025 }), NOW)).toBe(true);
    expect(paperPublishedWithinLast12Months(paper({ year: 2024 }), NOW)).toBe(true);
    expect(paperPublishedWithinLast12Months(paper({ year: 2023 }), NOW)).toBe(false);
    expect(paperPublishedWithinLast12Months(paper({ year: null }), NOW)).toBe(false);
  });

  it("starts from the public patent and reports when no paper was found", () => {
    const filing = patent({
      number: "WO20260001",
      title: "KRAS inhibitor composition",
      year: 2024,
    });
    const fromPatent = product({
      name: "Compound K",
      evidenceOrigin: "public_patent",
      sourcePatents: ["WO20260001"],
      sourcePmids: [],
      papersStatus: "none",
      valueProposition: { en: "Covalent KRAS inhibitor claimed in the filing.", it: "" },
    });
    const fromOldPaper = product({
      name: "Unrelated CAR-T",
      sourcePmids: ["111"],
      sourcePatents: [],
    });
    const who = person({
      inventorPatents: [filing],
      correspondingPapers: [paper({ pmid: "111", year: 2026, title: "A CAR-T review" })],
      products: [fromPatent, fromOldPaper],
    });
    expect(deepDiveMode(who)).toBe("public_patent");
    const shown = selectDeepDiveProducts(who, undefined, NOW);
    expect(shown.map((p) => p.name)).toEqual(["Compound K"]);
    expect(shown[0]?.papersStatus).toBe("none");
  });

  it("keeps a paper only when the public-patent product cites it", () => {
    const who = person({
      inventorPatents: [
        patent({ number: "US999", title: "HER2 antibody", year: 2023 }),
      ],
      correspondingPapers: [
        paper({ pmid: "222", year: 2020, title: "HER2 mAb preclinical" }),
        paper({ pmid: "333", year: 2026, title: "Unrelated obesity trial" }),
      ],
      products: [
        product({
          name: "Anti-HER2",
          evidenceOrigin: "public_patent",
          sourcePatents: ["US999"],
          sourcePmids: ["222"],
        }),
      ],
    });
    const shown = selectDeepDiveProducts(who, undefined, NOW);
    expect(shown).toHaveLength(1);
    expect(shown[0]?.papersStatus).toBe("found");
    expect(shown[0]?.sourcePmids).toEqual(["222"]);
  });

  it("lists institute researchers only for patents and/or recent high-IF papers", () => {
    expect(isHighImpactJournal("Nature Medicine")).toBe(true);
    expect(isHighImpactJournal("Cell Reports")).toBe(true);
    expect(isHighImpactJournal("Science")).toBe(true);
    expect(isHighImpactJournal("PNAS")).toBe(true);
    expect(isHighImpactJournal("Cells")).toBe(false);
    expect(isHighImpactJournal("International journal of molecular sciences")).toBe(false);

    const withIf = person({
      correspondingPapers: [
        paper({
          year: 2025,
          title: "MET signalling",
          journal: "Nature",
        }),
      ],
    });
    expect(paperIsRecentHighImpact(withIf.correspondingPapers![0]!, NOW)).toBe(true);
    expect(personHasAssetSignal(withIf)).toBe(true);

    const onlyLowIf = person({
      correspondingPapers: [
        paper({
          year: 2026,
          title: "Inhibitor in melanoma patients",
          journal: "Cancers",
        }),
      ],
    });
    expect(personHasAssetSignal(onlyLowIf)).toBe(false);

    const withPatent = person({
      inventorPatents: [
        patent({ number: "WO2024/1", title: "Anti-MET antibody", year: 2024 }),
      ],
    });
    expect(personHasAssetSignal(withPatent)).toBe(true);
  });

  it("when the patent is not public, keeps only projects from the last 2 years", () => {
    const who = person({
      patents: 4,
      inventorPatents: [
        patent({ title: "Espacenet search for inventor", number: "stub" }),
      ],
      correspondingPapers: [
        paper({ pmid: "old", year: 2023, title: "Old inhibitor in melanoma" }),
        paper({ pmid: "new", year: 2026, title: "New degrader in myeloma" }),
      ],
      products: [
        product({ name: "Old programme", sourcePmids: ["old"], sourcePatents: [] }),
        product({
          name: "New degrader",
          sourcePmids: ["new", "old"],
          sourcePatents: [],
        }),
      ],
    });
    expect(deepDiveMode(who)).toBe("unpublished_patent");
    const shown = selectDeepDiveProducts(who, undefined, NOW);
    expect(shown.map((p) => p.name)).toEqual(["New degrader"]);
    expect(shown[0]?.evidenceOrigin).toBe("unpublished_project");
    expect(shown[0]?.sourcePmids).toEqual(["new"]);
    expect(shown[0]?.sourcePatents).toEqual([]);
  });
});
