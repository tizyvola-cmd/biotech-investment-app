import { describe, expect, it } from "vitest";
import {
  PLATFORM_FAMILY_ORDER,
  PLATFORM_MODALITY_ORDER,
  PLATFORM_PATENTS,
  PLATFORM_PROFILES,
  PLATFORM_SCREEN_PAPERS,
  PLATFORM_UNIVERSITIES,
  deskPeopleForFamily,
  deskPeopleForModality,
  deskUniversitiesForFamily,
  deskUniversitiesForModality,
  inventorsForFamily,
  inventorsForPatent,
  modalitiesOfPatent,
  modalitiesOfText,
  clinicalStudyInPlay,
  developmentStageForCompany,
  patentInWindow,
  paperIsHighlyCited,
  paperIsReview,
  patentWorkKey,
  readableIndication,
  companyIndicationForTable,
} from "./modalityPlatformPatentScreen";

const NOW = new Date("2026-10-26T12:00:00Z");

describe("developmentStageForCompany", () => {
  it("calls a preclinical company clinical when a CT.gov study is still in play", () => {
    expect(clinicalStudyInPlay({ status: "RECRUITING", phase: "PHASE 1" })).toBe(true);
    expect(clinicalStudyInPlay({ status: "COMPLETED", phase: "PHASE 1" })).toBe(false);
    expect(
      developmentStageForCompany("preclinical", [
        { nctId: "NCT1", status: "RECRUITING", phase: "PHASE 1" },
      ]),
    ).toBe("phase1");
    expect(
      developmentStageForCompany("preclinical", [
        { nctId: "NCT1", status: "COMPLETED", phase: "PHASE 1" },
      ]),
    ).toBe("phase1");
    expect(
      developmentStageForCompany("phase2", [
        { nctId: "NCT2", status: "ACTIVE_NOT_RECRUITING", phase: "PHASE 2" },
      ]),
    ).toBe("phase2");
  });

  it("does not keep website Phase II without an NCT (Notovir)", () => {
    expect(developmentStageForCompany("phase2", [])).toBe("unknown");
    expect(developmentStageForCompany("clinical", [])).toBe("unknown");
    expect(developmentStageForCompany("preclinical", [])).toBe("preclinical");
  });
});

describe("paperIsHighlyCited", () => {
  it("stars the highly cited tail and leaves a typical paper unmarked", () => {
    expect(paperIsHighlyCited(20)).toBe(true);
    expect(paperIsHighlyCited(90)).toBe(true);
    expect(paperIsHighlyCited(19)).toBe(false);
    expect(paperIsHighlyCited(2)).toBe(false);
    expect(paperIsHighlyCited(0)).toBe(false);
    expect(paperIsHighlyCited(null)).toBe(false);
  });
});

describe("readableIndication", () => {
  it("drops the site menu and keeps the disease the company names", () => {
    const raw =
      "· TwinEidos TwinEidos TwinEidos About Us Where each patient meets its ideal twin model A biotech startup offering an end-to-end platform for personalized neuropsychiatry and neurotoxicology.";
    const read = readableIndication(raw, "TWINEIDOS S.R.L.");
    expect(read.label.toLowerCase()).toContain("neuropsychiatry");
    expect(read.label.toLowerCase()).not.toContain("about us");
    expect(read.full.toLowerCase()).toContain("ideal twin model");
  });

  it("rejects Italian homepage chrome mistaken for an indication", () => {
    const raw =
      "Expo Genesis – Studi tumorali Vai ai contenuti Homepage Chi Sono Protocollo Montilla Pubblicazioni Contatti 347 3307706 Molecular Cancer Prevent Window Prevenire.";
    const read = readableIndication(raw, "EXPOGENESIS SOCIETA' A RESPONSABILITA' LIMITATA");
    expect(read.label).toBe("");
  });
});

describe("companyIndicationForTable", () => {
  it("skips team bios mistaken for indication and uses disease list", () => {
    const read = companyIndicationForTable({
      indication: {
        en: "Gianluca De Danieli Clinical Development & Business Manager Medical specialist in clinical and pre-clinical development.",
        it: "Gianluca De Danieli Clinical Development & Business Manager Medical specialist in clinical and pre-clinical development.",
      },
      indications: ["Alzheimer's disease", "oncology"],
      therapeuticArea: "alzheimer",
      companyName: "ALGELYX SRL",
      lang: "en",
    });
    expect(read.label.toLowerCase()).toContain("alzheimer");
    expect(read.label.toLowerCase()).not.toContain("gianluca");
  });

  it("falls back to oncology when indication is website chrome", () => {
    const read = companyIndicationForTable({
      indication: {
        en: "Expo Genesis – Studi tumorali Vai ai contenuti Homepage Chi Sono Contatti 347 3307706",
        it: "Expo Genesis – Studi tumorali Vai ai contenuti Homepage Chi Sono Contatti 347 3307706",
      },
      indications: ["oncology"],
      valueProposition: {
        en: "To provide predictive oncology services by identifying individual cancer risk factors.",
        it: "Fornire servizi di oncologia predittiva.",
      },
      therapeuticArea: "oncology",
      companyName: "EXPOGENESIS SOCIETA' A RESPONSABILITA' LIMITATA",
      lang: "en",
    });
    expect(read.label.toLowerCase()).toContain("oncology");
    expect(read.label.toLowerCase()).not.toContain("homepage");
  });
});

describe("patentWorkKey", () => {
  it("collapses the same title at one institute and keeps a different institute", () => {
    const cardiffA = patentWorkKey("Modified adenovirus", "Cardiff University");
    const cardiffB = patentWorkKey("Modified Adenovirus", "Cardiff University");
    const crick = patentWorkKey(
      "Determination of lymphocyte abundance in mixed samples",
      "Francis Crick Institute",
    );
    const ucl = patentWorkKey(
      "Determination of lymphocyte abundance in mixed samples",
      "University College London",
    );
    expect(cardiffA).toBe(cardiffB);
    expect(cardiffA).not.toBe("");
    expect(crick).not.toBe(ucl);
  });

  it("does not collapse a short generic title", () => {
    expect(patentWorkKey("Compounds", "University of Dundee")).toBe("");
    expect(patentWorkKey("Gene therapy", "Ospedale San Raffaele")).toBe("");
  });
});

describe("modality platform patent screen", () => {
  it("lists only university inventors of the screened filings", () => {
    const names = PLATFORM_UNIVERSITIES.flatMap((row) => row.inventors.map((person) => person.name));
    expect(names).toContain("Gianfranco Pasut");
    expect(names).toContain("Christian Celia");
    expect(names).toContain("Felisa Cilurzo");
    expect(names).not.toContain("Hiroki Yoshioka");
    const cilurzo = PLATFORM_UNIVERSITIES.find((row) => row.id === "chieti")?.inventors.find(
      (person) => person.id === "cilurzo",
    );
    expect(cilurzo?.patentNumbers).toEqual(["WO2021245547"]);
  });

  it("opens a technology card only for a filing inside five years", () => {
    const pasut = inventorsForFamily("all", NOW).find((person) => person.id === "pasut");
    expect(pasut?.patents.filter((patent) => patentInWindow(patent, NOW)).map((patent) => patent.number)).toEqual([
      "US12448488",
      "WO2021245547",
    ]);
    const sala = inventorsForFamily("conjugate", NOW).find((person) => person.id === "sala");
    expect(sala?.patents.map((patent) => patent.number)).toEqual(["WO2019197651"]);
    expect(patentInWindow(PLATFORM_PATENTS.find((patent) => patent.number === "WO2019197651")!, NOW)).toBe(false);
    for (const patent of PLATFORM_PATENTS) {
      expect(patent.indication.en.length).toBeGreaterThan(0);
      expect(patent.valueProposition.en.length).toBeGreaterThan(0);
    }
  });

  it("keeps the researcher bio on sourced counts and does not invent a founder", () => {
    expect(PLATFORM_PROFILES.pasut.hIndex).toBe(43);
    expect(PLATFORM_PROFILES.pasut.works).toBe(263);
    expect(PLATFORM_PROFILES.pasut.startups).toEqual([]);
    expect(PLATFORM_PROFILES.pasut.bio.en).toContain("13 patents");
    expect(PLATFORM_PROFILES.sala.startups.map((row) => row.founder)).toEqual([false]);
    expect(PLATFORM_PROFILES.giansanti.startups).toEqual([]);
    expect(PLATFORM_PROFILES.giansanti.bio.en.toLowerCase()).not.toContain("elypta");
  });

  it("has a UK barrier shuttle patent and still no Italian university patent on that family", () => {
    const barrier = inventorsForFamily("barrier", NOW);
    expect(barrier.map((person) => person.id)).toEqual(["battaglia"]);
    expect(barrier.every((person) => person.university.country === "uk")).toBe(true);
  });

  it("groups each patented technology under its categories", () => {
    const liposomes = inventorsForPatent("WO2021245547", NOW);
    expect(liposomes.map((person) => person.name).sort()).toEqual([
      "Christian Celia",
      "Donatella Paolino",
      "Donato Cosco",
      "Felisa Cilurzo",
      "Gianfranco Pasut",
      "Massimo Fresta",
    ]);
    expect(new Set(liposomes.map((person) => person.university.id)).size).toBe(3);
    expect(inventorsForPatent("US12448488", NOW).map((person) => person.id)).toEqual(["pasut"]);
    const byFamily = Object.fromEntries(
      PLATFORM_FAMILY_ORDER.map((family) => [
        family,
        PLATFORM_PATENTS.filter((patent) => patent.families.includes(family)).length,
      ]),
    );
    expect(byFamily).toEqual({
      conjugate: 8,
      linker: 1,
      payload: 0,
      carrier: 5,
      barrier: 1,
      half_life: 2,
    });
    for (const patent of PLATFORM_PATENTS) {
      expect(patent.families).toHaveLength(1);
    }
  });

  it("keeps UK and Italy on separate universities and leaves company inventors off the list", () => {
    const uk = PLATFORM_UNIVERSITIES.filter((row) => row.country === "uk").map((row) => row.id);
    const it = PLATFORM_UNIVERSITIES.filter((row) => row.country === "it").map((row) => row.id);
    expect(uk.sort()).toEqual(["cambridge", "edinburgh", "imperial", "liverpool", "oxford", "qmul", "ucl"]);
    expect(it.sort()).toEqual(["catanzaro", "chieti", "laquila", "padova", "sapienza", "siena", "torino"]);
    const names = PLATFORM_UNIVERSITIES.flatMap((row) => row.inventors.map((person) => person.name));
    expect(names).toContain("Edward W. Tate");
    expect(names).toContain("Benjamin G. Davis");
    expect(names).toContain("Maurizio Taddei");
    expect(names).not.toContain("Robin Carr");
    expect(names).not.toContain("Roberto Solari");
    expect(patentInWindow(PLATFORM_PATENTS.find((patent) => patent.number === "WO2024052684")!, NOW)).toBe(true);
    expect(patentInWindow(PLATFORM_PATENTS.find((patent) => patent.number === "WO2018178060")!, NOW)).toBe(false);
    expect(PLATFORM_PROFILES.bell.hIndex).toBeNull();
    expect(PLATFORM_PROFILES.bell.startups.map((row) => row.founder)).toEqual([false]);
  });

  it("keeps keyword papers off the patent cards", () => {
    const hrefs = PLATFORM_SCREEN_PAPERS.map((paper) => paper.href);
    expect(hrefs).toEqual([
      "https://doi.org/10.1039/d5sc06664f",
      "https://doi.org/10.1039/d5cc05824d",
      "https://doi.org/10.1039/d5na00675a",
      "https://doi.org/10.1038/s41467-024-53569-8",
      "https://doi.org/10.1021/acsptsci.4c00419",
      "https://doi.org/10.1007/s13346-024-01556-3",
      "https://doi.org/10.1016/j.esmorc.2026.100149",
    ]);
    for (const paper of PLATFORM_SCREEN_PAPERS) {
      expect(paper.year).toBeGreaterThanOrEqual(2024);
      expect(paper.note.en.length).toBeGreaterThan(0);
    }
    expect(PLATFORM_SCREEN_PAPERS.filter((paper) => paper.family === "linker").map((paper) => paper.place)).toEqual([
      "Cambridge",
      "Cambridge",
    ]);
    const names = PLATFORM_UNIVERSITIES.flatMap((row) => row.inventors.map((person) => person.name));
    expect(names).toContain("David R. Spring");
    expect(names).not.toContain("Tom O. McDonald");
    expect(hrefs.join(" ")).not.toContain("10.1016/j.jconrel.2024.01.025");
    expect(hrefs.join(" ")).not.toContain("10.1038/s41467-024-45666-5");
    const fresta = inventorsForPatent("WO2021245547", NOW).find((person) => person.id === "fresta");
    expect(fresta?.papers.map((paper) => paper.href)).toContain("https://doi.org/10.1007/s13346-024-01556-3");
  });

  it("uses the Top 6 desk drill-down: family universities include patent and paper hits", () => {
    const carrierUnis = deskUniversitiesForFamily("carrier", NOW).map((row) => row.name).sort();
    expect(carrierUnis).toEqual([
      "Imperial College London",
      "Sapienza Università di Roma",
      "University of Liverpool",
      "Università G. d’Annunzio Chieti–Pescara",
      "Università Magna Graecia di Catanzaro",
      "Università degli Studi di Padova",
      "Università di Torino",
    ]);
    const carrierPeople = deskPeopleForFamily("carrier", NOW);
    expect(carrierPeople.some((person) => person.name === "Tom O. McDonald")).toBe(true);
    expect(carrierPeople.some((person) => person.name === "Giulio Caracciolo")).toBe(true);
    const mcdonald = carrierPeople.find((person) => person.name === "Tom O. McDonald");
    expect(mcdonald?.university.id).toBe("liverpool");
    expect(mcdonald?.id).toBe("liverpool-tom-o-mcdonald");
    expect(mcdonald?.patents).toEqual([]);
    expect(mcdonald?.papers.map((paper) => paper.href)).toEqual(["https://doi.org/10.1039/d5na00675a"]);
    const linkerUnis = deskUniversitiesForFamily("linker", NOW).map((row) => row.id).sort();
    expect(linkerUnis).toEqual(["cambridge", "edinburgh"]);
    expect(inventorsForFamily("linker", NOW).map((person) => person.id)).toEqual(["bradley"]);
    const spring = deskPeopleForFamily("linker", NOW).find((person) => person.name === "David R. Spring");
    expect(spring?.university.id).toBe("cambridge");
    // Linker desk row is paper-driven; Spring's numbered filing is curated under conjugate.
    expect(spring?.patents).toEqual([]);
    expect(spring?.papers.length).toBeGreaterThan(0);
    expect(
      deskPeopleForFamily("conjugate", NOW)
        .find((person) => person.name === "David R. Spring")
        ?.patents.map((patent) => patent.number),
    ).toEqual(["WO2026104860"]);
  });

  it("tags PubMed Review metadata on papers", () => {
    expect(paperIsReview({ isReview: true })).toBe(true);
    expect(paperIsReview({ publicationTypes: ["Journal Article", "Review"] })).toBe(true);
    expect(paperIsReview({ publicationTypes: ["Journal Article"] })).toBe(false);
    expect(
      modalitiesOfText(
        "The clinical landscape of antibody-drug conjugates in endometrial cancer\nAntibody linked to a cytotoxic payload",
      ),
    ).toEqual(["protein"]);
  });

  it("tags patents by composition-of-matter modality and slices the desk that way", () => {
    expect(modalitiesOfPatent(PLATFORM_PATENTS.find((patent) => patent.number === "WO2021245547")!)).toEqual([
      "protein",
    ]);
    expect(modalitiesOfPatent(PLATFORM_PATENTS.find((patent) => patent.number === "WO2026052942")!)).toEqual([
      "oligo",
    ]);
    // ADC filings stay on the protein CoM slice (payload keywords are not a second modality).
    expect(modalitiesOfPatent(PLATFORM_PATENTS.find((patent) => patent.number === "WO2024052684")!)).toEqual([
      "protein",
    ]);
    for (const patent of PLATFORM_PATENTS) {
      expect(modalitiesOfPatent(patent).length).toBeGreaterThan(0);
    }
    const byModality = Object.fromEntries(
      PLATFORM_MODALITY_ORDER.map((modality) => [
        modality,
        deskPeopleForModality(modality, NOW).length,
      ]),
    );
    expect(byModality.oligo).toBeGreaterThan(0);
    expect(byModality.protein).toBeGreaterThan(0);
    expect(byModality.small_mol).toBeGreaterThan(0);
    const proteinUnis = deskUniversitiesForModality("protein", NOW);
    expect(proteinUnis.some((row) => row.country === "it")).toBe(true);
    expect(proteinUnis.some((row) => row.country === "uk")).toBe(true);
    expect(deskPeopleForModality("all", NOW).length).toBeGreaterThanOrEqual(
      Math.max(byModality.oligo, byModality.protein, byModality.small_mol),
    );
  });
});
