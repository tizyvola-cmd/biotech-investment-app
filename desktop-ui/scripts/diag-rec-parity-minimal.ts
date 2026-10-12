/**
 * Dump key → REC for loss-analysis universe (portfolio + opportunities).
 * Run: cd desktop-ui && npx tsx scripts/diag-rec-parity-minimal.ts [out.json]
 */
import fs from "node:fs";
import path from "node:path";
import type { ChartBundle, SheetTable } from "../src/types";
import type { SdsRow } from "../src/api/supernova";
import type { InvestSimInputs, InvestSimHistoryPoint } from "../src/sheet/investSimStorage";
import { chartPointsMapFromBundle } from "../src/data/simulationCharts";
import { buildMigSolidityByKey } from "../src/sheet/entrySolidityMig";
import { buildLossAnalysisItems } from "../src/sheet/portfolioLossAnalysis";
import { deriveSuggestedAction } from "../src/sheet/investDecisionSimLoop";

const ROOT = path.resolve(import.meta.dirname, "../..");
const DATA = path.join(ROOT, "data");

function readJsonOptional<T>(file: string): T | null {
  const p = path.join(DATA, file);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")) as T;
}
function readJson<T>(file: string): T {
  const v = readJsonOptional<T>(file);
  if (v == null) throw new Error(`Missing: ${path.join(DATA, file)}`);
  return v;
}

const simSnap = readJson<{ rows: SheetTable["rows"]; columns?: string[] }>(
  "simulation_sheet_snapshot.json",
);
const simTable: SheetTable = {
  sheet: "Simulation",
  columns: simSnap.columns ?? [],
  rows: simSnap.rows ?? [],
};
const inputs =
  readJson<{ inputs?: InvestSimInputs }>("invest_sim_inputs.json").inputs ?? {};
const history =
  readJsonOptional<{ history?: InvestSimHistoryPoint[] }>("invest_sim_history.json")
    ?.history ??
  readJsonOptional<{ points?: InvestSimHistoryPoint[] }>("invest_sim_history.json")
    ?.points ??
  [];
const sdsRows = readJsonOptional<{ rows?: SdsRow[] }>("sds_snapshot.json")?.rows ?? [];
const charts =
  readJsonOptional<ChartBundle>("simulation_charts_snapshot.json") ??
  ({ series: {} } as ChartBundle);

const points = chartPointsMapFromBundle(charts);
const mig = buildMigSolidityByKey(simTable, charts, sdsRows);

const port = buildLossAnalysisItems(
  "portfolio",
  simTable,
  inputs,
  points,
  "en",
  history,
  { migSolidityByKey: mig, sdsRows },
);
const opp = buildLossAnalysisItems(
  "opportunities",
  simTable,
  inputs,
  points,
  "en",
  history,
  { migSolidityByKey: mig, sdsRows },
  "all",
);
const byKey = new Map([...port, ...opp].map((i) => [i.key, i]));

const recs: Record<string, string> = {};
for (const item of byKey.values()) {
  try {
    recs[item.key] = deriveSuggestedAction(item, item.hasPosition);
  } catch (e) {
    recs[item.key] = `ERROR:${String(e).slice(0, 80)}`;
  }
}

const out = process.argv[2] || path.join(ROOT, "_tmp_rec_dump.json");
fs.writeFileSync(
  out,
  JSON.stringify(
    {
      n: Object.keys(recs).length,
      regime: "fa1ca8e",
      generated_at: new Date().toISOString(),
      recs,
    },
    null,
    2,
  ),
);
console.log(`wrote ${out} n=${Object.keys(recs).length}`);
