import { useMemo, useState, type ReactNode } from "react";
import { AppModal, AppModalCloseButton } from "./AppModal";
import type { PlatformsNewHit } from "../api/supernova";
import { isSameRomeDay } from "../sheet/catalystDeskNewLedger";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import { isFortnightNewHit } from "../sheet/platformsBiweeklyNotice";
import {
  PLATFORM_UNIVERSITIES,
  paperFromHitLike,
  patentByNumber,
  type PlatformPaper,
  type PlatformPatent,
} from "../sheet/modalityPlatformPatentScreen";

const IT_UNI_HINT =
  /\b(universit[aà]|sapienza|federico|padova|padua|milano|milan|torino|turin|bologna|roma|rome|napoli|naples|firenze|florence|genova|genoa|pisa|siena|chieti|catanzaro|aquila|trieste|pavia|bari|palermo|catania|verona|parma|modena|ferrara|brescia|bergamo|venezia|venice)\b/i;

function hitCountry(hit: PlatformsNewHit): "it" | "uk" {
  const raw = String(hit.country || "").toLowerCase();
  if (raw === "it" || raw === "uk") return raw;
  if (hit.kind === "company" || String(hit.companyId || "").startsWith("uk-")) return "uk";
  const byId = PLATFORM_UNIVERSITIES.find((row) => row.id === hit.universityId);
  if (byId?.country === "it" || byId?.country === "uk") return byId.country;
  if (IT_UNI_HINT.test(hit.universityName || "") || IT_UNI_HINT.test(hit.universityId || "")) return "it";
  return "uk";
}

function kindLabel(hit: PlatformsNewHit, it: boolean): string {
  if (hit.kind === "paper") return "Paper";
  return it ? "Brevetto" : "Patent";
}

function hitIsPaper(hit: PlatformsNewHit): boolean {
  return hit.kind === "paper" || (!hit.patentNumber && Boolean(hit.paperHref));
}

/** Publication / filing date for the card (not the screen detectedAt). */
function publicationLabel(hit: PlatformsNewHit): string {
  const patent = hit.patentNumber ? patentByNumber(hit.patentNumber) : undefined;
  const raw =
    String(hit.publishedDate || "").trim() ||
    (hit.year ? String(hit.year) : "") ||
    (patent?.year ? String(patent.year) : "") ||
    String(patent?.filingDate || "").trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  if (/^\d{4}$/.test(raw)) return raw;
  return raw.slice(0, 10);
}

export function PlatformsNewHitsModal({
  open,
  hits,
  startupCount,
  it = false,
  onClose,
  onOpenDeepDive,
  renderPatentDive,
  renderPaperDive,
}: {
  open: boolean;
  hits: PlatformsNewHit[];
  /** Company hits are a count only — the list itself is the research inbox. */
  startupCount?: number;
  it?: boolean;
  onClose: () => void;
  /** Called after choosing a hit — parent expands the same row on the fortnight list. */
  onOpenDeepDive: (hit: PlatformsNewHit) => void;
  /** Optional rich patent card (same as the Patents desk). */
  renderPatentDive?: (patent: PlatformPatent) => ReactNode;
  /** Optional rich paper card (abstract, authors, citations, IF). */
  renderPaperDive?: (paper: PlatformPaper) => ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const fortnightHits = useMemo(() => hits.filter(isFortnightNewHit), [hits]);
  const companyHits = fortnightHits.filter((hit) => hit.kind === "company");
  const researchHits = fortnightHits.filter((hit) => hit.kind !== "company");
  // Count only companies that are real fortnight new entries (never the historical dump).
  const startupN = companyHits.length || (startupCount && startupCount <= 50 ? startupCount : 0);
  const itCount = researchHits.filter((hit) => hitCountry(hit) === "it").length;
  const ukCount = researchHits.length - itCount;
  const todayN = researchHits.filter((hit) => isSameRomeDay(String(hit.detectedAt || ""))).length;

  if (!researchHits.length && startupN <= 0) return null;

  return (
    <AppModal open={open} onClose={onClose} aria-label={it ? "Nuovi hit Platforms" : "New Platforms hits"}>
      <div className="flex max-h-[min(85vh,720px)] w-[min(640px,94vw)] flex-col overflow-hidden rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[rgb(var(--border))]/60 px-4 py-3">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Screening biweekly" : "Biweekly screen"}
              {todayN ? ` · 🔖 ${todayN}` : ""}
            </p>
            <h2 className="m-0 mt-0.5 text-[16px] font-semibold text-ink">
              {researchHits.length
                ? it
                  ? `${researchHits.length} nuovi brevetti / paper`
                  : `${researchHits.length} new patent${researchHits.length === 1 ? "" : "s"} / paper${researchHits.length === 1 ? "" : "s"}`
                : it
                  ? "Nuove start-up sul desk"
                  : "New start-ups on the desk"}
            </h2>
            <p className="mb-0 mt-1 text-[12px] leading-snug text-ink-muted">
              {researchHits.length
                ? it
                  ? `Verde = Italia (${itCount}) · Azzurro = Regno Unito (${ukCount}). 🔖 = new entry di oggi. Apri deep dive, chiudi con la X.`
                  : `Green = Italy (${itCount}) · Azure = United Kingdom (${ukCount}). 🔖 = new today. Open deep dive, close with the X.`
                : it
                  ? "Le newco stanno nella tab Start-ups (verticali patent cliff + platform technology)."
                  : "Newcos live under the Start-ups tab (patent-cliff verticals + platform technology)."}
            </p>
          </div>
          <AppModalCloseButton onClose={onClose} />
        </div>

        {startupN > 0 ? (
          <div
            className="mx-4 mt-3 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-snug text-amber-950"
            role="status"
          >
            <p className="m-0 font-semibold">
              {it
                ? `Avviso start-up · ${startupN} new entry → tab Start-ups`
                : `Start-up notice · ${startupN} new entries → Start-ups tab`}
            </p>
            <p className="mb-0 mt-1 text-[12px] text-amber-900/90">
              {it
                ? "Incorporation UK (Companies House) classificate per area terapeutica Top 6 / Alzheimer e platform technology, con torta e mappe città. Non sono peer-reviewed IP sul desk Brevetti."
                : "UK Companies House incorporations classified by Top 6 / Alzheimer therapeutic areas and platform technology, with pie + city maps. Not peer-reviewed IP on the Patents desk."}
            </p>
          </div>
        ) : null}

        {researchHits.length ? (
          <ul className="m-0 flex-1 list-none space-y-2 overflow-y-auto px-4 py-3">
            {researchHits.map((hit) => {
              const country = hitCountry(hit);
              const chrome = ukItCountryChrome(country);
              const open = openId === hit.id;
              const newToday = isSameRomeDay(String(hit.detectedAt || ""));
              const patent = hit.patentNumber ? patentByNumber(hit.patentNumber) : undefined;
              const published = publicationLabel(hit);
              return (
                <li key={hit.id} className={`rounded-lg border px-3 py-2.5 text-black ${chrome.card}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold uppercase tracking-wide ${chrome.badge}`}
                        >
                          {country.toUpperCase()}
                        </span>
                        {newToday ? (
                          <span
                            className="text-[12px] leading-none"
                            title={
                              it
                                ? "Nuovo oggi — sparisce da solo a mezzanotte (Roma)"
                                : "New today — clears at midnight (Rome)"
                            }
                            aria-label={it ? "Segnalibro nuovo oggi" : "New today bookmark"}
                          >
                            🔖
                          </span>
                        ) : null}
                        <p className="m-0 text-[10.5px] font-semibold uppercase tracking-wide text-black/70">
                          {kindLabel(hit, it)}
                          {hit.sliceId ? ` · ${hit.sliceId}` : ""}
                          {published ? ` · ${published}` : ""}
                        </p>
                      </div>
                      <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                        {hit.title || hit.patentNumber || hit.paperHref || hit.id}
                      </p>
                      <p className="mb-0 mt-1 text-[11.5px] text-black/80">
                        {hit.universityName || hit.universityId || "—"}
                        {hit.personName ? ` · ${hit.personName}` : ""}
                        {hit.patentNumber ? ` · ${hit.patentNumber}` : ""}
                      </p>
                      {published ? (
                        <p className="mb-0 mt-0.5 text-[11px] text-black/65">
                          {it ? "Pubblicazione" : "Published"} · {published}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="shrink-0 rounded-md border border-black/25 bg-white/70 px-2.5 py-1 text-[11.5px] font-semibold text-black hover:bg-white"
                      onClick={() => {
                        setOpenId(open ? null : hit.id);
                        if (!open) onOpenDeepDive(hit);
                      }}
                      aria-expanded={open}
                    >
                      {it ? "Apri deep dive" : "Open deep dive"}
                    </button>
                  </div>
                  {open ? (
                    <div className="session-opening-sheet mt-2 rounded-md border border-slate-200 px-3 py-2">
                      {hitIsPaper(hit) ? (
                        renderPaperDive ? (
                          renderPaperDive(paperFromHitLike(hit))
                        ) : (
                          <article>
                            <h4 className="m-0 text-[13px] font-semibold leading-snug text-slate-900">
                              {hit.title || hit.paperHref || hit.id}
                            </h4>
                            <p className="mb-0 mt-1 text-[12px] text-slate-700">
                              {it
                                ? "Paper in screening. Metadati abstract/autori non ancora arricchiti."
                                : "Screened paper. Abstract/author metadata not yet enriched."}{" "}
                              {hit.universityName || hit.universityId || ""}
                            </p>
                          </article>
                        )
                      ) : patent && renderPatentDive ? (
                        renderPatentDive(patent)
                      ) : patent ? (
                        <p className="m-0 text-[12.5px] font-semibold text-slate-900">{patent.title}</p>
                      ) : (
                        <p className="m-0 text-[12.5px] text-slate-700">
                          {hit.title || hit.patentNumber || hit.id}
                        </p>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-4 py-6 text-[13px] text-ink-muted">
            {it
              ? "Nessun nuovo brevetto/paper in questo batch — apri la tab Start-ups per le newco."
              : "No new patents/papers in this batch — open the Start-ups tab for newcos."}
          </div>
        )}
      </div>
    </AppModal>
  );
}
