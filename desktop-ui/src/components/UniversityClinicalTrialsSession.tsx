/**
 * Clinical trials sponsored by UK/IT Platforms universities (CT.gov lead sponsor).
 */
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  fetchPlatformsUniversityClinical,
  type PlatformsUniversityClinicalStudy,
} from "../api/supernova";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";

function fmtClinicalDate(value: string | null | undefined): string {
  const raw = String(value || "").trim();
  if (!raw) return "—";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const d = new Date(`${raw.slice(0, 10)}T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    }
  }
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}-01T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    }
  }
  return raw;
}

/** CT.gov statuses still considered open / active. */
const ACTIVE_STATUSES = new Set([
  "recruiting",
  "not_yet_recruiting",
  "enrolling_by_invitation",
  "active_not_recruiting",
  "available",
  "temporarily_not_available",
]);

function parseStudyDate(value: string | null | undefined): number | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const t = Date.parse(`${raw.slice(0, 10)}T12:00:00Z`);
    return Number.isFinite(t) ? t : null;
  }
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const t = Date.parse(`${raw}-01T12:00:00Z`);
    return Number.isFinite(t) ? t : null;
  }
  if (/^\d{4}$/.test(raw)) {
    const t = Date.parse(`${raw}-01-01T12:00:00Z`);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/**
 * Keep: all still-active studies, plus finished ones completed ≤2 years ago.
 * Completed/terminated with no usable completion date are dropped.
 */
export function keepUniversityStudyWindow(
  study: PlatformsUniversityClinicalStudy,
  nowMs: number = Date.now(),
): boolean {
  const status = String(study.status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (ACTIVE_STATUSES.has(status)) return true;

  const finished =
    status === "completed" ||
    status === "terminated" ||
    status === "withdrawn" ||
    status === "suspended" ||
    status === "unknown" ||
    !status;
  if (!finished && status) {
    // Any other non-terminal status → treat as still relevant / active-ish.
    if (!/complet|terminat|withdraw|suspend|archiv/.test(status)) return true;
  }

  const end =
    parseStudyDate(study.primaryCompletion) ?? parseStudyDate(study.completion);
  if (end == null) return false;
  const twoYearsMs = 2 * 365.25 * 24 * 3600 * 1000;
  return end >= nowMs - twoYearsMs;
}

function StudyCard({ study, it }: { study: PlatformsUniversityClinicalStudy; it: boolean }) {
  const cd = study.primaryCompletion || study.completion;
  const outcomes = (study.primaryOutcomes || []).slice(0, 3);
  const readouts = (study.readoutLines || []).slice(0, 3);
  const dataLine =
    study.dataSummary ||
    (study.hasResults
      ? it
        ? "Risultati pubblicati su CT.gov"
        : "Results posted on CT.gov"
      : study.hasResults === false
        ? it
          ? "Tabella risultati CT.gov assente"
          : "No CT.gov results table yet"
        : "");

  return (
    <div className="rounded-md border border-slate-200/90 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {study.phase ? (
          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-900">
            {study.phase}
          </span>
        ) : null}
        {study.status ? (
          <span className="rounded bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200">
            {String(study.status).replace(/_/g, " ")}
          </span>
        ) : null}
        <a
          href={study.href || `https://clinicaltrials.gov/study/${study.nctId}`}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-[11px] font-semibold text-[rgb(var(--accent))] hover:underline"
        >
          {study.nctId}
        </a>
      </div>
      <p className="mb-0 mt-1 text-[13px] font-semibold leading-snug text-slate-900">
        {study.briefTitle || study.nctId}
      </p>
      <p className="mb-0 mt-1 text-[11.5px] text-slate-600">
        <span className="font-semibold text-slate-500">{it ? "Sponsor: " : "Sponsor: "}</span>
        {study.leadSponsor || study.universityName || "—"}
        {study.universityCity ? ` · ${study.universityCity}` : ""}
      </p>
      <div className="mt-1.5 grid gap-1 text-[11.5px] leading-snug text-slate-800 sm:grid-cols-2">
        <p className="mb-0 mt-0">
          <span className="font-semibold text-black/55">
            {it ? "Intervention / treatment: " : "Intervention / treatment: "}
          </span>
          {(study.interventions || []).filter(Boolean).slice(0, 4).join(" · ") || "—"}
        </p>
        <p className="mb-0 mt-0">
          <span className="font-semibold text-black/55">{it ? "Indicazione: " : "Indication: "}</span>
          {study.indication || (study.conditions || []).slice(0, 3).join(" · ") || "—"}
        </p>
        <p className="mb-0 mt-0">
          <span className="font-semibold text-black/55">Completion: </span>
          {fmtClinicalDate(cd)}
        </p>
        <p className="mb-0 mt-0">
          <span className="font-semibold text-black/55">
            {it ? "Size (soggetti): " : "Size (subjects): "}
          </span>
          {study.enrollmentCount != null
            ? `${study.enrollmentCount}${
                study.enrollmentType ? ` · ${String(study.enrollmentType).toLowerCase()}` : ""
              }`
            : "—"}
        </p>
        <p className="mb-0 mt-0">
          <span className="font-semibold text-black/55">
            {it ? "Lunghezza: " : "Length: "}
          </span>
          {study.studyLength ||
            (study.startDate ? `${fmtClinicalDate(study.startDate)} → ${fmtClinicalDate(cd)}` : "—")}
        </p>
      </div>
      {outcomes.length ? (
        <div className="mt-1.5">
          <p className="mb-0.5 mt-0 text-[10px] font-semibold uppercase tracking-wide text-black/55">
            {it ? "Readout / endpoint primari" : "Readout / primary endpoints"}
          </p>
          <ul className="mb-0 mt-0 list-disc space-y-0.5 pl-4 text-[11.5px] text-slate-800">
            {outcomes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {readouts.length ? (
        <div className="mt-1.5">
          <p className="mb-0.5 mt-0 text-[10px] font-semibold uppercase tracking-wide text-black/55">
            {it ? "Dati CT.gov" : "CT.gov data"}
          </p>
          <ul className="mb-0 mt-0 list-disc space-y-0.5 pl-4 text-[11.5px] text-slate-800">
            {readouts.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : dataLine ? (
        <p className="mb-0 mt-1.5 text-[11.5px] text-slate-700">{dataLine}</p>
      ) : null}
    </div>
  );
}

export function UniversityClinicalTrialsSession({ it = false }: { it?: boolean }) {
  const [studies, setStudies] = useState<PlatformsUniversityClinicalStudy[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countryFilter, setCountryFilter] = useState<"all" | "uk" | "it">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (opts?: { refresh?: boolean }) => {
    const refreshingNow = Boolean(opts?.refresh);
    if (refreshingNow) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const pack = await fetchPlatformsUniversityClinical({
        refresh: refreshingNow,
        // First seed: cap unis so the request finishes; full corpus via script/refresh.
        limitUnis: refreshingNow ? 0 : undefined,
      });
      if (!pack.ok && !(pack.studies || []).length) {
        setError(pack.error || (it ? "Corpus non disponibile" : "Corpus unavailable"));
        setStudies([]);
      } else {
        setStudies(pack.studies || []);
        setUpdatedAt(pack.updatedAt || null);
        if (!pack.studies?.length && !pack.updatedAt) {
          // Empty cache — kick a bounded refresh (first 12 unis).
          const seeded = await fetchPlatformsUniversityClinical({
            refresh: true,
            limitUnis: 12,
          });
          setStudies(seeded.studies || []);
          setUpdatedAt(seeded.updatedAt || null);
          if (seeded.error && !(seeded.studies || []).length) {
            setError(seeded.error);
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStudies([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const windowed = useMemo(
    () => studies.filter((s) => keepUniversityStudyWindow(s)),
    [studies],
  );

  const filtered = useMemo(() => {
    if (countryFilter === "all") return windowed;
    return windowed.filter(
      (s) => String(s.universityCountry || "").toLowerCase() === countryFilter,
    );
  }, [windowed, countryFilter]);

  const ukN = windowed.filter((s) => String(s.universityCountry).toLowerCase() === "uk").length;
  const itN = windowed.filter((s) => String(s.universityCountry).toLowerCase() === "it").length;

  return (
    <section
      className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5"
      aria-label={it ? "Clinical trials università" : "University clinical trials"}
    >
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-ink">
            {it ? "Clinical trials · sponsor università" : "Clinical trials · university sponsors"}
          </h2>
          <p className="mb-0 mt-0.5 text-[12px] text-ink-muted">
            {it
              ? "Lead sponsor = università UK/IT. Solo studi ancora attivi, o finiti da max 2 anni. Scheda: titolo, indicazione, readout, completion, size, lunghezza."
              : "Lead sponsor = UK/IT universities. Only still-active studies, or finished within the last 2 years. Card: title, indication, readout, completion, size, length."}
            {updatedAt ? (
              <span className="text-ink-muted/80">
                {" "}
                · {it ? "Aggiornato" : "Updated"} {updatedAt.slice(0, 10)}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", it ? "Tutti" : "All", windowed.length],
              ["uk", "UK", ukN],
              ["it", "IT", itN],
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              className={`rounded-md border px-2 py-1 text-[11px] ${
                countryFilter === id
                  ? "border-black/30 bg-black/[0.06] font-semibold text-black"
                  : "border-black/10 text-black/70 hover:bg-black/[0.03]"
              }`}
              onClick={() => setCountryFilter(id)}
            >
              {label} ({n})
            </button>
          ))}
          <button
            type="button"
            className="rounded-md border border-black/10 px-2 py-1 text-[11px] text-ink-muted hover:bg-black/[0.03]"
            disabled={refreshing}
            onClick={() => void load({ refresh: true })}
          >
            {refreshing ? (it ? "Aggiorno…" : "Refreshing…") : it ? "Refresh CT.gov" : "Refresh CT.gov"}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="m-0 py-8 text-center text-[12px] text-ink-muted">
          {it ? "Carico studi CT.gov delle università…" : "Loading university CT.gov studies…"}
        </p>
      ) : error ? (
        <p className="m-0 py-4 text-[12px] text-amber-900">{error}</p>
      ) : !filtered.length ? (
        <p className="m-0 py-4 text-[12px] text-ink-muted">
          {it
            ? "Nessuno studio in cache. Usa Refresh CT.gov (o lo script di enrich sul server)."
            : "No studies in cache yet. Use Refresh CT.gov (or the server enrich script)."}
        </p>
      ) : (
        <div className="max-h-[min(60vh,560px)] overflow-auto rounded-md border border-black/10 bg-white">
          <table className="w-full table-fixed border-collapse text-left">
            <colgroup>
              <col className="w-[6%]" />
              <col className="w-[12%]" />
              <col className="w-[28%]" />
              <col className="w-[18%]" />
              <col className="w-[14%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-white">
              <tr className="border-b border-black/10 text-[10px] font-semibold uppercase tracking-wide text-black/50">
                <th className="px-3 py-2">Country</th>
                <th className="px-3 py-2">{it ? "Università" : "University"}</th>
                <th className="px-3 py-2">{it ? "Studio" : "Study"}</th>
                <th className="px-3 py-2">
                  {it ? "Intervention / treatment" : "Intervention / treatment"}
                </th>
                <th className="px-3 py-2">{it ? "Indicazione" : "Indication"}</th>
                <th className="px-3 py-2">Phase</th>
                <th className="px-3 py-2">Completion</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((study) => {
                const open = openId === study.nctId;
                const country = String(study.universityCountry || "uk").toLowerCase() === "it" ? "it" : "uk";
                const chrome = ukItCountryChrome(country);
                const interventionLabel =
                  (study.interventions || []).filter(Boolean).slice(0, 3).join(" · ") || "—";
                return (
                  <Fragment key={study.nctId}>
                    <tr
                      className={`cursor-pointer border-b border-black/5 ${
                        open ? chrome.headerOpen : chrome.header
                      }`}
                      onClick={() => setOpenId(open ? null : study.nctId)}
                    >
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${chrome.badge}`}
                        >
                          {country.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[12px] leading-snug text-slate-800">
                        {study.universityName || "—"}
                      </td>
                      <td className="px-3 py-2 text-[12.5px] font-semibold leading-snug text-slate-900">
                        {study.briefTitle || study.nctId}
                      </td>
                      <td className="px-3 py-2 text-[12px] leading-snug text-slate-800">
                        {interventionLabel}
                      </td>
                      <td className="px-3 py-2 text-[12px] leading-snug text-slate-800">
                        {study.indication || "—"}
                      </td>
                      <td className="px-3 py-2 text-[12px] text-slate-800">{study.phase || "—"}</td>
                      <td className="px-3 py-2 font-mono text-[11.5px] text-slate-800">
                        {fmtClinicalDate(study.primaryCompletion || study.completion)}
                      </td>
                    </tr>
                    {open ? (
                      <tr className={chrome.card}>
                        <td colSpan={7} className="px-3 py-3">
                          <StudyCard study={study} it={it} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
