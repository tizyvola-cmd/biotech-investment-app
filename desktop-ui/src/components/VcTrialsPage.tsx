/**
 * VC Trials tab — clinical studies by sponsor, then Researchers by indication
 * (bar click opens institutes / researchers), then university CT.gov corpus.
 */
import { useMemo, useState } from "react";
import scoutRaw from "../sheet/nextGenScoutDataset.json";
import type { NextGenScoutDataset } from "../sheet/nextGenScoutMeta";
import { DeskPageScroll } from "./DeskPageScroll";
import {
  IndicationClinicalChart,
  type IndicationChartRow,
} from "./UkItIndicationCharts";
import { IndicationCoveragePanel } from "./Vi26UkItalyPage";
import { UniversityClinicalTrialsSession } from "./UniversityClinicalTrialsSession";

const SCOUT = scoutRaw as NextGenScoutDataset;

export function VcTrialsPage({
  it = false,
  onOpenScout,
}: {
  it?: boolean;
  onOpenScout?: () => void;
}) {
  const lang = it ? "it" : "en";
  const [filterArea, setFilterArea] = useState<
    "onc" | "cardio" | "immuno" | "diabetes" | "neuro" | null
  >(null);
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
          <h1 className="m-0 text-[18px] font-semibold text-ink">Trials</h1>
          <p className="mb-0 mt-1 max-w-[95ch] text-[12.5px] leading-relaxed text-ink-muted">
            {it
              ? "1) Studi clinici per sponsor. 2) Researchers by indication — clicca una barra per istituti e ricercatori. 3) Trial con lead sponsor = università UK/IT."
              : "1) Clinical studies by sponsor. 2) Researchers by indication — click a bar for institutes and researchers. 3) Trials whose lead sponsor is a UK/IT university."}
          </p>
        </header>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4">
          <IndicationClinicalChart rows={clinicalRows} it={it} />
        </section>

        <IndicationCoveragePanel
          it={it}
          filterArea={filterArea}
          onFilterArea={setFilterArea}
          onOpenScout={onOpenScout}
          showMapFilterReset={false}
        />

        <UniversityClinicalTrialsSession it={it} />
      </div>
    </DeskPageScroll>
  );
}
