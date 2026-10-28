import { AppModal, AppModalCloseButton } from "./AppModal";
import type { PlatformsNewHit } from "../api/supernova";
import { stashModalityPlatformFocus } from "../sheet/modalityPlatformFocus";

export function PlatformsNewHitsModal({
  open,
  hits,
  it = false,
  onClose,
  onOpenDeepDive,
}: {
  open: boolean;
  hits: PlatformsNewHit[];
  it?: boolean;
  onClose: () => void;
  onOpenDeepDive: () => void;
}) {
  if (!hits.length) return null;

  return (
    <AppModal open={open} onClose={onClose} aria-label={it ? "Nuovi hit Platforms" : "New Platforms hits"}>
      <div className="flex max-h-[min(85vh,720px)] w-[min(640px,94vw)] flex-col overflow-hidden rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[rgb(var(--border))]/60 px-4 py-3">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Screening biweekly" : "Biweekly screen"}
            </p>
            <h2 className="m-0 mt-0.5 text-[16px] font-semibold text-ink">
              {it
                ? `${hits.length} nuov${hits.length === 1 ? "o" : "i"} brevetti / paper`
                : `${hits.length} new patent${hits.length === 1 ? "" : "s"} / paper${hits.length === 1 ? "" : "s"}`}
            </h2>
            <p className="mb-0 mt-1 text-[12px] leading-snug text-ink-muted">
              {it
                ? `Mostra ${hits.length} · già sul desk Platforms. Scorri la lista, apri il deep dive, chiudi con la X.`
                : `Showing ${hits.length} · already on the Platforms desk. Scroll the list, open deep dive, close with the X.`}
            </p>
          </div>
          <AppModalCloseButton onClose={onClose} />
        </div>

        <ul className="m-0 flex-1 list-none space-y-2 overflow-y-auto px-4 py-3">
          {hits.map((hit) => (
            <li
              key={hit.id}
              className="rounded-lg border border-black/15 bg-white px-3 py-2.5 text-black"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-[10.5px] font-semibold uppercase tracking-wide text-black/70">
                    {hit.kind === "paper"
                      ? "Paper"
                      : hit.kind === "company"
                        ? it
                          ? "Società"
                          : "Company"
                        : it
                          ? "Brevetto"
                          : "Patent"}
                    {hit.sliceId ? ` · ${hit.sliceId}` : ""}
                  </p>
                  <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                    {hit.title || hit.patentNumber || hit.paperHref || hit.id}
                  </p>
                  <p className="mb-0 mt-1 text-[11.5px] text-black/80">
                    {hit.universityName || hit.universityId || "—"}
                    {hit.personName ? ` · ${hit.personName}` : ""}
                    {hit.patentNumber ? ` · ${hit.patentNumber}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="shrink-0 rounded-md border border-[rgb(var(--accent))]/40 bg-[rgb(var(--accent))]/10 px-2.5 py-1 text-[11.5px] font-semibold text-[rgb(var(--accent))] hover:bg-[rgb(var(--accent))]/18"
                  onClick={() => {
                    if (!hit.universityId || !hit.personId || !hit.sliceId) return;
                    stashModalityPlatformFocus({
                      axis: hit.axis === "modality" ? "modality" : "family",
                      sliceId: hit.sliceId,
                      universityId: hit.universityId,
                      openId: hit.personId,
                    });
                    onOpenDeepDive();
                  }}
                >
                  {it ? "Apri deep dive" : "Open deep dive"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </AppModal>
  );
}
