/**
 * Start-ups desk — biotech newcos (UK + IT + US Form D).
 * Opens on incorporations from the last 2 weeks (area, patent cliff, $ at risk,
 * modality, country, city / institute). The indication pie opens modality and technology bars.
 * US rows use Form D file date as ``incorporatedOn`` (capital-raise / newco proxy).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { DeskPageScroll } from "./DeskPageScroll";
import { SessionOpeningList, type SessionOpeningRow } from "./SessionOpeningList";
import { IndicationAreaSession, type IndicationDeskItem } from "./IndicationAreaSession";
import { fetchPlatformsDesk } from "../api/supernova";
import {
  applyPlatformsDeskOverlay,
  companyLastFundingSeries,
  companyStageBucket,
  companyStageBucketLabel,
  companyTeamCell,
  companyTotalRaisedLabel,
  deskCompanies,
  companyIndicationForTable,
  companyHasClinicalPrograms,
  isClinicalStageCompany,
  isPersonBioScrap,
  molecularTargetFromText,
  technologiesOfActivity,
  type PlatformCompany,
} from "../sheet/modalityPlatformPatentScreen";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import {
  STARTUP_AREA_LABEL,
  STARTUP_ACTIVITY_ORDER,
  emptyActivityCounts,
  STARTUP_MODALITY_LABEL,
  STARTUP_ACTIVITY_LABEL,
  STARTUP_FORTNIGHT_DAYS,
  STARTUP_RECENT_DAYS,
  STARTUP_AREA_PIE_LABEL,
  STARTUP_PLATFORM_SLICE,
  classifyStartupActivityKind,
  classifyStartupArea,
  indicationAreaBucket,
  classifyStartupModality,
  companyHasPlatformTechnology,
  companyStoredAsPlatform,
  modalitiesWithPlatformFallback,
  incorporatedWithinDays,
  startupDisplayCountry,
  startupCity,
  startupModalities,
  startupVisibleOnTab,
  startupWebsiteBrand,
  startupWebsiteBrandMismatch,
  type StartupActivityKind,
  type StartupAreaId,
  type StartupDeskCountry,
  type StartupModalityId,
} from "../sheet/platformStartupVerticals";
import { cliffRiskForArea, formatCliffRiskBn } from "../sheet/sessionCliffRisk";
import { consumePlatformDeskFocus } from "../sheet/platformDeskFocus";
import { StartupCompanyCardBody } from "./StartupCompanyCard";

type Classified = {
  row: PlatformCompany;
  area: StartupAreaId | null;
  modality: StartupModalityId | null;
  modalities: StartupModalityId[];
  activity: StartupActivityKind;
  city: string;
  country: StartupDeskCountry;
};

type ActivityFilter = StartupActivityKind | "all";


function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function companyMatchesQuery(item: Classified, qNorm: string): boolean {
  if (!qNorm) return true;
  const hay = normalizeSearch(
    [
      item.row.name,
      item.row.companyNumber,
      item.city,
      item.row.mapCity,
      item.row.website,
      item.row.province,
      ...(item.row.sicCodes || []),
      ...(item.row.indications || []),
      item.area ? STARTUP_AREA_LABEL[item.area]?.en || "" : "",
      item.area ? STARTUP_AREA_LABEL[item.area]?.it || "" : "",
    ]
      .filter(Boolean)
      .join(" "),
  );
  return qNorm.split(/\s+/).every((tok) => hay.includes(tok));
}

function companyIsPlatform(row: PlatformCompany): boolean {
  // Gate 1: never treat a bare stored "platform" without a positive cue as platform.
  return companyHasPlatformTechnology(row) || companyStoredAsPlatform(row);
}

function areaOrIndication(item: Classified, lang: "en" | "it"): string {
  const area = item.area ? STARTUP_AREA_LABEL[item.area]?.[lang] || "" : "";
  const indication =
    (typeof item.row.indication === "object" && item.row.indication
      ? item.row.indication[lang] || item.row.indication.en
      : "") ||
    item.row.indications?.find((label) => label.trim()) ||
    "";
  if (indication && area && indication.toLowerCase() !== area.toLowerCase()) {
    return `${indication} · ${area}`;
  }
  if (indication || area) return indication || area;
  return companyIsPlatform(item.row)
    ? STARTUP_AREA_PIE_LABEL[STARTUP_PLATFORM_SLICE][lang]
    : STARTUP_AREA_PIE_LABEL.uncategorized[lang];
}

function openingRow(item: Classified, lang: "en" | "it"): SessionOpeningRow {
  const cliff = cliffRiskForArea(item.area);
  const institute = String(item.row.universityName || "").trim();
  const place = [item.city, institute].filter(Boolean).join(" · ") || "—";
  const modality =
    item.modalities
      .map((id) => STARTUP_MODALITY_LABEL[id]?.[lang] || id)
      .filter(Boolean)
      .join(" · ") ||
    (lang === "it" ? "Non classificata" : "Not classified");
  return {
    id: item.row.id,
    when: String(item.row.incorporatedOn || "").slice(0, 10),
    title: item.row.name,
    areaOrIndication: areaOrIndication(item, lang),
    inCliff: cliff.inCliff,
    cliffHint: cliff.inCliff
      ? lang === "it"
        ? `LOE a rischio dell'area ${cliff.cliffArea}`
        : `LOE revenue at risk for ${cliff.cliffArea}`
      : "",
    riskLabel: formatCliffRiskBn(cliff.riskMn),
    modality,
    country: item.country,
    place,
    nasdaqTicker: item.row.nasdaqTicker || null,
    clinicalStage: isClinicalStageCompany(item.row),
  };
}

export function PlatformStartupsPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [deskRevision, setDeskRevision] = useState(0);
  /** Default therapeutics — hide diagnostics / lab tools noise on pies + opening list. */
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("therapeutics");
  /** When on, pies + tables keep only clinical-stage / CT.gov companies. */
  const [clinicalOnly, setClinicalOnly] = useState(false);
  const [companyQuery, setCompanyQuery] = useState("");
  const [searchOpenId, setSearchOpenId] = useState<string | null>(null);
  const [mapCountry, setMapCountry] = useState<StartupDeskCountry | null>(null);
  const onMapCountry = useCallback((country: StartupDeskCountry | null) => {
    setMapCountry(country);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const desk = await fetchPlatformsDesk({
          include: "companies",
          timeoutMs: 90_000,
        });
        if (cancelled) return;
        // Partial overlay — must not wipe Patents patents/papers already loaded.
        // ukItCorpus arrives even with include=companies so UK/IT bar charts fill.
        applyPlatformsDeskOverlay({
          companies: (desk.companies || []) as PlatformCompany[],
          ukItCorpus: desk.ukItCorpus || null,
        });
        setDeskRevision((n) => n + 1);
      } catch {
        /* offline */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Deep-link from Traction interest map (open company sheet by id / name).
  useEffect(() => {
    const focus = consumePlatformDeskFocus("platformStartups");
    if (!focus) return;
    if (focus.query) setCompanyQuery(focus.query);
    if (focus.id) setSearchOpenId(focus.id);
  }, [deskRevision]);

  const companies = useMemo(() => deskCompanies(), [deskRevision]);

  const classifiedAll = useMemo<Classified[]>(
    () =>
      companies
        // Gate 1: hide unknown vertical / inactive / out_of_scope from Startups tab
        // (Form D / register hits stay visible while vertical enrich is pending).
        .filter((row) => startupVisibleOnTab(row))
        .flatMap((row) => {
          const country = startupDisplayCountry(row);
          if (!country) return [];
          return [
            {
              row,
              area: classifyStartupArea(row),
              modality: classifyStartupModality(row),
              modalities: startupModalities(row),
              activity: classifyStartupActivityKind(row),
              city: startupCity(row),
              country,
            },
          ];
        }),
    [companies],
  );

  const activityCounts = useMemo(() => {
    const counts = emptyActivityCounts();
    for (const c of classifiedAll) counts[c.activity] += 1;
    return counts;
  }, [classifiedAll]);

  const classifiedByActivity = useMemo(
    () =>
      activityFilter === "all"
        ? classifiedAll
        : classifiedAll.filter((c) => c.activity === activityFilter),
    [classifiedAll, activityFilter],
  );

  const clinicalCountInActivity = useMemo(
    () => classifiedByActivity.filter((c) => isClinicalStageCompany(c.row)).length,
    [classifiedByActivity],
  );

  const classified = useMemo(
    () =>
      clinicalOnly
        ? classifiedByActivity.filter((c) => isClinicalStageCompany(c.row))
        : classifiedByActivity,
    [classifiedByActivity, clinicalOnly],
  );

  const indicationItems = useMemo<IndicationDeskItem[]>(
    () =>
      classified.map((item) => {
        const blob = [
          item.row.name,
          item.row.indication?.en || "",
          item.row.technology?.en || "",
          item.row.valueProposition?.en || "",
          item.row.webSnippet || "",
          ...(item.row.indications || []),
          ...(item.row.techHints || []),
        ].join("\n");
        const areaBucket = indicationAreaBucket(item.area, companyIsPlatform(item.row));
        return {
          id: item.row.id,
          title: item.row.name,
          area: areaBucket,
          country: item.country,
          city: item.row.mapCity || item.city,
          meta: String(item.row.universityName || ""),
          modalities: modalitiesWithPlatformFallback(item.modalities, areaBucket),
          technologies: technologiesOfActivity(item.row.families, blob),
          source: "company" as const,
          year: (() => {
            const m = String(item.row.incorporatedOn || "").match(/^(\d{4})/);
            return m ? Number(m[1]) : null;
          })(),
          ...(() => {
            const readable = companyIndicationForTable({
              indication: item.row.indication,
              indications: item.row.indications,
              valueProposition: item.row.valueProposition,
              therapeuticArea: item.row.therapeuticArea,
              vertical: item.row.vertical,
              clinicalPrimary: item.row.clinicalPrimary,
              leadCandidate: item.row.leadCandidate,
              companyName: item.row.name,
              lang,
            });
            return {
              indication: readable.label || null,
              indicationFull: readable.full && readable.full !== readable.label ? readable.full : null,
            };
          })(),
          technologyLabel: (() => {
            const tech = item.row.technology;
            const text =
              lang === "it"
                ? tech?.it || tech?.en || ""
                : tech?.en || tech?.it || "";
            const cleaned = text.replace(/\s+/g, " ").trim();
            if (cleaned && !isPersonBioScrap(cleaned)) return cleaned;
            // Fallback: short scientific value proposition (never team bios).
            const vp =
              lang === "it"
                ? item.row.valueProposition?.it || item.row.valueProposition?.en || ""
                : item.row.valueProposition?.en || item.row.valueProposition?.it || "";
            const vpClean = vp.replace(/\s+/g, " ").trim();
            if (vpClean && !isPersonBioScrap(vpClean) && vpClean.length <= 180) return vpClean;
            return null;
          })(),
          molecularTarget: molecularTargetFromText(blob),
          team: companyTeamCell(item.row),
          // Rose row highlight = CT.gov clinical programs only (not bare stage labels).
          clinicalStage: companyHasClinicalPrograms(item.row),
          nasdaqTicker: item.row.nasdaqTicker || null,
          companyStage: companyStageBucketLabel(companyStageBucket(item.row), lang),
          lastFundingSeries: companyLastFundingSeries(item.row),
          totalRaised: companyTotalRaisedLabel(item.row),
          clinicalPhase: item.row.clinicalPrimary?.phase || null,
          clinicalCompletion:
            item.row.clinicalPrimary?.primaryCompletion ||
            item.row.clinicalPrimary?.completion ||
            null,
          clinicalData:
            item.row.clinicalPrimary?.dataSummary ||
            (item.row.clinicalPrimary?.hasResults
              ? lang === "it"
                ? "Risultati CT.gov"
                : "CT.gov results"
              : item.row.clinicalPrimary?.nctId || null),
          clinicalNctId: item.row.clinicalPrimary?.nctId || null,
          clinicalHref: item.row.clinicalPrimary?.href || null,
        };
      }),
    [classified, lang],
  );

  const indicationById = useMemo(() => {
    const map = new Map<string, Classified>();
    for (const item of classified) map.set(item.row.id, item);
    return map;
  }, [classified]);

  const recent = useMemo(
    () =>
      classified.filter((c) => incorporatedWithinDays(c.row.incorporatedOn, STARTUP_RECENT_DAYS)),
    [classified],
  );

  const itCount = classified.filter((c) => c.country === "it").length;
  const ukCount = classified.filter((c) => c.country === "uk").length;
  const usCount = classified.filter((c) => c.country === "us").length;
  const itRecent = recent.filter((c) => c.country === "it").length;
  const ukRecent = recent.filter((c) => c.country === "uk").length;
  const usRecent = recent.filter((c) => c.country === "us").length;
  const companyAll = ukCount + itCount + usCount;
  const recentAll = ukRecent + itRecent + usRecent;
  const selectedCount =
    mapCountry === "uk"
      ? ukCount
      : mapCountry === "it"
        ? itCount
        : mapCountry === "us"
          ? usCount
          : companyAll;
  const selectedRecent =
    mapCountry === "uk"
      ? ukRecent
      : mapCountry === "it"
        ? itRecent
        : mapCountry === "us"
          ? usRecent
          : recentAll;

  const enrichFunnel = useMemo(() => {
    let pending = 0;
    let partial = 0;
    let enriched = 0;
    let withArea = 0;
    for (const c of classified) {
      if (c.area) withArea += 1;
      const st = String(c.row.enrichStatus || "pending").toLowerCase();
      if (st === "enriched") enriched += 1;
      else if (st === "partial") partial += 1;
      else pending += 1;
    }
    return { pending, partial, enriched, withArea, noArea: classified.length - withArea };
  }, [classified]);

  const enrichScoped = useMemo(() => {
    const rows = mapCountry ? classified.filter((c) => c.country === mapCountry) : classified;
    let pending = 0;
    let partial = 0;
    let withArea = 0;
    for (const c of rows) {
      if (c.area) withArea += 1;
      const st = String(c.row.enrichStatus || "pending").toLowerCase();
      if (st === "partial") partial += 1;
      else if (st !== "enriched") pending += 1;
    }
    return { pending, partial, withArea };
  }, [classified, mapCountry]);

  const queryNorm = normalizeSearch(companyQuery);
  const searchActive = queryNorm.length >= 2;

  const searchHits = useMemo(() => {
    if (!searchActive) return [];
    // Search the full desk (any activity kind); pies/roster stay on activityFilter.
    const hits = classifiedAll.filter((c) => companyMatchesQuery(c, queryNorm));
    hits.sort((a, b) => {
      const an = normalizeSearch(a.row.name);
      const bn = normalizeSearch(b.row.name);
      const aStarts = an.startsWith(queryNorm) ? 0 : 1;
      const bStarts = bn.startsWith(queryNorm) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return String(b.row.incorporatedOn || "").localeCompare(String(a.row.incorporatedOn || ""));
    });
    return hits.slice(0, 100);
  }, [classifiedAll, queryNorm, searchActive]);

  const openingRows = useMemo(() => {
    const fortnight = classified.filter((c) =>
      incorporatedWithinDays(c.row.incorporatedOn, STARTUP_FORTNIGHT_DAYS),
    );
    const filtered = searchActive
      ? fortnight.filter((c) => companyMatchesQuery(c, queryNorm))
      : fortnight;
    return [...filtered]
      .sort((a, b) =>
        String(b.row.incorporatedOn || "").localeCompare(String(a.row.incorporatedOn || "")),
      )
      .map((item) => openingRow(item, lang));
  }, [classified, searchActive, queryNorm, lang]);

  const openingById = useMemo(() => {
    const map = new Map<string, Classified>();
    for (const item of classified) map.set(item.row.id, item);
    return map;
  }, [classified]);

  return (
    <DeskPageScroll data-page="platformStartups" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 py-5 pb-12 sm:px-5">
        <header>
          <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
            Start-ups
          </h1>
          <p className="mb-0 mt-1.5 max-w-[90ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Si apre con le newco delle ultime 2 settimane. Sotto, le indicazioni: clicca una fetta, poi modality o tecnologia."
              : "Opens on newcos from the last 2 weeks. Below, indications: click a slice, then a modality or a technology."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Attività" : "Activity"}
            </span>
            {(
              [
                ...STARTUP_ACTIVITY_ORDER.map(
                  (id) => [id, STARTUP_ACTIVITY_LABEL[id][lang], activityCounts[id]] as const,
                ),
                ["all", it ? "Tutte" : "All", classifiedAll.length] as const,
              ]
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                className={`rounded-md border px-2 py-1 text-[11px] ${
                  activityFilter === id
                    ? "border-black/30 bg-black/[0.06] font-semibold text-black"
                    : "border-black/10 text-black/70 hover:bg-black/[0.03]"
                }`}
                onClick={() => setActivityFilter(id)}
              >
                {label} ({n})
              </button>
            ))}
            <span className="mx-1 h-4 w-px bg-black/15" aria-hidden />
            <button
              type="button"
              className={`rounded-md border px-2.5 py-1 text-[11px] ${
                clinicalOnly
                  ? "border-rose-400/70 bg-rose-100 font-semibold text-rose-950"
                  : "border-rose-200/80 text-rose-800/80 hover:bg-rose-50"
              }`}
              title={
                it
                  ? "Mostra solo società in clinica (stage clinico / Ph1–3 / CT.gov)"
                  : "Show only clinical-stage companies (clinical / Ph1–3 / CT.gov)"
              }
              onClick={() => setClinicalOnly((v) => !v)}
            >
              {it ? "Clinical" : "Clinical"} ({clinicalCountInActivity})
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="startup-company-search">
              {it ? "Cerca società" : "Search company"}
            </label>
            <input
              id="startup-company-search"
              type="search"
              value={companyQuery}
              onChange={(e) => {
                setCompanyQuery(e.target.value);
                setSearchOpenId(null);
              }}
              placeholder={
                it
                  ? "Cerca società (nome, CF, città, sito)…"
                  : "Search company (name, number, city, site)…"
              }
              className="min-w-[min(100%,320px)] flex-1 rounded-md border border-[rgb(var(--border))] bg-white px-3 py-2 text-[13px] text-ink outline-none ring-[rgb(var(--accent))]/30 placeholder:text-ink-muted focus:ring-2"
              autoComplete="off"
              spellCheck={false}
            />
            {companyQuery ? (
              <button
                type="button"
                className="rounded-md border border-black/10 px-2.5 py-2 text-[12px] text-ink-muted hover:bg-black/5"
                onClick={() => {
                  setCompanyQuery("");
                  setSearchOpenId(null);
                }}
              >
                {it ? "Pulisci" : "Clear"}
              </button>
            ) : null}
          </div>
        </header>

        <SessionOpeningList
          it={it}
          title={
            it
              ? `Ultime 2 settimane · ${openingRows.length} newco`
              : `Last 2 weeks · ${openingRows.length} newcos`
          }
          blurb={
            it
              ? "Incorporate negli ultimi 14 giorni (US: Form D; FR: NAF; DE/NL/DK/…: OpenCorporates). Area, patent cliff, LOE a rischio, modality, paese, città. Colori per paese; rosa = clinica."
              : "Incorporated in the last 14 days (US: Form D; FR: NAF; DE/NL/DK/…: OpenCorporates). Area, patent cliff, LOE at risk, modality, country, city. Country colours; rose = clinical."
          }
          rows={openingRows}
          empty={
            it
              ? "Nessuna newco nelle ultime 2 settimane per questo filtro."
              : "No newcos in the last 2 weeks for this filter."
          }
          renderDetail={(id) => {
            const item = openingById.get(id);
            if (!item) return null;
            return <StartupCompanyCardBody row={item.row} lang={lang} area={item.area} />;
          }}
        />

        {searchActive ? (
          <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">
                  {it ? "Ricerca società (desk intero)" : "Company search (full desk)"}
                </p>
                <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">
                  {it
                    ? `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} risultati per «${companyQuery.trim()}» · colori paese (UK/IT/US/FR/DE/NL/DK/…) · rosa clinica`
                    : `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} results for “${companyQuery.trim()}” · country colours (UK/IT/US/FR/DE/NL/DK/…) · rose = clinical`}
                </p>
              </div>
            </div>
            <ul className="m-0 max-h-[420px] list-none space-y-1.5 overflow-auto p-0">
              {searchHits.map(({ row, country, city, area, modalities, activity }) => {
                const clinical = isClinicalStageCompany(row);
                const chrome = ukItCountryChrome(country, clinical);
                const open = searchOpenId === row.id;
                const siteBrand = startupWebsiteBrand(row);
                const brandMismatch = startupWebsiteBrandMismatch(row);
                return (
                  <li key={`search-${row.id}`}>
                    <button
                      type="button"
                      className={`w-full rounded-md border px-2.5 py-2 text-left text-black ${chrome.card} ${
                        open ? chrome.headerOpen : chrome.header
                      }`}
                      onClick={() => setSearchOpenId(open ? null : row.id)}
                      aria-expanded={open}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold ${chrome.badge}`}
                        >
                          {country.toUpperCase()}
                        </span>
                        {clinical ? (
                          <span className="rounded border border-rose-300/80 bg-rose-100 px-1.5 py-0 text-[10px] font-semibold uppercase tracking-wide text-rose-950">
                            Clinical
                          </span>
                        ) : null}
                        <span className="font-mono text-[10.5px] text-black/70">
                          {row.incorporatedOn || "—"} · {city}
                        </span>
                        <span className="rounded border border-black/15 bg-white/80 px-1 text-[10px] font-medium text-black/75">
                          {STARTUP_ACTIVITY_LABEL[activity][lang]}
                        </span>
                        <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80">
                          {area
                            ? STARTUP_AREA_LABEL[area]?.[lang] || area
                            : companyIsPlatform(row)
                              ? STARTUP_AREA_PIE_LABEL.platform[lang]
                              : STARTUP_AREA_PIE_LABEL.uncategorized[lang]}
                        </span>
                        {modalities.map((m) => (
                          <span
                            key={m}
                            className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                          >
                            {STARTUP_MODALITY_LABEL[m]?.[lang] || m}
                          </span>
                        ))}
                        {row.nasdaqTicker ? (
                          <span
                            className="inline-flex items-center gap-0.5 rounded-full border border-indigo-300/80 bg-indigo-50 px-1.5 py-0 text-[9.5px] font-bold uppercase tracking-wide text-indigo-800"
                            title={it ? `Quotata Nasdaq · ${row.nasdaqTicker}` : `Nasdaq-listed · ${row.nasdaqTicker}`}
                          >
                            IPO{" "}
                            <span className="font-mono font-semibold normal-case tracking-normal">
                              {String(row.nasdaqTicker).toUpperCase()}
                            </span>
                          </span>
                        ) : null}
                      </div>
                      <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                          {it ? "Registro · " : "Registry · "}
                        </span>
                        {row.name}
                      </p>
                      {brandMismatch && siteBrand ? (
                        <p className="mb-0 mt-0.5 text-[12px] leading-snug text-black/80">
                          <span className="font-semibold text-indigo-900">
                            {it ? "Brand sul sito (non IT): " : "Website brand (not local registry): "}
                          </span>
                          {siteBrand}
                          {row.website ? (
                            <span className="ml-1 font-mono text-[10.5px] text-black/55">
                              · {String(row.website).replace(/^https?:\/\//, "").replace(/\/$/, "")}
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      {open ? <StartupCompanyCardBody row={row} lang={lang} area={area} /> : null}
                    </button>
                  </li>
                );
              })}
              {!searchHits.length ? (
                <li className="px-1 py-3 text-[12.5px] text-ink-muted">
                  {it
                    ? "Nessuna società trovata sul desk. Prova un altro nome o CF."
                    : "No company found on the desk. Try another name or company number."}
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        <section
          className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--border))] sm:grid-cols-3 lg:grid-cols-6"
          aria-label={it ? "Conteggi" : "Counts"}
        >
          {(mapCountry
            ? [
                {
                  n: String(selectedCount),
                  label:
                    mapCountry === "uk"
                      ? it
                        ? "UK biotech (totale)"
                        : "UK biotech (total)"
                      : mapCountry === "us"
                        ? it
                          ? "US Form D (totale)"
                          : "US Form D (total)"
                        : it
                          ? "Italia biotech (totale)"
                          : "Italy biotech (total)",
                },
                {
                  n: String(selectedRecent),
                  label: it ? "Newco ultimo mese" : "Newcos last month",
                },
                {
                  n: `${enrichScoped.withArea} · ${enrichScoped.partial} · ${enrichScoped.pending}`,
                  label: it
                    ? "TA disease · partial · coda enrich"
                    : "Disease TA · partial · enrich queue",
                },
              ]
            : [
                {
                  n: String(ukCount),
                  label: it ? "UK biotech (totale)" : "UK biotech (total)",
                },
                {
                  n: String(itCount),
                  label: it ? "Italia biotech (totale)" : "Italy biotech (total)",
                },
                {
                  n: String(usCount),
                  label: it ? "US Form D (totale)" : "US Form D (total)",
                },
                {
                  n: String(companyAll),
                  label: it ? "Totale UK+IT+US" : "Total UK+IT+US",
                },
                {
                  n: `${ukRecent} · ${itRecent} · ${usRecent}`,
                  label: it ? "UK · IT · US (mese)" : "UK · IT · US (month)",
                },
                {
                  n: `${enrichFunnel.withArea} · ${enrichFunnel.partial} · ${enrichFunnel.pending}`,
                  label: it
                    ? "TA disease · partial · coda enrich"
                    : "Disease TA · partial · enrich queue",
                },
              ]
          ).map((cell) => (
            <div key={cell.label} className="flex flex-col gap-0.5 bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3">
              <b className="font-mono text-[22px] font-medium tabular-nums text-ink">{cell.n}</b>
              <span className="text-[12px] leading-snug text-ink-muted">{cell.label}</span>
            </div>
          ))}
        </section>


        <IndicationAreaSession
          key={`${activityFilter}-${clinicalOnly ? "clinical" : "all"}`}
          it={it}
          lang={lang}
          title={
            it
              ? "Indicazioni · Top 5 LOE + Alzheimer, poi le altre aree"
              : "Indications · Top 5 LOE + Alzheimer, then the other areas"
          }
          blurb={
            it
              ? `Colori vivaci = Top 5 + Alzheimer, poi le altre aree. Platform technology è trasversale: può coprire più indicazioni. Not yet enriched = né area né cue di piattaforma. Clicca la fetta, poi una modality o una tecnologia. Solo l’attività scelta in alto (${enrichFunnel.noArea} senza area disease).`
              : `Vivid colors = Top 5 + Alzheimer, then the other areas. Platform = reusable / plug-and-play tech with no single indication (products for named diseases stay in that area). Modality = oligo / protein / small mol only — not platform. Only the activity selected above (${enrichFunnel.noArea} with no disease area).`
          }
          items={indicationItems}
          onCountryChange={onMapCountry}
          noun={{
            singular: { en: "company", it: "società" },
            plural: { en: "companies", it: "società" },
          }}
          peopleColumn="team"
          renderDive={(item) => {
            const found = indicationById.get(item.id);
            if (!found) return null;
            return <StartupCompanyCardBody row={found.row} lang={lang} area={found.area} />;
          }}
        />
      </div>
    </DeskPageScroll>
  );
}
