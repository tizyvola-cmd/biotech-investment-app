/**
 * Patent-cliff membership for the Start-ups / Patents opening lists.
 * Revenue is LOE dollars for the therapeutic area — not the company's own sales.
 *
 * For the Top 6 desk areas we reuse ``vi26Top5Dataset`` area totals so the BD
 * interest-map chips match the expiring-revenue sunburst ($273.5bn). Other cliff
 * TAs keep ``vc.ta[].risk`` from the patent-cliff dataset.
 */
import cliffRaw from "./patentCliffDataset.json";
import top5Raw from "./vi26Top5Dataset.json";
import type { PatentCliffDataset } from "./patentCliffMeta";
import type { StartupAreaId } from "./platformStartupVerticals";

const CLIFF = cliffRaw as PatentCliffDataset;

type Top5AreaLoe = { k: string; bnLabel: string };

/** Top 6 sunburst area LOE (USD millions), keyed by normalized label. */
const TOP5_LOE_MN_BY_LABEL: Map<string, number> = (() => {
  const out = new Map<string, number>();
  const areas = (top5Raw as { areas?: Top5AreaLoe[] }).areas || [];
  for (const area of areas) {
    const label = String(area.k || "").trim();
    if (!label) continue;
    const bn = Number(String(area.bnLabel || "").replace(/[^0-9.]/g, "")) || 0;
    if (bn <= 0) continue;
    out.set(normCliffLabel(label), bn * 1000);
  }
  return out;
})();

function normCliffLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Prefer Top 6 sunburst LOE when the TA is one of those areas. */
function loeMnForCliffLabel(label: string, cliffRiskMn: number): number {
  const top = TOP5_LOE_MN_BY_LABEL.get(normCliffLabel(label));
  if (top != null && top > 0) return top;
  return cliffRiskMn > 0 ? cliffRiskMn : 0;
}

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
      const cliffRiskMn = Number(row.risk) || 0;
      const molCount = Number(row.n) || (row.mols || []).length || 0;
      return {
        label,
        areaId: CLIFF_TA_TO_AREA[label] || null,
        riskMn: loeMnForCliffLabel(label, cliffRiskMn),
        molCount,
        onPatentList: true,
      };
    })
    .filter((row) => row.label);

  // Dataset has no separate Alzheimer TA (psychiatry/MS dominate Neuroscience).
  // Still expose Alzheimer as its own interest-map + Path chip (census area:alzheimer),
  // with the Top 6 sunburst LOE so the $ matches the donut.
  const hasAlzheimer = out.some(
    (row) =>
      row.areaId === "alzheimer" ||
      /alzheimer|neurodegener/i.test(row.label),
  );
  if (!hasAlzheimer) {
    out.push({
      label: ALZHEIMER_CLIFF_LABEL,
      areaId: "alzheimer",
      riskMn: loeMnForCliffLabel(ALZHEIMER_CLIFF_LABEL, 0),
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
  const cliffRisk = Number(ta?.risk) || 0;
  const risk = loeMnForCliffLabel(taName || "", cliffRisk);
  // Alzheimer is a Top 6 chip even without a patent-list TA row.
  if (area === "alzheimer" && risk > 0) {
    return { inCliff: true, cliffArea: ALZHEIMER_CLIFF_LABEL, riskMn: risk };
  }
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
