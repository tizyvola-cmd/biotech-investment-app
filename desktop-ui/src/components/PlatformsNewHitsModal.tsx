import { AppModal, AppModalCloseButton } from "./AppModal";
import type { PlatformsNewHit } from "../api/supernova";
import { stashModalityPlatformFocus } from "../sheet/modalityPlatformFocus";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import { PLATFORM_UNIVERSITIES } from "../sheet/modalityPlatformPatentScreen";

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

export function PlatformsNewHitsModal({
  open,
  hits,
  startupCount,
  it = false,
  onClose,
  onOpenDeepDive,
}: {
  open: boolean;
  hits: PlatformsNewHit[];
  /** Company hits are a count only — the list itself is the research inbox. */
  startupCount?: number;
  it?: boolean;
  onClose: () => void;
  onOpenDeepDive: () => void;
}) {
  const companyHits = hits.filter((hit) => hit.kind === "company");
  const researchHits = hits.filter((hit) => hit.kind !== "company");
  const startupN = startupCount ?? companyHits.length;
  const itCount = researchHits.filter((hit) => hitCountry(hit) === "it").length;
  const ukCount = researchHits.length - itCount;

  if (!researchHits.length && startupN <= 0) return null;

  return (
    <AppModal open={open} onClose={onClose} aria-label={it ? "Nuovi hit Platforms" : "New Platforms hits"}>
      <div className="flex max-h-[min(85vh,720px)] w-[min(640px,94vw)] flex-col overflow-hidden rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[rgb(var(--border))]/60 px-4 py-3">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Screening biweekly" : "Biweekly screen"}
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
                  ? `Verde = Italia (${itCount}) · Azzurro = Regno Unito (${ukCount}). Scorri, apri deep dive, chiudi con la X.`
                  : `Green = Italy (${itCount}) · Azure = United Kingdom (${ukCount}). Scroll, open deep dive, close with the X.`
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
              const canDeepDive = Boolean(hit.universityId && hit.personId && hit.sliceId);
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
                        <p className="m-0 text-[10.5px] font-semibold uppercase tracking-wide text-black/70">
                          {kindLabel(hit, it)}
                          {hit.sliceId ? ` · ${hit.sliceId}` : ""}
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
                    </div>
                    {canDeepDive ? (
                      <button
                        type="button"
                        className="shrink-0 rounded-md border border-black/25 bg-white/70 px-2.5 py-1 text-[11.5px] font-semibold text-black hover:bg-white"
                        onClick={() => {
                          stashModalityPlatformFocus({
                            axis: hit.axis === "modality" ? "modality" : "family",
                            sliceId: hit.sliceId!,
                            universityId: hit.universityId!,
                            openId: hit.personId!,
                          });
                          onOpenDeepDive();
                        }}
                      >
                        {it ? "Apri deep dive" : "Open deep dive"}
                      </button>
                    ) : null}
                  </div>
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
