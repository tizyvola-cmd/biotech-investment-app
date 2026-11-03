/**
 * Patent-cliff membership for the Start-ups / Patents opening lists.
 * Revenue is the LOE dollars of the matching cliff therapeutic area
 * (dataset `vc.ta[].risk`, USD millions), not the company's own sales.
 */
import cliffRaw from "./patentCliffDataset.json";
import type { PatentCliffDataset } from "./patentCliffMeta";
import type { StartupAreaId } from "./platformStartupVerticals";

const CLIFF = cliffRaw as PatentCliffDataset;

const AREA_TO_CLIFF_TA: Record<StartupAreaId, string> = {
  oncology: "Oncology & Haem-onc",
  cardio_renal: "Cardiovascular & Renal",
  immuno_derm: "Immunology & Dermatology",
  diabetes_obesity: "Diabetes & Obesity",
  neuroscience: "Neuroscience & Psychiatry",
  alzheimer: "Neuroscience & Psychiatry",
  infectious: "HIV & Infectious diseases",
  respiratory: "Respiratory",
  rare: "Rare diseases & Haematology",
  gastro: "Gastroenterology",
  vaccines: "Vaccines",
  ophthalmology: "Ophthalmology",
  womens_health: "Women's health, Endocrinology & Fertility",
};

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
