/**
 * Start-ups desk — biotech newcos (UK + IT).
 * Section 0: roster of incorporations in the last 4 weeks (biweekly +14d ingest).
 * Sections 1–2: full desk split by therapeutic area / modality pies (+ uncategorized).
 */
import { useEffect, useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { DeskPageScroll } from "./DeskPageScroll";
import { TargetCoverageCountryMap } from "./IndicationLoeDesk";
import { fetchPlatformsDesk } from "../api/supernova";
import {
  applyPlatformsDeskOverlay,
  deskCompanies,
  type PlatformCompany,
} from "../sheet/modalityPlatformPatentScreen";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import {
  STARTUP_AREA_LABEL,
  STARTUP_AREA_PIE_COLOR,
  STARTUP_AREA_PIE_LABEL,
  STARTUP_AREA_PIE_ORDER,
  STARTUP_MODALITY_LABEL,
  STARTUP_MODALITY_PIE_COLOR,
  STARTUP_MODALITY_PIE_LABEL,
  STARTUP_MODALITY_PIE_ORDER,
  STARTUP_ACTIVITY_LABEL,
  STARTUP_RECENT_DAYS,
  STARTUP_UNCATEGORIZED,
  classifyStartupActivityKind,
  classifyStartupArea,
  classifyStartupModality,
  incorporatedWithinDays,
  startupCity,
  startupModalities,
  type StartupActivityKind,
  type StartupAreaId,
  type StartupAreaPieId,
  type StartupModalityId,
  type StartupModalityPieId,
} from "../sheet/platformStartupVerticals";
import { StartupCompanyCardBody } from "./StartupCompanyCard";

type Classified = {
  row: PlatformCompany;
  area: StartupAreaId | null;
  modality: StartupModalityId | null;
  modalities: StartupModalityId[];
  activity: StartupActivityKind;
  city: string;
  country: "it" | "uk";
};

type ActivityFilter = StartupActivityKind | "all";

type AxisKind = "area" | "modality";

function StartupAxisSection<T extends string>({
  it,
  lang,
  title,
  blurb,
  order,
  label,
  color,
  selectedId,
  onSelect,
  rowsFor,
  selectedCity,
  onSelectCity,
  openId,
  onOpenId,
}: {
  it: boolean;
  lang: "en" | "it";
  title: string;
  blurb: string;
  order: readonly T[];
  label: Record<T, { en: string; it: string }>;
  color: Record<T, string>;
  selectedId: T | null;
  onSelect: (id: T) => void;
  rowsFor: (id: T) => Classified[];
  selectedCity: string | null;
  onSelectCity: (city: string | null) => void;
  openId: string | null;
  onOpenId: (id: string | null) => void;
}) {
  const slices = order.map((id) => {
    const rows = rowsFor(id);
    return { id, rows, value: rows.length };
  });
  const total = slices.reduce((sum, s) => sum + s.value, 0) || 1;
  const chartData = slices
    .filter((s) => s.value > 0)
    .map((s) => ({
      id: s.id,
      name: label[s.id][lang],
      value: s.value,
      pct: Math.round((s.value / total) * 1000) / 10,
      fill: color[s.id],
    }));

  const selected = slices.find((s) => s.id === selectedId) ?? null;
  const inSlice = selected?.rows ?? [];

  const citiesFor = (country: "it" | "uk") => {
    const cities = new Set<string>();
    for (const item of inSlice) {
      if (item.country !== country) continue;
      cities.add(item.row.mapCity || item.city);
    }
    return cities;
  };
  const filtered = inSlice.filter((item) => {
    if (!selectedCity) return true;
    const pin = item.row.mapCity || item.city;
    return pin === selectedCity || item.city === selectedCity;
  });

  return (
    <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
      <div className="mb-2 min-w-0">
        <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">{title}</p>
        <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">{blurb}</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,200px)_minmax(0,0.95fr)_minmax(0,1.15fr)]">
        <div className="h-[220px] min-w-0">
          {chartData.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={80}
                  paddingAngle={1.4}
                  style={{ cursor: "pointer" }}
                  onClick={(_, index) => {
                    const row = chartData[index];
                    if (row) onSelect(row.id);
                  }}
                >
                  {chartData.map((row) => (
                    <Cell
                      key={row.id}
                      fill={row.fill}
                      stroke={selectedId === row.id ? "#0f172a" : "#fff"}
                      strokeWidth={selectedId === row.id ? 2 : 1}
                      opacity={selectedId && selectedId !== row.id ? 0.45 : 1}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number, _name, item) => {
                    const pct = (item?.payload as { pct?: number } | undefined)?.pct;
                    return [`${value} (${pct ?? 0}%)`, it ? "Newco" : "Newcos"];
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="m-0 flex h-full items-center justify-center px-2 text-center text-[12px] text-ink-muted">
              {it ? "Nessuna newco sul desk per questa torta." : "No newcos on the desk for this pie."}
            </p>
          )}
        </div>

        <ul className="m-0 grid list-none grid-cols-1 gap-1 p-0 content-start">
          {slices.map((slice) => {
            const on = selectedId === slice.id;
            const pct = Math.round((slice.value / total) * 1000) / 10;
            return (
              <li key={slice.id}>
                <button
                  type="button"
                  className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left ${
                    on ? "border-slate-800/40 bg-slate-900/5" : "border-transparent hover:bg-black/5"
                  }`}
                  onClick={() => onSelect(slice.id)}
                >
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ background: color[slice.id] }}
                  />
                  <span className="min-w-0 flex-1 text-[12px] font-medium text-ink">
                    {label[slice.id][lang]}
                  </span>
                  <span className="font-mono text-[11.5px] tabular-nums text-ink-muted">
                    {slice.value}
                    <span className="ml-1 text-ink-muted/70">{pct}%</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <TargetCoverageCountryMap
            country="uk"
            it={it}
            activeCities={citiesFor("uk")}
            instituteCount={inSlice.filter((r) => r.country === "uk").length}
            selectedCity={selectedCity}
            onSelectCity={(city) => onSelectCity(selectedCity === city ? null : city)}
            pinColor={selectedId ? color[selectedId] : "#64748b"}
            entityNoun={{
              singular: { en: "newco", it: "newco" },
              plural: { en: "newcos", it: "newco" },
            }}
          />
          <TargetCoverageCountryMap
            country="it"
            it={it}
            activeCities={citiesFor("it")}
            instituteCount={inSlice.filter((r) => r.country === "it").length}
            selectedCity={selectedCity}
            onSelectCity={(city) => onSelectCity(selectedCity === city ? null : city)}
            pinColor={selectedId ? color[selectedId] : "#64748b"}
            entityNoun={{
              singular: { en: "newco", it: "newco" },
              plural: { en: "newcos", it: "newco" },
            }}
          />
        </div>
      </div>

      {selectedId ? (
        <div className="mt-3 border-t border-black/10 pt-3">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="m-0 text-[12px] font-semibold text-ink">
                {label[selectedId][lang]}
                {selectedCity ? ` · ${selectedCity}` : ""}
              </p>
              <p className="mb-0 mt-0.5 text-[11.5px] text-ink-muted">
                {it
                  ? `${filtered.length} società · verde Italia / azzurro Regno Unito`
                  : `${filtered.length} companies · green Italy / azure United Kingdom`}
              </p>
            </div>
            {selectedCity ? (
              <button
                type="button"
                className="rounded-md border border-[rgb(var(--border))] px-2 py-1 text-[11px] text-ink-muted hover:bg-black/5"
                onClick={() => onSelectCity(null)}
              >
                {it ? "Tutte le città" : "All cities"}
              </button>
            ) : null}
          </div>

          <ul className="m-0 max-h-[360px] list-none space-y-1.5 overflow-auto p-0">
            {filtered.map(({ row, country, city, area, modalities, activity }) => {
              const chrome = ukItCountryChrome(country);
              const open = openId === row.id;
              const patents = row.patentNumbers || [];
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    className={`w-full rounded-md border px-2.5 py-2 text-left text-black ${chrome.card} ${
                      open ? chrome.headerOpen : chrome.header
                    }`}
                    onClick={() => onOpenId(open ? null : row.id)}
                    aria-expanded={open}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold ${chrome.badge}`}>
                        {country.toUpperCase()}
                      </span>
                      <span className="font-mono text-[10.5px] text-black/70">
                        {row.incorporatedOn || "—"} · {city}
                      </span>
                      <span className="rounded border border-black/15 bg-white/80 px-1 text-[10px] font-medium text-black/75">
                        {STARTUP_ACTIVITY_LABEL[activity][lang]}
                      </span>
                      {area ? (
                        <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80">
                          {STARTUP_AREA_LABEL[area][lang]}
                        </span>
                      ) : null}
                      {modalities.map((m) => (
                        <span
                          key={m}
                          className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                        >
                          {STARTUP_MODALITY_LABEL[m][lang]}
                        </span>
                      ))}
                    </div>
                    <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                      {row.href ? (
                        <a
                          href={row.href}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[rgb(var(--accent))] hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {row.name}
                        </a>
                      ) : (
                        row.name
                      )}
                    </p>
                    <p className="mb-0 mt-0.5 text-[11px] text-black/75">
                      {(row.techHints || []).join(", ") ||
                        (row.sicCodes || []).slice(0, 3).join(", ") ||
                        "—"}
                      {row.developmentStage && row.developmentStage !== "unknown"
                        ? ` · ${row.developmentStage}`
                        : ""}
                      {patents.length ? ` · ${patents.length} OPS` : ""}
                      {(row.founders || []).length ? ` · ${row.founders!.length} founders` : ""}
                      {row.website ? " · web" : ""}
                    </p>
                    {open ? <StartupCompanyCardBody row={row} lang={lang} area={area} /> : null}
                  </button>
                </li>
              );
            })}
            {!filtered.length ? (
              <li className="px-1 py-3 text-[12.5px] text-ink-muted">
                {it
                  ? "Nessuna newco in questa fetta / città."
                  : "No newcos in this slice / city."}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

type CountryFilter = "all" | "uk" | "it";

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
      item.area ? STARTUP_AREA_LABEL[item.area].en : "",
      item.area ? STARTUP_AREA_LABEL[item.area].it : "",
    ]
      .filter(Boolean)
      .join(" "),
  );
  return qNorm.split(/\s+/).every((tok) => hay.includes(tok));
}

export function PlatformStartupsPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [deskRevision, setDeskRevision] = useState(0);
  const [activeAxis, setActiveAxis] = useState<AxisKind>("area");
  const [areaId, setAreaId] = useState<StartupAreaPieId | null>("oncology");
  const [modalityId, setModalityId] = useState<StartupModalityPieId | null>("platform");
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [countryFilter, setCountryFilter] = useState<CountryFilter>("all");
  /** Default therapeutics — hide diagnostics / lab tools noise on pies + roster. */
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("therapeutics");
  const [rosterOpenId, setRosterOpenId] = useState<string | null>(null);
  const [companyQuery, setCompanyQuery] = useState("");
  const [searchOpenId, setSearchOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const desk = await fetchPlatformsDesk();
        if (cancelled) return;
        applyPlatformsDeskOverlay({
          companies: (desk.companies || []) as PlatformCompany[],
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

  const companies = useMemo(() => deskCompanies(), [deskRevision]);

  const classifiedAll = useMemo<Classified[]>(
    () =>
      companies.map((row) => ({
        row,
        area: classifyStartupArea(row),
        modality: classifyStartupModality(row),
        modalities: startupModalities(row),
        activity: classifyStartupActivityKind(row),
        city: startupCity(row),
        country: (row.country === "it" ? "it" : "uk") as "it" | "uk",
      })),
    [companies],
  );

  const activityCounts = useMemo(() => {
    const counts: Record<StartupActivityKind, number> = {
      therapeutics: 0,
      diagnostics: 0,
      lab_tools: 0,
      other: 0,
    };
    for (const c of classifiedAll) counts[c.activity] += 1;
    return counts;
  }, [classifiedAll]);

  const classified = useMemo(
    () =>
      activityFilter === "all"
        ? classifiedAll
        : classifiedAll.filter((c) => c.activity === activityFilter),
    [classifiedAll, activityFilter],
  );

  const recent = useMemo(
    () =>
      classified.filter((c) => incorporatedWithinDays(c.row.incorporatedOn, STARTUP_RECENT_DAYS)),
    [classified],
  );

  const itCount = classified.filter((c) => c.country === "it").length;
  const ukCount = classified.filter((c) => c.country === "uk").length;
  const itRecent = recent.filter((c) => c.country === "it").length;
  const ukRecent = recent.filter((c) => c.country === "uk").length;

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

  const roster = useMemo(() => {
    const rows =
      countryFilter === "all" ? recent : recent.filter((c) => c.country === countryFilter);
    const filtered = searchActive
      ? rows.filter((c) => companyMatchesQuery(c, queryNorm))
      : rows;
    return [...filtered].sort((a, b) =>
      String(b.row.incorporatedOn || "").localeCompare(String(a.row.incorporatedOn || "")),
    );
  }, [recent, countryFilter, searchActive, queryNorm]);

  const rowsForArea = (id: StartupAreaPieId) => {
    const base =
      id === STARTUP_UNCATEGORIZED
        ? classified.filter((c) => !c.area)
        : classified.filter((c) => c.area === id);
    return searchActive ? base.filter((c) => companyMatchesQuery(c, queryNorm)) : base;
  };

  const rowsForModality = (id: StartupModalityPieId) => {
    const base =
      id === STARTUP_UNCATEGORIZED
        ? classified.filter((c) => !c.modality)
        : classified.filter((c) => c.modalities.includes(id) || c.modality === id);
    return searchActive ? base.filter((c) => companyMatchesQuery(c, queryNorm)) : base;
  };

  const pickArea = (id: StartupAreaPieId) => {
    setActiveAxis("area");
    setAreaId((prev) => (prev === id && activeAxis === "area" ? null : id));
    setSelectedCity(null);
    setOpenId(null);
  };
  const pickModality = (id: StartupModalityPieId) => {
    setActiveAxis("modality");
    setModalityId((prev) => (prev === id && activeAxis === "modality" ? null : id));
    setSelectedCity(null);
    setOpenId(null);
  };

  return (
    <DeskPageScroll data-page="platformStartups" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 py-5 pb-12 sm:px-5">
        <header>
          <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
            Start-ups
          </h1>
          <p className="mb-0 mt-1.5 max-w-[90ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Barra e torte rispettano il filtro attività (default: terapeutici). Diagnostici e lab tools restano sul desk ma fuori dalla vista LOE. Roster = ultime 4 settimane."
              : "KPIs and pies follow the activity filter (default: therapeutics). Diagnostics and lab tools stay on the desk but out of the LOE view. Roster = last 4 weeks."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Attività" : "Activity"}
            </span>
            {(
              [
                ["therapeutics", STARTUP_ACTIVITY_LABEL.therapeutics[lang], activityCounts.therapeutics],
                ["diagnostics", STARTUP_ACTIVITY_LABEL.diagnostics[lang], activityCounts.diagnostics],
                ["lab_tools", STARTUP_ACTIVITY_LABEL.lab_tools[lang], activityCounts.lab_tools],
                ["other", STARTUP_ACTIVITY_LABEL.other[lang], activityCounts.other],
                ["all", it ? "Tutte" : "All", classifiedAll.length],
              ] as const
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                className={`rounded-md border px-2 py-1 text-[11px] ${
                  activityFilter === id
                    ? "border-black/30 bg-black/[0.06] font-semibold text-black"
                    : "border-black/10 text-black/70 hover:bg-black/[0.03]"
                }`}
                onClick={() => {
                  setActivityFilter(id);
                  setAreaId(null);
                  setModalityId(null);
                  setSelectedCity(null);
                  setOpenId(null);
                  setRosterOpenId(null);
                }}
              >
                {label} ({n})
              </button>
            ))}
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

        {searchActive ? (
          <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">
                  {it ? "Ricerca società (desk intero)" : "Company search (full desk)"}
                </p>
                <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">
                  {it
                    ? `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} risultati per «${companyQuery.trim()}» · verde Italia / azzurro UK`
                    : `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} results for “${companyQuery.trim()}” · green Italy / azure UK`}
                </p>
              </div>
            </div>
            <ul className="m-0 max-h-[420px] list-none space-y-1.5 overflow-auto p-0">
              {searchHits.map(({ row, country, city, area, modalities, activity }) => {
                const chrome = ukItCountryChrome(country);
                const open = searchOpenId === row.id;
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
                        <span className="font-mono text-[10.5px] text-black/70">
                          {row.incorporatedOn || "—"} · {city}
                        </span>
                        <span className="rounded border border-black/15 bg-white/80 px-1 text-[10px] font-medium text-black/75">
                          {STARTUP_ACTIVITY_LABEL[activity][lang]}
                        </span>
                        {area ? (
                          <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80">
                            {STARTUP_AREA_LABEL[area][lang]}
                          </span>
                        ) : (
                          <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/55">
                            {it ? "senza area" : "no area"}
                          </span>
                        )}
                        {modalities.map((m) => (
                          <span
                            key={m}
                            className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                          >
                            {STARTUP_MODALITY_LABEL[m][lang]}
                          </span>
                        ))}
                      </div>
                      <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                        {row.name}
                      </p>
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
          {[
            [String(ukCount), it ? "UK biotech (totale)" : "UK biotech (total)"],
            [String(itCount), it ? "Italia biotech (totale)" : "Italy biotech (total)"],
            [String(companies.length), it ? "Totale UK+IT" : "Total UK+IT"],
            [String(recent.length), it ? "Newco ultimo mese" : "Newcos last month"],
            [
              `${ukRecent} · ${itRecent}`,
              it ? "UK · IT (ultimo mese)" : "UK · IT (last month)",
            ],
            [
              `${enrichFunnel.withArea} · ${enrichFunnel.partial} · ${enrichFunnel.pending}`,
              it
                ? "TA disease · partial · coda enrich"
                : "Disease TA · partial · enrich queue",
            ],
          ].map(([n, countLabel]) => (
            <div key={countLabel} className="flex flex-col gap-0.5 bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3">
              <b className="font-mono text-[22px] font-medium tabular-nums text-ink">{n}</b>
              <span className="text-[12px] leading-snug text-ink-muted">{countLabel}</span>
            </div>
          ))}
        </section>

        <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">
                {it
                  ? `0 · Newco recenti (${STARTUP_RECENT_DAYS} giorni)`
                  : `0 · Recent newcos (${STARTUP_RECENT_DAYS} days)`}
              </p>
              <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">
                {it
                  ? "Solo incorporate nelle ultime 4 settimane. Aggiornamento biweekly (+14 giorni). Verde = Italia, azzurro = UK."
                  : "Incorporated in the last 4 weeks only. Biweekly refresh (+14 days). Green = Italy, azure = UK."}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["it", it ? `Italia (${itRecent})` : `Italy (${itRecent})`],
                  ["uk", it ? `UK (${ukRecent})` : `UK (${ukRecent})`],
                  ["all", it ? `Tutte (${recent.length})` : `All (${recent.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`rounded-md border px-2 py-1 text-[11px] ${
                    countryFilter === id
                      ? "border-black/30 bg-black/[0.06] font-semibold text-black"
                      : "border-black/10 text-black/70 hover:bg-black/[0.03]"
                  }`}
                  onClick={() => {
                    setCountryFilter(id);
                    setRosterOpenId(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <ul className="m-0 max-h-[320px] list-none space-y-1.5 overflow-auto p-0">
            {roster.map(({ row, country, city, area, modalities, activity }) => {
              const chrome = ukItCountryChrome(country);
              const open = rosterOpenId === row.id;
              return (
                <li key={`roster-${row.id}`}>
                  <button
                    type="button"
                    className={`w-full rounded-md border px-2.5 py-2 text-left text-black ${chrome.card} ${
                      open ? chrome.headerOpen : chrome.header
                    }`}
                    onClick={() => setRosterOpenId(open ? null : row.id)}
                    aria-expanded={open}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold ${chrome.badge}`}>
                        {country.toUpperCase()}
                      </span>
                      <span className="font-mono text-[10.5px] text-black/70">
                        {row.incorporatedOn || "—"} · {city}
                      </span>
                      <span className="rounded border border-black/15 bg-white/80 px-1 text-[10px] font-medium text-black/75">
                        {STARTUP_ACTIVITY_LABEL[activity][lang]}
                      </span>
                      {area ? (
                        <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80">
                          {STARTUP_AREA_LABEL[area][lang]}
                        </span>
                      ) : (
                        <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/55">
                          {it ? "senza area" : "no area"}
                        </span>
                      )}
                      {modalities.map((m) => (
                        <span
                          key={m}
                          className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                        >
                          {STARTUP_MODALITY_LABEL[m][lang]}
                        </span>
                      ))}
                    </div>
                    <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">{row.name}</p>
                    {open ? <StartupCompanyCardBody row={row} lang={lang} area={area} /> : null}
                  </button>
                </li>
              );
            })}
            {!roster.length ? (
              <li className="px-1 py-3 text-[12.5px] text-ink-muted">
                {it
                  ? "Nessuna newco nelle ultime 4 settimane per questo filtro. Il biweekly aggiunge le incorporate negli ultimi 14 giorni."
                  : "No newcos in the last 4 weeks for this filter. The biweekly job adds incorporations from the last 14 days."}
              </li>
            ) : null}
          </ul>
        </section>

        <StartupAxisSection
          it={it}
          lang={lang}
          title={
            it
              ? "1 · Totale per area terapeutica · Top 5 LOE + Alzheimer + non ancora arricchite"
              : "1 · Full desk by therapeutic area · Top 5 LOE + Alzheimer + not yet enriched"
          }
          blurb={
            it
              ? `Tutto il desk. Cue di disease (sito/OPS) → sottogruppo. Grigio = ancora senza cue (${enrichFunnel.noArea}): il cascade riduce la coda a priorità Bio/Therapeutics/Pharma + siti noti — non tutte le 72110 CH hanno un’indicazione.`
              : `Full desk. Disease cue (website/OPS) → subgroup. Grey = no cue yet (${enrichFunnel.noArea}): cascade shrinks the queue (Bio/Therapeutics/Pharma + known sites first) — not every CH 72110 name has an indication.`
          }
          order={STARTUP_AREA_PIE_ORDER}
          label={STARTUP_AREA_PIE_LABEL}
          color={STARTUP_AREA_PIE_COLOR}
          selectedId={activeAxis === "area" ? areaId : null}
          onSelect={pickArea}
          rowsFor={rowsForArea}
          selectedCity={activeAxis === "area" ? selectedCity : null}
          onSelectCity={setSelectedCity}
          openId={activeAxis === "area" ? openId : null}
          onOpenId={setOpenId}
        />

        <StartupAxisSection
          it={it}
          lang={lang}
          title={
            it
              ? "2 · Totale per modality · oligo / protein / small molecule / platform + non ancora arricchite"
              : "2 · Full desk by modality · oligo / protein / small molecule / platform + not yet enriched"
          }
          blurb={
            it
              ? "Platform technology solo con keyword di delivery (ADC, LNP, linker, …). Senza cue modality → «Non ancora arricchite»."
              : "Platform technology only on delivery keywords (ADC, LNP, linker, …). No modality cue → «Not yet enriched»."
          }
          order={STARTUP_MODALITY_PIE_ORDER}
          label={STARTUP_MODALITY_PIE_LABEL}
          color={STARTUP_MODALITY_PIE_COLOR}
          selectedId={activeAxis === "modality" ? modalityId : null}
          onSelect={pickModality}
          rowsFor={rowsForModality}
          selectedCity={activeAxis === "modality" ? selectedCity : null}
          onSelectCity={setSelectedCity}
          openId={activeAxis === "modality" ? openId : null}
          onOpenId={setOpenId}
        />
      </div>
    </DeskPageScroll>
  );
}
