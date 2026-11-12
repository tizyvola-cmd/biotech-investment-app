/**
 * VC Trials tab — clinical studies by sponsor (indication desk) +
 * university-sponsored CT.gov corpus (moved off University / UK & IT).
 */
import { useMemo } from "react";
import scoutRaw from "../sheet/nextGenScoutDataset.json";
import type { NextGenScoutDataset } from "../sheet/nextGenScoutMeta";
import { DeskPageScroll } from "./DeskPageScroll";
import {
  IndicationClinicalChart,
  type IndicationChartRow,
} from "./UkItIndicationCharts";
import { UniversityClinicalTrialsSession } from "./UniversityClinicalTrialsSession";

const SCOUT = scoutRaw as NextGenScoutDataset;

export function VcTrialsPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const clinicalRows = useMemo((): IndicationChartRow[] => {
    return SCOUT.lanes.map((lane) => ({
      id: lane.id,
      label: lane.label[lang] || lane.label.en || lane.id,
      loeLabel: "—",
      uk: 0,
      itCount: 0,
      ukInstitutes: [],
      itInstitutes: [],
    }));
  }, [lang]);

  return (
    <DeskPageScroll data-page="vcTrials" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 py-4 sm:px-5">
        <header className="min-w-0">
          <h1 className="m-0 text-[18px] font-semibold text-ink">
            {it ? "Trials" : "Trials"}
          </h1>
          <p className="mb-0 mt-1 max-w-[95ch] text-[12.5px] leading-relaxed text-ink-muted">
            {it
              ? "Studi clinici per tipo di sponsor sulle indicazioni LOE, e trial con lead sponsor = università UK/IT."
              : "Clinical studies by sponsor for LOE indications, plus trials whose lead sponsor is a UK/IT university."}
          </p>
        </header>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4">
          <IndicationClinicalChart rows={clinicalRows} it={it} />
        </section>

        <UniversityClinicalTrialsSession it={it} />
      </div>
    </DeskPageScroll>
  );
}
