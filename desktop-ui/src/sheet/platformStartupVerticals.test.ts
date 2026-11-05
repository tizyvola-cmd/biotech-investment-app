import { describe, expect, it } from "vitest";
import { classifyStartupActivityKind } from "./platformStartupVerticals";
import type { PlatformCompany } from "./modalityPlatformPatentScreen";

function company(partial: Partial<PlatformCompany> & { name: string }): PlatformCompany {
  return { id: partial.name, ...partial };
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
