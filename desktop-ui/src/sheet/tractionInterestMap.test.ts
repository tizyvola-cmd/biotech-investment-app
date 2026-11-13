import { describe, expect, it } from "vitest";
import type { VcTractionDeal } from "../api/supernova";
import type { PlatformCompany } from "./modalityPlatformPatentScreen";
import {
  buildSpaceInterestYearSeries,
  buildTractionInterestMap,
  uniqueInterestBands,
  dealMatchesInterestTheme,
  matchBelongsToTheme,
  matchPatentsToInterest,
  matchStartupsToInterest,
  clinicalMaturityFromCell,
  deskTextMatchesTheme,
  themeCensusKeys,
  themeIndicationSearchTerms,
  type InterestTheme,
} from "./tractionInterestMap";

function deal(partial: Partial<VcTractionDeal> & { id: string; date: string }): VcTractionDeal {
  return {
    dealType: "m_and_a",
    title: partial.title || partial.id,
    modality: [],
    ...partial,
  };
}

describe("buildTractionInterestMap", () => {
  it("folds modality-name technology phrases into that modality, once per deal", () => {
    const deals: VcTractionDeal[] = [
      deal({
        id: "a",
        date: "2026-01-01",
        modality: ["small_mol"],
        technologies: ["small_mol"],
        title: "Already tagged",
      }),
      deal({
        id: "b",
        date: "2026-04-01",
        technologies: ["small molecule"],
        title: "Phrase only",
      }),
      deal({
        id: "c",
        date: "2026-06-01",
        technologies: ["radioligand"],
        title: "RLT phrase",
      }),
      deal({
        id: "d",
        date: "2025-01-01",
        modality: ["small_mol"],
        title: "Prior",
      }),
      deal({
        id: "e",
        date: "2024-01-01",
        modality: ["small_mol"],
        title: "Prior 2",
      }),
      deal({
        id: "f",
        date: "2023-01-01",
        modality: ["small_mol"],
        title: "Prior 3",
      }),
    ];
    const map = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    expect(map.themes.some((t) => t.axis === "technology" && /small mol/.test(t.key))).toBe(false);
    expect(map.themes.some((t) => t.axis === "technology" && t.key === "radioligand")).toBe(false);
    const small = map.themes.find((t) => t.axis === "modality" && t.key === "small_mol");
    expect(small?.focusDeals).toBe(2);
    expect(small?.tag).toBe("enduring");
    const rlt = map.themes.find((t) => t.axis === "modality" && t.key === "radioligand");
    expect(rlt?.focusDeals).toBe(1);
    expect(dealMatchesInterestTheme(deals[1]!, small!)).toBe(true);
    expect(dealMatchesInterestTheme(deals[2]!, rlt!)).toBe(true);
  });

  it("folds radioligand therapy manufacturing into the Radioligand modality chip", () => {
    const deals: VcTractionDeal[] = [
      deal({
        id: "a",
        date: "2026-03-01",
        technologies: ["radioligand therapy manufacturing"],
        title: "CDMO RLT",
      }),
      deal({
        id: "b",
        date: "2026-06-01",
        modality: ["radioligand"],
        title: "RLT deal",
      }),
      deal({
        id: "c",
        date: "2025-01-01",
        modality: ["radioligand"],
        title: "Prior RLT",
      }),
    ];
    const map = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    expect(
      map.themes.some(
        (t) => t.axis === "technology" && /radioligand therapy manufacturing/i.test(t.key),
      ),
    ).toBe(false);
    const rlt = map.themes.find((t) => t.axis === "modality" && t.key === "radioligand");
    expect(rlt).toBeTruthy();
    expect((rlt!.focusDeals || 0) >= 2).toBe(true);
  });
  it("unifies Gastroenterology label variants into a single gastro area chip", () => {
    const deals: VcTractionDeal[] = [
      deal({
        id: "a",
        date: "2026-01-01",
        therapeuticArea: "Gastroenterology",
        title: "Cap G",
        valueUsd: 1e9,
      }),
      deal({
        id: "b",
        date: "2026-06-01",
        therapeuticArea: "gastroenterology",
        title: "lower",
        valueUsd: 2.4e9,
      }),
      deal({
        id: "c",
        date: "2025-01-01",
        therapeuticArea: "gastro",
        title: "prior id",
      }),
      deal({
        id: "d",
        date: "2024-01-01",
        therapeuticArea: "IBD",
        title: "prior cue",
      }),
      deal({
        id: "e",
        date: "2023-01-01",
        therapeuticArea: "Crohn",
        title: "prior 3",
      }),
    ];
    const map = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const gastro = map.themes.filter((t) => t.axis === "area" && /gastro/i.test(t.key + t.label));
    expect(gastro).toHaveLength(1);
    expect(gastro[0]!.key).toBe("gastro");
    expect(gastro[0]!.focusDeals).toBe(2);
    expect(gastro[0]!.label).toMatch(/Gastroenterolog/i);
  });

  it("flags surging modality when focus year lifts hard", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-03-01", modality: ["radioligand"], title: "RLT 1" }),
      deal({ id: "b", date: "2026-06-01", modality: ["radioligand"], title: "RLT 2" }),
      deal({ id: "c", date: "2026-09-01", modality: ["radioligand"], title: "RLT 3" }),
      deal({ id: "d", date: "2024-01-01", modality: ["antibody"], title: "mAb prior" }),
      deal({ id: "e", date: "2025-01-01", modality: ["antibody"], title: "mAb prior 2" }),
      deal({ id: "f", date: "2023-01-01", modality: ["antibody"], title: "mAb prior 3" }),
      deal({ id: "g", date: "2026-02-01", modality: ["antibody"], title: "mAb now" }),
      deal({ id: "h", date: "2026-08-01", modality: ["antibody"], title: "mAb now 2" }),
    ];
    const map = buildTractionInterestMap(deals, { focusYear: 2026, priorYears: [2023, 2024, 2025] });
    const rlt = map.themes.find((t) => t.key === "radioligand");
    expect(rlt?.tag).toBe("surging");
    expect(rlt?.hotToday).toBe(true);
    const mab = map.themes.find((t) => t.key === "antibody");
    expect(mab?.tag).toBe("enduring");
  });

  it("marks at most HOT_TODAY_LIMIT themes as hot today, always including surging", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-03-01", modality: ["radioligand"], title: "RLT 1" }),
      deal({ id: "b", date: "2026-06-01", modality: ["radioligand"], title: "RLT 2" }),
      deal({ id: "c", date: "2026-09-01", modality: ["radioligand"], title: "RLT 3" }),
      deal({ id: "d", date: "2026-01-01", modality: ["peptide"], title: "Pep 1" }),
      deal({ id: "e", date: "2026-04-01", modality: ["peptide"], title: "Pep 2" }),
      deal({ id: "f", date: "2026-02-01", modality: ["rna"], title: "RNA 1" }),
      deal({ id: "g", date: "2024-01-01", modality: ["antibody"], title: "mAb prior" }),
      deal({ id: "h", date: "2025-01-01", modality: ["antibody"], title: "mAb prior 2" }),
      deal({ id: "i", date: "2023-01-01", modality: ["antibody"], title: "mAb prior 3" }),
      deal({ id: "j", date: "2026-02-01", modality: ["antibody"], title: "mAb now" }),
      deal({ id: "k", date: "2026-08-01", modality: ["antibody"], title: "mAb now 2" }),
    ];
    const map = buildTractionInterestMap(deals, { focusYear: 2026, priorYears: [2023, 2024, 2025] });
    const hot = map.themes.filter((t) => t.hotToday);
    expect(hot.length).toBeGreaterThan(0);
    expect(hot.length).toBeLessThanOrEqual(5);
    expect(hot.some((t) => t.key === "radioligand" && t.tag === "surging")).toBe(true);
  });

  it("matches startups on overlapping hot modalities", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-01-01", modality: ["adc"], title: "ADC 1" }),
      deal({ id: "b", date: "2026-05-01", modality: ["adc"], title: "ADC 2" }),
      deal({
        id: "c",
        date: "2026-07-01",
        modality: ["adc"],
        therapeuticArea: "Oncology",
        indications: ["breast cancer"],
        title: "ADC onc",
      }),
    ];
    const interest = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const companies: PlatformCompany[] = [
      {
        name: "AdcBio",
        modalities: ["adc"],
        vertical: "oncology",
        indication: { en: "HER2+ breast cancer", it: "tumore mammario HER2+" },
      } as PlatformCompany,
      {
        name: "Unrelated Co",
        modalities: ["small_mol"],
        vertical: "infectious",
      } as PlatformCompany,
    ];
    const hits = matchStartupsToInterest(companies, interest);
    expect(hits.some((h) => h.name === "AdcBio")).toBe(true);
    expect(hits.find((h) => h.name === "AdcBio")!.score).toBeGreaterThan(0);
    expect(hits.some((h) => h.name === "Unrelated Co")).toBe(false);
  });

  it("filters deals and matches to a selected interest theme", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-01-01", modality: ["adc"], title: "ADC 1" }),
      deal({ id: "b", date: "2026-05-01", modality: ["adc"], title: "ADC 2" }),
      deal({ id: "c", date: "2026-07-01", modality: ["rna"], title: "RNA" }),
    ];
    const interest = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const adc = interest.themes.find((t) => t.key === "adc");
    expect(adc).toBeTruthy();
    expect(dealMatchesInterestTheme(deals[0]!, adc!)).toBe(true);
    expect(dealMatchesInterestTheme(deals[2]!, adc!)).toBe(false);

    const companies: PlatformCompany[] = [
      { name: "AdcBio", modalities: ["adc"], vertical: "oncology" } as PlatformCompany,
      { name: "RnaCo", modalities: ["rna"] } as PlatformCompany,
    ];
    const hits = matchStartupsToInterest(companies, interest);
    const adcHit = hits.find((h) => h.name === "AdcBio");
    const rnaHit = hits.find((h) => h.name === "RnaCo");
    expect(adcHit && matchBelongsToTheme(adcHit, adc!)).toBe(true);
    expect(rnaHit ? matchBelongsToTheme(rnaHit, adc!) : false).toBe(false);
  });

  it("matches patents on ADC / conjugate language even without modalities[]", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-01-01", modality: ["adc"], title: "ADC buy 1" }),
      deal({ id: "b", date: "2026-04-01", modality: ["adc"], title: "ADC buy 2" }),
      deal({ id: "c", date: "2026-08-01", modality: ["adc"], title: "ADC buy 3" }),
    ];
    const interest = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const hits = matchPatentsToInterest(
      [
        {
          number: "WO2024000001",
          title: "ANTIBODY DRUG CONJUGATE COMPRISING NMT INHIBITOR AND ITS USE",
          families: ["conjugate"],
          technology: { en: "Antibody-drug conjugate platform", it: "" },
        },
        {
          number: "WO2024000002",
          title: "Unrelated mechanical fastener assembly",
          families: [],
        },
      ],
      interest,
    );
    expect(hits.some((h) => h.id === "WO2024000001")).toBe(true);
    expect(hits.find((h) => h.id === "WO2024000001")!.modalities).toContain("adc");
    expect(hits.some((h) => h.id === "WO2024000002")).toBe(false);
  });

  it("keeps only bispecific rows when that modality chip is selected", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-01-01", modality: ["bispecific"], title: "Bi 1" }),
      deal({ id: "b", date: "2026-04-01", modality: ["bispecific"], title: "Bi 2" }),
      deal({ id: "c", date: "2026-07-01", modality: ["bispecific"], title: "Bi 3" }),
      deal({
        id: "d",
        date: "2026-02-01",
        modality: ["adc"],
        therapeuticArea: "Immunology",
        title: "ADC immuno",
      }),
      deal({
        id: "e",
        date: "2025-02-01",
        modality: ["adc"],
        therapeuticArea: "Immunology",
        title: "ADC immuno prior",
      }),
    ];
    const interest = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const bi = interest.themes.find((t) => t.axis === "modality" && t.key === "bispecific");
    expect(bi).toBeTruthy();

    const companies: PlatformCompany[] = [
      { name: "BiSpecific Co", modalities: ["bispecific"] } as PlatformCompany,
      {
        name: "Cytospire Engagers",
        webSnippet: "Portfolio of next generation immune cell engagers for oncology.",
      } as PlatformCompany,
      {
        name: "AdcOnly",
        modalities: ["adc"],
        vertical: "immuno_derm",
        indication: { en: "psoriasis", it: "psoriasi" },
      } as PlatformCompany,
    ];
    const startups = matchStartupsToInterest(companies, interest);
    expect(
      startups.filter((h) => matchBelongsToTheme(h, bi!)).map((h) => h.name).sort(),
    ).toEqual(["BiSpecific Co", "Cytospire Engagers"]);

    const patents = matchPatentsToInterest(
      [
        {
          number: "WO-BI",
          title: "Bispecific T-cell engager for solid tumors",
          families: [],
        },
        {
          number: "WO-ADC",
          title: "Advancing antibody-drug conjugates for immunology",
          families: ["conjugate"],
        },
      ],
      interest,
    );
    const biPatents = patents.filter((h) => matchBelongsToTheme(h, bi!));
    expect(biPatents.map((h) => h.id)).toEqual(["WO-BI"]);
    // "advancing" must not falsely tag ADC as bispecific via short substrings.
    expect(patents.find((h) => h.id === "WO-ADC")?.modalities || []).not.toContain("bispecific");
  });

  it("keeps oncology primary over incidental diabetes mentions (Continuity-style)", () => {
    const deals: VcTractionDeal[] = [
      deal({
        id: "o1",
        date: "2026-01-01",
        modality: ["cell_therapy"],
        therapeuticArea: "Oncology",
        title: "Oncology deal 1",
      }),
      deal({
        id: "o2",
        date: "2026-04-01",
        modality: ["cell_therapy"],
        therapeuticArea: "Oncology",
        title: "Oncology deal 2",
      }),
      deal({
        id: "d1",
        date: "2026-02-01",
        modality: ["peptide"],
        therapeuticArea: "Metabolic",
        title: "Obesity GLP-1",
      }),
      deal({
        id: "d2",
        date: "2026-05-01",
        modality: ["peptide"],
        therapeuticArea: "Metabolic",
        title: "Type 2 diabetes",
      }),
      deal({
        id: "d3",
        date: "2025-03-01",
        modality: ["peptide"],
        therapeuticArea: "Metabolic",
        title: "Obesity prior",
      }),
    ];
    const interest = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const diabetes = interest.themes.find(
      (t) => t.axis === "area" && t.key === "diabetes_obesity",
    );
    const oncology = interest.themes.find((t) => t.axis === "area" && t.key === "oncology");
    expect(diabetes || oncology).toBeTruthy();

    const companies: PlatformCompany[] = [
      {
        name: "CONTINUITY BIOSCIENCES S.R.L.",
        vertical: "oncology",
        modalities: ["cell_therapy"],
        country: "it",
        developmentStage: "phase1",
        clinicalPrimary: {
          nctId: "NCT00000001",
          phase: "Phase 1",
          status: "Recruiting",
        },
        indication: {
          en: "NDES for breast cancer, pancreatic cancer, and oral cavity cancer; delivery systems for type 1 diabetes and HIV",
          it: "",
        },
        valueProposition: {
          en: "Precision drug delivery platforms for oncology, cell therapy, and chronic diseases",
          it: "",
        },
      } as PlatformCompany,
    ];
    const hits = matchStartupsToInterest(companies, interest);
    const hit = hits.find((h) => h.name.startsWith("CONTINUITY"));
    expect(hit).toBeTruthy();
    expect(hit!.area).toBe("oncology");
    expect(hit!.clinical).toBe(true);
    expect(hit!.matchedThemes.some((m) => m.axis === "area" && m.key === "diabetes_obesity")).toBe(
      false,
    );
    if (diabetes) {
      expect(matchBelongsToTheme(hit!, diabetes)).toBe(false);
    }
    if (oncology) {
      expect(matchBelongsToTheme(hit!, oncology)).toBe(true);
    }
  });

  it("exposes relatedPatentNumbers on startup matches", () => {
    const deals: VcTractionDeal[] = [
      deal({ id: "a", date: "2026-01-01", modality: ["adc"], title: "ADC 1" }),
      deal({ id: "b", date: "2026-05-01", modality: ["adc"], title: "ADC 2" }),
    ];
    const interest = buildTractionInterestMap(deals, {
      focusYear: 2026,
      priorYears: [2023, 2024, 2025],
    });
    const hits = matchStartupsToInterest(
      [
        {
          name: "AdcBio",
          modalities: ["adc"],
          patentNumbers: ["WO2024123456", "EP4012345"],
        } as PlatformCompany,
      ],
      interest,
    );
    expect(hits[0]?.relatedPatentNumbers).toEqual(["WO2024123456", "EP4012345"]);
  });
});

function theme(partial: Pick<InterestTheme, "axis" | "key" | "label">): InterestTheme {
  return {
    tag: "enduring",
    focusDeals: 1,
    priorDeals: 1,
    focusValueUsd: 0,
    priorValueUsd: 0,
    lift: 1,
    hotToday: false,
    sampleDealIds: [],
    ...partial,
  };
}

describe("buildSpaceInterestYearSeries", () => {
  const peptide = theme({ axis: "modality", key: "peptide", label: "Peptide" });

  it("counts deal capital and count per year, and ignores other spaces", () => {
    const series = buildSpaceInterestYearSeries({
      theme: peptide,
      startYear: 2019,
      endYear: 2021,
      deals: [
        deal({
          id: "p19",
          date: "2019-04-01",
          modality: ["peptide"],
          valueUsd: 2_000_000_000,
          upfrontUsd: 200_000_000,
        }),
        deal({
          id: "p20",
          date: "2020-06-01",
          modality: ["peptide"],
          upfrontUsd: 5_000_000,
        }),
        deal({
          id: "other",
          date: "2020-06-01",
          modality: ["antibody"],
          valueUsd: 9_000_000_000,
        }),
        deal({
          id: "old",
          date: "2018-01-01",
          modality: ["peptide"],
          valueUsd: 1_000_000,
        }),
      ],
    });
    expect(series.map((p) => p.year)).toEqual([2019, 2020, 2021]);
    expect(series[0]).toMatchObject({ deals: 1, valueUsd: 2_000_000_000 });
    expect(series[1]).toMatchObject({ deals: 1, valueUsd: 5_000_000 });
    expect(series[2]).toMatchObject({ deals: 0, valueUsd: 0 });
  });

  it("does not plot desk patents on the Path chart without a census", () => {
    const series = buildSpaceInterestYearSeries({
      theme: peptide,
      startYear: 2019,
      endYear: 2026,
      deals: [],
      patents: [
        { number: "WO-OLD", title: "Unrelated fastener", year: 2021 },
        { number: "WO-PEP", title: "Cyclic peptide inhibitor of KRAS", year: 2023 },
        { number: "WO-LATER", title: "Unrelated assay method", year: 2024 },
        { number: "WO-UNDATED", title: "Peptide conjugate", year: null },
      ],
      papers: [
        { title: "Antibody review", year: 2025 },
        { title: "Oral peptide for oncology", publishedDate: "2026-02-01" },
      ],
    });
    const byYear = Object.fromEntries(series.map((p) => [p.year, p]));
    // Desk patents must not become a fake worldwide patent series.
    expect(byYear[2019]?.patents).toBeNull();
    expect(byYear[2021]?.patents).toBeNull();
    expect(byYear[2023]?.patents).toBeNull();
    expect(byYear[2024]?.patents).toBeNull();
    expect(byYear[2024]?.papers).toBeNull();
    expect(byYear[2025]?.papers).toBe(0);
    expect(byYear[2026]?.papers).toBe(1);
  });

  it("prefers OpenAlex space×year census for the paper line from 2019", () => {
    const series = buildSpaceInterestYearSeries({
      theme: peptide,
      startYear: 2019,
      endYear: 2026,
      deals: [],
      papers: [{ title: "Oral peptide for oncology", year: 2026 }],
      censusPaperByYear: {
        "2019": 40,
        "2020": 55,
        "2021": 60,
        "2022": 70,
        "2023": 80,
        "2024": 90,
        "2025": 100,
        "2026": 110,
      },
      censusPaperYearFrom: 2019,
      censusPaperYearTo: 2026,
    });
    expect(series.map((p) => p.papers)).toEqual([40, 55, 60, 70, 80, 90, 100, 110]);
  });

  it("prefers Google Patents GB/IT census for the patent line and counts start-ups by incorp year", () => {
    const series = buildSpaceInterestYearSeries({
      theme: peptide,
      startYear: 2019,
      endYear: 2022,
      deals: [],
      patents: [{ number: "WO-PEP", title: "Cyclic peptide inhibitor", year: 2020 }],
      startups: [
        { eventDate: "2019-04-01" },
        { eventDate: "2019-11-01" },
        { eventDate: "2021" },
        { eventDate: null },
      ],
      censusPatentByYear: {
        "2019": { global: 900, uk: 10, it: 2, total: 900 },
        "2020": { global: 950, uk: 8, it: 1, total: 950 },
        "2021": 15,
        "2022": { global: 1100, uk: 4, it: 0, total: 1100 },
      },
      censusPatentYearFrom: 2019,
      censusPatentYearTo: 2022,
    });
    expect(series.map((p) => p.patents)).toEqual([900, 950, 15, 1100]);
    expect(series.map((p) => p.startups)).toEqual([2, 0, 1, 0]);
  });

  it("maps precision-oncology technology chips onto the oncology census key", () => {
    expect(
      themeCensusKeys(
        theme({ axis: "technology", key: "precision oncology", label: "precision oncology" }),
      ),
    ).toContain("area:oncology");
  });

  it("exposes patent-cliff indications as a third clickable block", () => {
    const map = buildTractionInterestMap(
      [
        deal({
          id: "onc1",
          date: "2026-03-01",
          therapeuticArea: "Oncology & Haem-onc",
          indications: ["NSCLC"],
          valueUsd: 5e8,
        }),
        deal({
          id: "onc2",
          date: "2024-06-01",
          therapeuticArea: "Oncology",
          indications: ["breast cancer"],
          valueUsd: 2e8,
        }),
      ],
      { focusYear: 2026, priorYears: [2024, 2025] },
    );
    expect(map.cliffAreas.length).toBeGreaterThan(5);
    const onc = map.cliffAreas.find((t) => t.key === "oncology");
    expect(onc).toBeTruthy();
    expect(onc!.fromCliff).toBe(true);
    expect(onc!.label).toMatch(/Oncology/i);
    // Same Top 6 sunburst total ($107.5bn), not the wider cliff TA ($142.8bn).
    expect(onc!.cliffRiskUsd).toBeCloseTo(107.5e9, -7);
    const alz = map.cliffAreas.find((t) => t.key === "alzheimer");
    expect(alz).toBeTruthy();
    expect(alz!.fromCliff).toBe(true);
    expect(alz!.axis).toBe("area");
    expect(alz!.label).toMatch(/Alzheimer/i);
    expect(alz!.cliffRiskUsd).toBeCloseTo(7.0e9, -7);
    expect(dealMatchesInterestTheme(
      deal({
        id: "x",
        date: "2026-01-01",
        therapeuticArea: "Oncology & Haem-onc",
        indications: ["lung"],
      }),
      onc!,
    )).toBe(true);

    const bands = uniqueInterestBands(map);
    const ids = [
      ...bands.enduring,
      ...bands.surging,
      ...bands.emerging,
    ].map((t) => `${t.axis}:${t.key}`);
    expect(new Set(ids).size).toBe(ids.length);
    const oncBand =
      bands.enduring.find((t) => t.key === "oncology") ||
      bands.surging.find((t) => t.key === "oncology") ||
      bands.emerging.find((t) => t.key === "oncology");
    expect(oncBand).toBeTruthy();
    expect(oncBand!.cliffRiskUsd).toBeCloseTo(107.5e9, -7);
    expect(bands.enduring.filter((t) => t.key === "oncology").length +
      bands.surging.filter((t) => t.key === "oncology").length +
      bands.emerging.filter((t) => t.key === "oncology").length).toBe(1);
  });

  it("folds raw obesity indication chips onto the diabetes_obesity census", () => {
    const obese = theme({ axis: "area", key: "obesity", label: "obesity" });
    expect(themeCensusKeys(obese)).toContain("area:diabetes_obesity");
    const series = buildSpaceInterestYearSeries({
      theme: obese,
      startYear: 2024,
      endYear: 2025,
      deals: [],
      censusPaperByYear: { "2024": 32000, "2025": 31000 },
      censusPaperYearFrom: 2019,
      censusPaperYearTo: 2026,
      censusClinicalByYear: {
        "2024": { n1_4: 100, n3_4: 40, m: 0.4 },
        "2025": { n1_4: 110, n3_4: 44, m: 0.4 },
      },
      censusClinicalYearFrom: 2019,
      censusClinicalYearTo: 2026,
    });
    expect(series.map((p) => p.papers)).toEqual([32000, 31000]);
    expect(series.every((p) => p.clinicalM != null && p.clinicalM > 0)).toBe(true);
  });

  it("collapses indication obesity into the Diabetes & obesity area theme", () => {
    const map = buildTractionInterestMap(
      [
        deal({
          id: "carmot",
          date: "2026-03-01",
          therapeuticArea: "Diabetes & Obesity",
          indications: ["obesity", "type 2 diabetes"],
          technologies: ["GLP-1", "GIP"],
          valueUsd: 2.1e9,
        }),
        deal({
          id: "versanis",
          date: "2024-07-01",
          therapeuticArea: "Diabetes & Obesity",
          indications: ["obesity"],
          technologies: ["antibody"],
          valueUsd: 3.1e9,
        }),
        deal({
          id: "haya",
          date: "2025-02-01",
          therapeuticArea: "Diabetes & Obesity",
          indications: ["obesity", "diabetes"],
          technologies: ["RNA_therapeutics"],
          valueUsd: 1e9,
        }),
      ],
      { focusYear: 2026, priorYears: [2024, 2025] },
    );
    expect(map.themes.some((t) => t.axis === "area" && t.key === "obesity")).toBe(false);
    const diabetes = map.themes.find((t) => t.axis === "area" && t.key === "diabetes_obesity");
    expect(diabetes).toBeTruthy();
    expect(diabetes!.focusDeals + diabetes!.priorDeals).toBeGreaterThanOrEqual(3);
  });

  it("expands solid tumors into indication terms and matches breast-cancer text", () => {
    const solid = theme({
      axis: "technology",
      key: "solid tumors",
      label: "solid tumors",
    });
    expect(themeCensusKeys(solid)).toContain("area:oncology");
    const terms = themeIndicationSearchTerms(solid);
    expect(terms.some((t) => t.includes("breast"))).toBe(true);
    expect(deskTextMatchesTheme(solid, "HER2 ADC for metastatic breast cancer")).toBe(true);
    expect(deskTextMatchesTheme(solid, "unrelated agricultural drone")).toBe(false);
  });

  it("expands oncology area umbrella the same way", () => {
    const onc = theme({ axis: "area", key: "oncology", label: "Oncology & haem-onc" });
    expect(deskTextMatchesTheme(onc, "Phase 2 NSCLC pembrolizumab study")).toBe(true);
    expect(deskTextMatchesTheme(onc, "multiple myeloma BCMA CAR-T")).toBe(true);
  });

  it("keeps a start-up line (zeros) and leaves patents null without a census", () => {
    const series = buildSpaceInterestYearSeries({
      theme: peptide,
      startYear: 2019,
      endYear: 2021,
      deals: [],
    });
    expect(series.map((p) => p.startups)).toEqual([0, 0, 0]);
    expect(series.map((p) => p.patents)).toEqual([null, null, null]);
  });

  it("can plot UK / IT / global patent census slices", () => {
    const base = {
      theme: peptide,
      startYear: 2019 as const,
      endYear: 2020 as const,
      deals: [] as VcTractionDeal[],
      censusPatentByYear: {
        "2019": { global: 900, uk: 10, it: 2, total: 900 },
        "2020": { global: 950, uk: 8, it: 1, total: 950 },
      },
      censusPatentYearFrom: 2019,
      censusPatentYearTo: 2020,
    };
    expect(
      buildSpaceInterestYearSeries({ ...base, censusPatentCountry: "uk" }).map((p) => p.patents),
    ).toEqual([10, 8]);
    expect(
      buildSpaceInterestYearSeries({ ...base, censusPatentCountry: "it" }).map((p) => p.patents),
    ).toEqual([2, 1]);
    expect(
      buildSpaceInterestYearSeries({ ...base, censusPatentCountry: "global" }).map((p) => p.patents),
    ).toEqual([900, 950]);
  });

  it("keeps an oncology deal on the area series", () => {
    const series = buildSpaceInterestYearSeries({
      theme: theme({ axis: "area", key: "oncology", label: "Oncology" }),
      startYear: 2024,
      endYear: 2024,
      deals: [
        deal({
          id: "onc",
          date: "2024-03-01",
          therapeuticArea: "Oncology",
          valueUsd: 40_000_000,
        }),
        deal({
          id: "inf",
          date: "2024-03-01",
          therapeuticArea: "Infectious diseases",
          valueUsd: 10_000_000,
        }),
      ],
    });
    expect(series[0]).toMatchObject({ deals: 1, valueUsd: 40_000_000 });
  });

  it("plots ClinicalTrials.gov maturity M = (n3+n4)/(n1..n4)", () => {
    expect(clinicalMaturityFromCell({ n1_4: 100, n3_4: 25, m: 0.25 })).toBe(0.25);
    expect(clinicalMaturityFromCell({ n1_4: 0, n3_4: 0 })).toBe(null);
    const series = buildSpaceInterestYearSeries({
      theme: peptide,
      startYear: 2019,
      endYear: 2020,
      deals: [],
      censusClinicalByYear: {
        "2019": { n1_4: 1313, n3_4: 444, m: 0.3382 },
        "2020": { n1_4: 1200, n3_4: 300, m: 0.25 },
      },
      censusClinicalYearFrom: 2019,
      censusClinicalYearTo: 2020,
    });
    expect(series.map((p) => p.clinicalM)).toEqual([0.3382, 0.25]);
  });
});
