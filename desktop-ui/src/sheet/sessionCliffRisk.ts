/**
 * Patent-cliff membership for the Start-ups / Patents opening lists.
 * Revenue is the LOE dollars of the matching cliff therapeutic area
 * (dataset `vc.ta[].risk`, USD millions), not the company's own sales.
 */
import cliffRaw from "./patentCliffDataset.json";
import type { PatentCliffDataset } from "./patentCliffMeta";
import type { StartupAreaId } from "./platformStartupVerticals";

const CLIFF = cliffRaw as PatentCliffDataset;

/** Canonical Alzheimer chip label (desk + Traction Path + cliff block). */
export const ALZHEIMER_CLIFF_LABEL = "Alzheimer & neurodegeneration";

export const AREA_TO_CLIFF_TA: Record<StartupAreaId, string> = {
  oncology: "Oncology & Haem-onc",
  cardio_renal: "Cardiovascular & Renal",
  immuno_derm: "Immunology & Dermatology",
  diabetes_obesity: "Diabetes & Obesity",
  neuroscience: "Neuroscience & Psychiatry",
  // Own chip on the BD interest map / Path — not folded into psychiatry LOE.
  alzheimer: ALZHEIMER_CLIFF_LABEL,
  infectious: "HIV & Infectious diseases",
  respiratory: "Respiratory",
  rare: "Rare diseases & Haematology",
  gastro: "Gastroenterology",
  vaccines: "Vaccines",
  ophthalmology: "Ophthalmology",
  womens_health: "Women's health, Endocrinology & Fertility",
};

/** Reverse map: cliff TA label → primary StartupAreaId. */
export const CLIFF_TA_TO_AREA: Record<string, StartupAreaId> = {
  "Oncology & Haem-onc": "oncology",
  "Cardiovascular & Renal": "cardio_renal",
  "Immunology & Dermatology": "immuno_derm",
  "Diabetes & Obesity": "diabetes_obesity",
  "Neuroscience & Psychiatry": "neuroscience",
  [ALZHEIMER_CLIFF_LABEL]: "alzheimer",
  "Alzheimer & Neurodegeneration": "alzheimer",
  "HIV & Infectious diseases": "infectious",
  Respiratory: "respiratory",
  "Rare diseases & Haematology": "rare",
  Gastroenterology: "gastro",
  Vaccines: "vaccines",
  Ophthalmology: "ophthalmology",
  "Women's health, Endocrinology & Fertility": "womens_health",
};

export type PatentCliffIndication = {
  /** Dataset therapeutic-area key (display label). */
  label: string;
  /** Mapped desk / Traction area id when known. */
  areaId: StartupAreaId | null;
  /** LOE revenue at risk, USD millions. */
  riskMn: number;
  /** Molecule count on the cliff in this TA. */
  molCount: number;
  /** False when we inject a Path chip that is not a patent-cliff TA row. */
  onPatentList: boolean;
};

/** Patent-cliff indication list for the BD interest-map third block. */
export function listPatentCliffIndications(): PatentCliffIndication[] {
  const rows = CLIFF.vc?.ta || [];
  const out = rows
    .map((row) => {
      const label = String(row.k || "").trim();
      const riskMn = Number(row.risk) || 0;
      const molCount = Number(row.n) || (row.mols || []).length || 0;
      return {
        label,
        areaId: CLIFF_TA_TO_AREA[label] || null,
        riskMn,
        molCount,
        onPatentList: true,
      };
    })
    .filter((row) => row.label);

  // Dataset has no separate Alzheimer TA (psychiatry/MS dominate Neuroscience).
  // Still expose Alzheimer as its own interest-map + Path chip (census area:alzheimer).
  const hasAlzheimer = out.some(
    (row) =>
      row.areaId === "alzheimer" ||
      /alzheimer|neurodegener/i.test(row.label),
  );
  if (!hasAlzheimer) {
    out.push({
      label: ALZHEIMER_CLIFF_LABEL,
      areaId: "alzheimer",
      riskMn: 0,
      molCount: 0,
      onPatentList: false,
    });
  }

  return out.sort((a, b) => b.riskMn - a.riskMn || a.label.localeCompare(b.label));
}

export type CliffAreaRisk = {
  inCliff: boolean;
  /** Cliff therapeutic-area name the dollars belong to. */
  cliffArea: string;
  /** LOE revenue at risk, USD millions. Null when the area is outside the cliff. */
  riskMn: number | null;
};

export function cliffRiskForArea(area: StartupAreaId | null): CliffAreaRisk {
  if (!area) return { inCliff: false, cliffArea: "", riskMn: null };
  const taName = AREA_TO_CLIFF_TA[area];
  const ta = (CLIFF.vc?.ta || []).find((row) => row.k === taName);
  const risk = Number(ta?.risk) || 0;
  if (!ta || risk <= 0) return { inCliff: false, cliffArea: taName, riskMn: null };
  return { inCliff: true, cliffArea: ta.k, riskMn: risk };
}

/** `$51.8bn` from cliff millions. Em dash when the area is outside the cliff. */
export function formatCliffRiskBn(riskMn: number | null): string {
  if (riskMn == null || riskMn <= 0) return "—";
  const bn = riskMn / 1000;
  const text = bn >= 100 ? bn.toFixed(0) : bn.toFixed(1);
  return `$${text}bn`;
}
