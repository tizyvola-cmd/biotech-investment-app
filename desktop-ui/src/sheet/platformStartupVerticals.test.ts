import { describe, expect, it } from "vitest";
import {
  classifyAreaFromText,
  classifyStartupActivityKind,
  classifyStartupArea,
  classifyStartupVerticalDecision,
  deskTreatmentModalitiesFromActivity,
  modalitiesFromTextHeuristic,
  modalitiesWithPlatformFallback,
  normalizeStartupDeskCountry,
  normalizeStartupModalityId,
  startupDisplayCountry,
  startupModalities,
  startupVisibleOnTab,
  startupWebsiteBrand,
  startupWebsiteBrandMismatch,
} from "./platformStartupVerticals";
import {
  companyIndicationForTable,
  isClinicalStageCompany,
  modalitiesOfPatent,
  modalitiesOfText,
  type PlatformCompany,
  type PlatformPatent,
} from "./modalityPlatformPatentScreen";

function company(partial: Partial<PlatformCompany> & { name: string }): PlatformCompany {
  return { id: partial.name, status: "active", ...partial };
}

describe("classifyStartupActivityKind", () => {
  it("keeps a contract research organisation out of therapeutics", () => {
    const cro = company({
      name: "preclinics",
      therapeuticArea: "oncology",
      valueProposition: { en: "Preclinical Contract Research", it: "Ricerca preclinica conto terzi" },
      pipeline: {
        en: "The company does not have an internal therapeutic pipeline; it provides R&D infrastructure and analytical services to third-party pharmaceutical and biotech clients.",
        it: "",
      },
      leadCandidate: "N/A (CRO)",
      technology: {
        en: "preclinics is a preclinical contract research organization supporting drug discovery programs with regulated in-vivo studies, bioanalytics, and custom antibody development.",
        it: "",
      },
      indications: ["oncology"],
    });
    expect(classifyStartupActivityKind(cro)).toBe("other");
  });

  it("keeps a drug developer in therapeutics when it only mentions hiring a CRO", () => {
    const developer = company({
      name: "OncoLead Therapeutics",
      valueProposition: { en: "Antibody-drug conjugate for breast cancer", it: "" },
      pipeline: { en: "Lead ADC in phase 1. Manufacturing is outsourced to a CRO.", it: "" },
      technology: { en: "Antibody-drug conjugate", it: "" },
    });
    expect(classifyStartupActivityKind(developer)).toBe("therapeutics");
  });
});

describe("bispecific modality", () => {
  it("maps BiTE / TCE / immune cell engager language onto bispecific", () => {
    expect(normalizeStartupModalityId("bispecific antibody")).toBe("bispecific");
    expect(normalizeStartupModalityId("T-cell engager")).toBe("bispecific");
    expect(normalizeStartupModalityId("BiTE")).toBe("bispecific");
    const engager = company({
      name: "CYTOSPIRE THERAPEUTICS LIMITED",
      country: "uk",
      webSnippet:
        "Cytospire Therapeutics is bringing forward a portfolio of next generation immune cell engagers.",
      technology: {
        en: "Next generation immune cell engagers for solid tumours",
        it: "",
      },
    });
    expect(startupModalities(engager)).toContain("bispecific");
  });

  it("does not treat LYME-BITE / GOOD BITES names as BiTE", () => {
    expect(startupModalities(company({ name: "LYME-BITE LIMITED", country: "uk" }))).not.toContain(
      "bispecific",
    );
    expect(
      startupModalities(
        company({ name: "GOOD BITES GROUP SOCIETA' A RESPONSABILITA' LIMITATA", country: "it" }),
      ),
    ).not.toContain("bispecific");
  });
});

describe("digital_health modality", () => {
  it("maps app / digital health / AI health labels", () => {
    expect(normalizeStartupModalityId("digital_health")).toBe("digital_health");
    expect(normalizeStartupModalityId("Digital Health")).toBe("digital_health");
    expect(normalizeStartupModalityId("Digital Health / AI")).toBe("digital_health");
    expect(normalizeStartupModalityId("mobile app")).toBe("digital_health");
    expect(normalizeStartupModalityId("app")).toBe("digital_health");
    expect(normalizeStartupModalityId("application")).toBeNull();
  });

  it("classifies start-ups that mention an app as Digital Health", () => {
    const row = company({
      name: "CarePath Soft",
      technology: {
        en: "Mobile app for oncology adherence and remote symptom tracking",
        it: "",
      },
      valueProposition: { en: "Digital health companion for cancer patients", it: "" },
    });
    expect(startupModalities(row)).toContain("digital_health");
  });

  it("screens name-only AI / Digital Health newcos out of No modality", () => {
    const digital = company({
      name: "DIGITAL HEALTH SOLUTIONS LTD",
      country: "uk",
      source: "companies_house",
      status: "active",
    });
    expect(startupModalities(digital)).toEqual(["digital_health"]);
    expect(classifyStartupActivityKind(digital)).toBe("therapeutics");
    expect(startupVisibleOnTab(digital)).toBe(true);

    const ai = company({
      name: "AI HEALTH TECHNOLOGIES LIMITED",
      country: "uk",
      source: "companies_house",
      status: "active",
    });
    expect(startupModalities(ai)).toEqual(["digital_health"]);
    expect(startupVisibleOnTab(ai)).toBe(true);

    const dally = company({
      name: "DALLY THERAPEUTICS S.R.L.",
      country: "it",
      source: "startup_innovative",
      status: "active",
      sectorFlag: "out_of_scope",
      webSnippet: "Dally è l’app per la salute e il diabete: gestisci glicemia e terapie.",
      developmentStage: "clinical",
    });
    expect(startupModalities(dally)).toEqual(["digital_health"]);
    expect(startupVisibleOnTab(dally)).toBe(true);
  });

  it("does not treat patent 'application' prose as Digital Health", () => {
    const row = company({
      name: "ChemCo",
      technology: {
        en: "The present application discloses a novel kinase inhibitor for solid tumors",
        it: "",
      },
    });
    expect(startupModalities(row)).not.toContain("digital_health");
    expect(startupModalities(row)).toContain("small_mol");
  });
});

describe("platform as modality", () => {
  it("normalizes platform technology labels", () => {
    expect(normalizeStartupModalityId("platform")).toBe("platform");
    expect(normalizeStartupModalityId("Platform technology")).toBe("platform");
  });

  it("promotes platform-bucket rows with no treatment modality", () => {
    expect(modalitiesWithPlatformFallback([], "platform")).toEqual(["platform"]);
    expect(modalitiesWithPlatformFallback(["adc"], "platform")).toEqual(["adc"]);
    expect(modalitiesWithPlatformFallback([], "oncology")).toEqual([]);
  });

  it("classifies enabling-tech companies as platform modality", () => {
    const row = company({
      name: "Modular Linker Labs",
      technology: {
        en: "Modular platform technology for site-specific conjugation across multiple drugs",
        it: "",
      },
      valueProposition: { en: "Reusable linker-payload platform", it: "" },
    });
    expect(startupModalities(row)).toEqual(["platform"]);
  });
});

describe("Gate 1 classify unknown / visibility", () => {
  it("returns unknown when there is no disease and no platform cue", () => {
    const row = company({
      name: "PHARMA RESEARCH SOCIETA' A RESPONSABILITA' LIMITATA SEMPLIFICATA",
      vertical: "platform",
      sicCodes: ["721010"],
    });
    const d = classifyStartupVerticalDecision(row);
    expect(d.vertical).toBe("unknown");
    expect(d.verticalSource).toBe("none");
    expect(startupVisibleOnTab(row)).toBe(false);
  });

  it("keeps platform only with an explicit positive cue", () => {
    const row = company({
      name: "Linker Works",
      technology: { en: "Modular platform technology for conjugation across multiple drugs", it: "" },
    });
    const d = classifyStartupVerticalDecision(row);
    expect(d.vertical).toBe("platform");
    expect(d.verticalSource).toBe("platform_cue");
    expect(startupVisibleOnTab(row)).toBe(true);
  });

  it("hides out_of_scope and inactive rows", () => {
    expect(
      startupVisibleOnTab(
        company({ name: "X-NANO", vertical: "oncology", sectorFlag: "out_of_scope" }),
      ),
    ).toBe(false);
    expect(
      startupVisibleOnTab(
        company({ name: "LENTINI", vertical: "oncology", status: "inactive" }),
      ),
    ).toBe(false);
  });
});

describe("classifyAreaFromText", () => {
  it("maps obesity / GLP-1 fragments onto diabetes_obesity", () => {
    expect(classifyAreaFromText("obesity")).toBe("diabetes_obesity");
    expect(classifyAreaFromText("obesità")).toBe("diabetes_obesity");
    expect(classifyAreaFromText("GLP-1 agonist")).toBe("diabetes_obesity");
    expect(classifyAreaFromText("type 2 diabetes")).toBe("diabetes_obesity");
  });
});

describe("US Form D desk visibility", () => {
  it("keeps Form D rows visible and as therapeutics while vertical enrich is pending", () => {
    const row = company({
      name: "Frontier Bio Corp",
      country: "us",
      source: "us_sec_form_d",
      status: "active",
      incorporatedOn: "2026-11-10",
    });
    expect(normalizeStartupDeskCountry(row.country)).toBe("us");
    expect(startupVisibleOnTab(row)).toBe(true);
    expect(classifyStartupActivityKind(row)).toBe("therapeutics");
  });
});

describe("startup desk hub countries", () => {
  it("normalizes FR/DE/DK/NL and other formation hubs", () => {
    expect(normalizeStartupDeskCountry("fr")).toBe("fr");
    expect(normalizeStartupDeskCountry("Germany")).toBe("de");
    expect(normalizeStartupDeskCountry("denmark")).toBe("dk");
    expect(normalizeStartupDeskCountry("netherlands")).toBe("nl");
    expect(normalizeStartupDeskCountry("switzerland")).toBe("ch");
    expect(normalizeStartupDeskCountry("israel")).toBe("il");
    expect(normalizeStartupDeskCountry("singapore")).toBe("sg");
  });
});

describe("Cartesian-style foreign website on IT registry", () => {
  it("shows US not IT; website clinical-stage alone is not rose clinical", () => {
    const row = company({
      name: "CARTESIAN S.R.L.",
      country: "it",
      website: "www.cartesiantherapeutics.com/",
      webSnippet:
        "Leaders in mRNA Cell Therapy Cartesian Therapeutics is a clinical-stage company pioneering mRNA cell therapies for the treatment of autoimmune diseases.",
      developmentStage: "clinical",
      technology: {
        en: "Cartesian Therapeutics is a clinical-stage company pioneering mRNA cell therapies",
        it: "",
      },
    });
    expect(startupDisplayCountry(row)).toBe("us");
    expect(isClinicalStageCompany(row)).toBe(false);
  });

  it("keeps a genuine Italian site as IT", () => {
    const row = company({
      name: "BIO NOVA S.R.L.",
      country: "it",
      website: "https://www.bionova.it",
      webSnippet: "Biotech spin-off a Milano, Italia.",
      developmentStage: "preclinical",
    });
    expect(startupDisplayCountry(row)).toBe("it");
    expect(isClinicalStageCompany(row)).toBe(false);
  });
});

describe("Nano Research / BlueWillow name clash", () => {
  it("separates Italian registry name from US website brand and shows US", () => {
    const row = company({
      name: "NANO RESEARCH INSTITUTE S.R.L.",
      country: "it",
      website: "https://bluewillow.com/",
      webSnippet:
        "Home – BlueWillow Biologics · BlueWillow Biologics’ NanoVax technology is a clinical-stage intranasal adjuvant. Phase I Clinical Trial.",
      developmentStage: "phase1",
      sectorFlag: "out_of_scope",
    });
    expect(startupWebsiteBrandMismatch(row)).toBe(true);
    expect(String(startupWebsiteBrand(row) || "").toLowerCase()).toMatch(/bluewillow/);
    expect(startupDisplayCountry(row)).toBe("us");
    // Phase I on the website without a CT.gov NCT as sponsor → not rose clinical.
    expect(isClinicalStageCompany(row)).toBe(false);
    expect(startupVisibleOnTab(row)).toBe(true);
  });
});

describe("Rubedo lead product area + clinical chrome", () => {
  const rubedo = () =>
    company({
      name: "RUBEDO LIFE SCIENCES ITALY S.R.L.",
      country: "it",
      website: "https://www.rubedolife.com",
      webSnippet:
        "Rubedo is a clinical stage biotech that discovers and develops medicines to keep you biologically young.",
      developmentStage: "phase2",
      clinicalCount: 1,
      therapeuticArea: "oncology",
      indications: ["oncology", "psoriasis", "atopic dermatitis", "multiple sclerosis"],
      indication: { en: "Actinic Keratosis (AK)", it: "Actinic Keratosis (AK)" },
      sectorFlag: "out_of_scope",
      clinicalPrimary: {
        nctId: "NCT07340697",
        briefTitle: "Evaluate RLS-1496 Topical Cream for Actinic Keratosis",
        phase: "Phase 1, Phase 2",
        conditions: ["Actinic Keratosis (AK)"],
        indication: "Actinic Keratosis (AK)",
        interventions: ["RLS-1496 1.0% cream"],
        leadSponsor: "Rubedo Life Sciences, Inc.",
      },
    });

  it("uses lead CT.gov indication for area, not stale oncology", () => {
    expect(classifyStartupArea(rubedo())).toBe("immuno_derm");
  });

  it("shows Actinic Keratosis as the table indication", () => {
    const row = rubedo();
    const read = companyIndicationForTable({
      indication: row.indication,
      indications: row.indications,
      therapeuticArea: row.therapeuticArea,
      clinicalPrimary: row.clinicalPrimary,
      companyName: row.name,
      lang: "en",
    });
    expect(read.label.toLowerCase()).toContain("actinic");
    expect(read.label.toLowerCase()).not.toContain("oncology");
  });

  it("is clinical, visible, and US (not IT) on the Path/search card", () => {
    const row = rubedo();
    expect(isClinicalStageCompany(row)).toBe(true);
    expect(startupVisibleOnTab(row)).toBe(true);
    expect(startupDisplayCountry(row)).toBe("us");
  });
});

describe("ADC vs antibody / small-molecule payload noise", () => {
  const endometrialTitle =
    "The clinical landscape of antibody-drug conjugates in endometrial cancer";
  const endometrialAbs =
    "Antibody-drug conjugates consist of a high-affinity antibody linked to a cytotoxic payload through a stable linker. We also briefly comment on resistance mechanisms and different payloads in antibody-drug conjugate therapy for endometrial cancer.";

  it("classifies endometrial ADC clinical landscape as ADC only", () => {
    const blob = `${endometrialTitle}\n${endometrialAbs}`;
    expect(modalitiesFromTextHeuristic(blob)).toEqual(["adc"]);
    expect(deskTreatmentModalitiesFromActivity(blob, ["protein", "small_mol"], null)).toEqual([
      "adc",
    ]);
    expect(normalizeStartupModalityId("antibody-drug conjugate")).toBe("adc");
  });

  it("does not dual-tag CoM protein+small_mol for ADC conjugate prose", () => {
    const blob = `${endometrialTitle}\n${endometrialAbs}`;
    expect(modalitiesOfText(blob)).toEqual(["protein"]);
  });
});

describe("NK / cell-product vs incidental antibody-in-claim", () => {
  const claimDump =
    "5) The method according to claim 3 or 4 wherein the pharmacological inhibitor is at least one molecule and/or compound and/or active ingredient capable of inactivating the transcriptional factor C/EBP and a mixture thereof and/or at least one antibody that inactivates the transcriptional factor C/EBP.";

  it("prefers cell_therapy over antibody when title is Enhanced NK cells", () => {
    const blob = `Enhanced nk cells for cancer immunotherapy\n${claimDump}`;
    expect(modalitiesFromTextHeuristic(blob)).toEqual(["cell_therapy"]);
    expect(normalizeStartupModalityId("protein")).toBe("antibody");
    expect(
      deskTreatmentModalitiesFromActivity(blob, ["protein"], null),
    ).toEqual(["cell_therapy"]);
  });

  it("does not tag CoM protein from antibody claim noise on an NK title", () => {
    const patent = {
      number: "WO2026104968",
      year: 2026,
      title: "Enhanced nk cells for cancer immunotherapy",
      short: { en: "Enhanced NK cells", it: "NK potenziate" },
      href: "#",
      families: [],
      technology: { en: claimDump, it: claimDump },
      indication: { en: claimDump.slice(0, 120), it: "" },
      valueProposition: { en: claimDump, it: claimDump },
    } as PlatformPatent;
    expect(modalitiesOfPatent(patent)).not.toContain("protein");
  });
});
