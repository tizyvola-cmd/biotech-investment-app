/**
 * One-shot helper: dump frozen items+RECs when run with data/ present.
 * Not a CI assertion — used to refresh fixtures/rec_parity_fa1ca8e.json.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import type { ChartBundle, SheetTable } from "../types";
import type { SdsRow } from "../api/supernova";
import type { InvestSimHistoryPoint, InvestSimInputs } from "./investSimStorage";
import { chartPointsMapFromBundle } from "../data/simulationCharts";
import { buildMigSolidityByKey } from "./entrySolidityMig";
import { buildLossAnalysisItems } from "./portfolioLossAnalysis";
import { deriveSuggestedAction } from "./investDecisionSimLoop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const DATA = process.env.REC_PARITY_DATA || path.join(ROOT, "data");
const OUT = path.join(ROOT, "desktop-ui/fixtures/rec_parity_fa1ca8e.json");

function readJsonOptional<T>(file: string): T | null {
  const p = path.join(DATA, file);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")) as T;
}

describe("recParityDump helper", () => {
  it("writes fixtures/rec_parity_fa1ca8e.json when data/ present", () => {
    if (!fs.existsSync(path.join(DATA, "simulation_sheet_snapshot.json"))) {
      console.log("[recParityDump] skip — no data/");
      return;
    }
    const simSnap = readJsonOptional<{ rows: SheetTable["rows"]; columns?: string[] }>(
      "simulation_sheet_snapshot.json",
    )!;
    const simTable: SheetTable = {
      sheet: "Simulation",
      columns: simSnap.columns ?? [],
      rows: simSnap.rows ?? [],
    };
    const inputs =
      readJsonOptional<{ inputs?: InvestSimInputs }>("invest_sim_inputs.json")?.inputs ?? {};
    const history =
      readJsonOptional<{ history?: InvestSimHistoryPoint[]; points?: InvestSimHistoryPoint[] }>(
        "invest_sim_history.json",
      )?.history ??
      readJsonOptional<{ points?: InvestSimHistoryPoint[] }>("invest_sim_history.json")?.points ??
      [];
    const sdsRows = readJsonOptional<{ rows?: SdsRow[] }>("sds_snapshot.json")?.rows ?? [];
    const charts =
      readJsonOptional<ChartBundle>("simulation_charts_snapshot.json") ??
      ({ series: {} } as ChartBundle);
    const points = chartPointsMapFromBundle(charts);
    const mig = buildMigSolidityByKey(simTable, charts, sdsRows);
    const port = buildLossAnalysisItems("portfolio", simTable, inputs, points, "en", history, {
      migSolidityByKey: mig,
      sdsRows,
    });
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
    const items: Record<string, unknown> = {};
    for (const item of byKey.values()) {
      items[item.key] = JSON.parse(JSON.stringify(item));
      recs[item.key] = deriveSuggestedAction(item, item.hasPosition);
    }
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(
      OUT,
      JSON.stringify(
        {
          n: Object.keys(recs).length,
          regime: "fa1ca8e",
          generated_at: new Date().toISOString(),
          recs,
          items,
        },
        null,
        2,
      ),
    );
    console.log(`[recParityDump] wrote ${OUT} n=${Object.keys(recs).length}`);
  });
});
