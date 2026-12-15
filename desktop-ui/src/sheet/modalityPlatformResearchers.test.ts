import { describe, expect, it } from "vitest";
import type { NextGenEvidenceProduct } from "./nextGenScoutMeta";
import { buildModalityResearchers, type ModalitySourceInstitute } from "./modalityPlatformResearchers";
import type { ModalityInstitute } from "./modalityPlatformScreen";

const NOW = new Date("2026-10-26T12:00:00Z");

const INSTITUTES: ModalityInstitute[] = [
  {
    id: "icr",
    name: "Institute of Cancer Research",
    place: "London, UK",
    lane: "desk",
    href: "https://www.icr.ac.uk/",
    axes: [{ id: "antibody", fit: "core" }],
    why: { en: "", it: "" },
    next: { en: "", it: "" },
  },
  {
    id: "mrc-lmb",
    name: "MRC Laboratory of Molecular Biology",
    place: "Cambridge, UK",
    lane: "desk",
    href: "https://www2.mrc-lmb.cam.ac.uk/",
    axes: [],
    why: { en: "", it: "" },
    next: { en: "", it: "" },
  },
];

function product(partial: Partial<NextGenEvidenceProduct>): NextGenEvidenceProduct {
  const empty = { en: "", it: "" };
  return {
    name: partial.name || "Named product",
    technology: partial.technology || empty,
    indication: partial.indication || empty,
    moa: partial.moa || empty,
    targetProtein: partial.targetProtein || empty,
    pathway: partial.pathway || empty,
    biologicalProcess: partial.biologicalProcess || empty,
    ...partial,
  };
}

const founders: ModalitySourceInstitute[] = [
  {
    name: "Institute of Cancer Research",
    experts: [
      {
        id: "lord",
        name: "Chris Lord",
        title: "Professor",
        focus: "DNA repair, PARP, synthetic lethality",
        patentList: [
          {
            title: "ADAR1 INHIBITORS FOR TREATING CANCER",
            year: 2024,
            number: "WO2023000708",
            note: "Assignee: Institute of Cancer Research",
          },
          {
            title: "Inventor portfolio — Chris Lord",
            year: null,
            number: "",
            note: "Google Patents inventor search",
          },
          {
            title: "OLD FILING",
            year: 2018,
            number: "WO2018000001",
          },
        ],
        recentPublications: [
          { year: 2025, title: "Next-generation PARP combinations", venue: "Cancer Discovery" },
          { year: 2020, title: "Too old", venue: "Nature" },
        ],
      },
      {
        id: "stub-only",
        name: "No Filing",
        title: "Group leader",
        focus: "Antibodies",
        patentList: [
          {
            title: "Espacenet search — No Filing",
            number: "~4 filings reported (desk)",
            note: "Espacenet inventor search",
          },
        ],
      },
    ],
  },
];

describe("buildModalityResearchers", () => {
  it("keeps numbered filings from the last 5 years and drops stubs", () => {
    const rows = buildModalityResearchers({
      institutes: INSTITUTES,
      founders,
      now: NOW,
      scoutPeople: [
        {
          name: "Chris Lord",
          products: [
            product({
              name: "ADAR1 inhibitor",
              evidenceOrigin: "public_patent",
              sourcePatents: ["WO2023000708"],
              technology: { en: "Small-molecule ADAR1 inhibitors.", it: "Inibitori small molecule di ADAR1." },
            }),
            product({
              name: "Paper project",
              evidenceOrigin: "unpublished_project",
              technology: { en: "Should not attach.", it: "Non deve attaccarsi." },
            }),
          ],
          correspondingPapers: [
            {
              year: 2026,
              title: "The anion channel GPR89 is a tumor-specific dependency in breast cancer.",
              journal: "Nature",
              pmid: "1",
              href: "https://pubmed.ncbi.nlm.nih.gov/1/",
              abstract: { en: "A breast-cancer dependency.", it: "" },
            },
            {
              year: 2026,
              title: "Aging in autism: cognitive findings.",
              journal: "Neuroscience",
              pmid: "9",
              abstract: { en: "A comorbidity paragraph mentions cancer once.", it: "" },
            },
            {
              year: 2026,
              title: "Mental Health of Caregivers of Adults With Neurodevelopmental Disabilities.",
              journal: "JAMA",
              pmid: "2",
              abstract: { en: "Caregiver outcomes in autism clinics.", it: "" },
            },
            {
              year: 2019,
              title: "ADAR1 inhibitors in cancer",
              pmid: "3",
            },
          ],
        },
      ],
    });

    expect(rows.map((row) => row.name)).toEqual(["Chris Lord"]);
    expect(rows[0].patents.map((pat) => pat.number)).toEqual(["WO2023000708"]);
    expect(rows[0].patents[0].product?.name).toBe("ADAR1 inhibitor");
    expect(rows[0].papers.map((paper) => paper.pmid || paper.title)).toEqual([
      "1",
      "Next-generation PARP combinations",
    ]);
    expect(rows.some((row) => row.instituteId === "mrc-lmb")).toBe(false);
  });
});
