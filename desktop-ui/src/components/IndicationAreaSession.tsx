/**
 * Indication pie shared by Start-ups and Patents.
 * Vivid slices: Top 5 LOE + Alzheimer. Then the other identified therapeutic areas.
 * Callers pass only the rows of the activity selected at the top of the page.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TargetCoverageCountryMap } from "./IndicationLoeDesk";
import {
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_LABEL,
  PLATFORM_FAMILY_ORDER,
  PLATFORM_FAMILY_SHORT,
  paperIsHighlyCited,
  type PlatformFamilyId,
} from "../sheet/modalityPlatformPatentScreen";
import { ClampHoverText } from "./HoverFullText";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import {
  STARTUP_AREA_EXTENDED,
  STARTUP_AREA_PIE_COLOR,
  STARTUP_AREA_PIE_LABEL,
  STARTUP_AREA_PIE_ORDER,
  STARTUP_AREA_VIVID,
  STARTUP_MODALITY_COLOR,
  STARTUP_MODALITY_LABEL,
  STARTUP_MODALITY_ORDER,
  STARTUP_MODALITY_PIE_COLOR,
  STARTUP_MODALITY_PIE_LABEL,
  STARTUP_MODALITY_PIE_ORDER,
  STARTUP_PLATFORM_SLICE,
  STARTUP_TREATMENT_MODALITY_ORDER,
  STARTUP_UNCATEGORIZED,
  STARTUP_DESK_COUNTRY_LABEL,
  STARTUP_DESK_COUNTRY_ORDER,
  type StartupAreaId,
  type StartupAreaPieId,
  type StartupDeskCountry,
  type StartupModalityId,
  type StartupModalityPieId,
} from "../sheet/platformStartupVerticals";

export type IndicationDeskItem = {
  id: string;
  title: string;
  /** Disease area, `platform` when the technology is not pinned to one indication, or null when not yet enriched. */
  area: StartupAreaId | typeof STARTUP_PLATFORM_SLICE | null;
  country: StartupDeskCountry;
  city: string;
  meta: string;
  /** Composition-of-matter modality, plus `platform` for a delivery technology on a company. */
  modalities: string[];
  /** Delivery-family technologies (conjugate, linker, payload, carrier, barrier, half_life). */
  technologies: string[];
  /** Initial evidence that put the row on the desk. Review = PubMed publication type. */
  source?: "patent" | "paper" | "company" | "review";
  /** Publication / filing year of the source patent or paper. */
  year?: number | null;
  /** Authors/inventors shown in the table (click → researcher deep dive). */
  authors?: Array<{
    id: string;
    name: string;
    hIndex?: number | null;
    role?: "corresponding" | "inventor" | "first";
  }>;
  /**
   * Start-ups desk Team cell (CEO, CSO + H-index, investors, team page).
   * When set, the people column header becomes Team instead of Author.
   */
  team?: {
    ceoName?: string | null;
    csoName?: string | null;
    csoHIndex?: number | null;
    investors?: string[];
    teamPageUrl?: string | null;
  } | null;
  /** Short disease / use label for the row (not the pie area id). */
  indication?: string | null;
  /** Cleaned source sentence, shown when the cell is shorter than the text. */
  indicationFull?: string | null;
  /** Free-text technology / science summary (company desk; Gemini or site). */
  technologyLabel?: string | null;
  /** Molecular target / protein when parseable from title or abstract. */
  molecularTarget?: string | null;
  /** Citation count for a paper row. A star marks the highly cited tail. */
  citations?: number | null;
  /** Clinical-stage company (phase I–III / clinical) — pink row on Start-ups table. */
  clinicalStage?: boolean;
  /** Nasdaq / US-listed ticker when the newco matches the IPO universe. */
  nasdaqTicker?: string | null;
  /**
   * Start-ups table Phase bucket: preclinical | clinical | mkt | na
   * (company development stage — not CT.gov phase).
   */
  companyStage?: string | null;
  /** Last disclosed funding series (Seed / A / B / …) or ``na``. */
  lastFundingSeries?: string | null;
  /** Total capital raised or ``na``. */
  totalRaised?: string | null;
  /** CT.gov primary study fields — used in the company sheet, not the table Phase col. */
  clinicalPhase?: string | null;
  clinicalCompletion?: string | null;
  clinicalData?: string | null;
  clinicalNctId?: string | null;
  clinicalHref?: string | null;
};

function HoverFullText({ label, full }: { label: string; full?: string | null }) {
  const visible = label.trim();
  const complete = (full || label).trim();
  const anchor = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  if (!visible) return <>—</>;
  return (
    <span
      className="block"
      onMouseEnter={() => {
        const el = anchor.current;
        if (!el) return;
        const clamped = el.scrollHeight > el.clientHeight + 2;
        if (!clamped && complete === visible) return;
        const rect = el.getBoundingClientRect();
        const width = 340;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
        setBox({ top: rect.bottom, left });
      }}
      onMouseLeave={() => setBox(null)}
    >
      <span ref={anchor} className="line-clamp-3 block">
        {visible}
      </span>
      {box ? (
        <span
          className="fixed z-[80] max-h-[40vh] w-[340px] overflow-auto rounded-md border border-slate-300 bg-white px-3 py-2 text-[12.5px] font-normal leading-snug text-slate-900 shadow-lg"
          style={{ top: box.top, left: box.left }}
        >
          {complete}
        </span>
      ) : null}
    </span>
  );
}

type PrimaryAxis = "indication" | "modality";

type BarPick =
  | { axis: "modality"; id: StartupModalityId }
  | { axis: "technology"; id: PlatformFamilyId }
  | { axis: "area"; id: StartupAreaPieId }
  | { axis: "none"; id: "none" };

/**
 * Specificity order for the modality-first pie (one slice per row).
 * More specific product classes beat carrier/payload generics (ADC ≫ antibody / small_mol).
 */
const PRIMARY_MODALITY_PRIORITY: readonly Exclude<StartupModalityId, "platform" | "digital_health">[] =
  [
    "adc",
    "bispecific",
    "protac",
    "degrader",
    "radioligand",
    "cell_therapy",
    "gene_therapy",
    "rna",
    "vaccine",
    "peptide",
    "antibody",
    "small_mol",
  ];

/** Exclusive modality bucket for the modality-first pie (one slice per row). */
function primaryModalityOf(item: IndicationDeskItem): StartupModalityPieId {
  const drugHits = STARTUP_TREATMENT_MODALITY_ORDER.filter(
    (id) => id !== "digital_health" && item.modalities.includes(id),
  );
  // Pure Digital Health / AI (no drug modality) leaves the No modality bucket.
  if (!drugHits.length && item.modalities.includes("digital_health")) {
    return "digital_health";
  }
  for (const id of PRIMARY_MODALITY_PRIORITY) {
    if (item.modalities.includes(id)) return id;
  }
  if (item.modalities.includes("digital_health")) return "digital_health";
  if (item.modalities.includes("platform") || item.area === STARTUP_PLATFORM_SLICE) {
    return "platform";
  }
  return STARTUP_UNCATEGORIZED;
}

export function IndicationAreaSession({
  it,
  lang,
  title,
  blurb,
  items,
  noun,
  renderDive,
  onAuthorOpen,
  onDiveOpen,
  onCountryChange,
  peopleColumn,
}: {
  it: boolean;
  lang: "en" | "it";
  title: string;
  blurb: string;
  items: IndicationDeskItem[];
  noun: {
    singular: { en: string; it: string };
    plural: { en: string; it: string };
  };
  /** Product / company sheet opened from a table row. */
  renderDive?: (item: IndicationDeskItem) => ReactNode;
  /** Author/inventor name clicked in the dive sheet (open researcher deep dive). */
  onAuthorOpen?: (authorId: string, item: IndicationDeskItem) => void;
  /** Fired when a detail sheet is opened via double-click. */
  onDiveOpen?: (item: IndicationDeskItem) => void;
  /** Map / chip click selects a desk country. Null when the country filter is off. */
  onCountryChange?: (country: StartupDeskCountry | null) => void;
  /** Patents desk: authors in dive only. Start-ups desk uses Team column. */
  peopleColumn?: "authors" | "team";
}) {
  const [primaryAxis, setPrimaryAxis] = useState<PrimaryAxis>("indication");
  const [selectedAreaId, setSelectedAreaId] = useState<StartupAreaPieId | null>("oncology");
  const [selectedModalityId, setSelectedModalityId] = useState<StartupModalityPieId | null>(
    "small_mol",
  );
  const [selectedCountry, setSelectedCountry] = useState<StartupDeskCountry | null>(null);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [barPick, setBarPick] = useState<BarPick | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const choosePrimary = (next: PrimaryAxis) => {
    if (next === primaryAxis) return;
    setPrimaryAxis(next);
    setSelectedCity(null);
    setBarPick(null);
    setOpenId(null);
    // Drop legacy modality ids (e.g. old "protein" / "oligo") after taxonomy change.
    if (next === "modality") {
      setSelectedModalityId((prev) =>
        prev && (STARTUP_MODALITY_PIE_ORDER as readonly string[]).includes(prev)
          ? prev
          : "small_mol",
      );
    }
  };

  const chooseAreaSlice = (id: StartupAreaPieId) => {
    setSelectedAreaId(id);
    setSelectedCity(null);
    setBarPick(null);
    setOpenId(null);
  };

  const chooseModalitySlice = (id: StartupModalityPieId) => {
    setSelectedModalityId(id);
    setSelectedCity(null);
    setBarPick(null);
    setOpenId(null);
  };

  const chooseCountry = (country: StartupDeskCountry) => {
    setSelectedCountry((prev) => (prev === country ? null : country));
    setSelectedCity(null);
    setBarPick(null);
    setOpenId(null);
  };

  useEffect(() => {
    onCountryChange?.(selectedCountry);
  }, [selectedCountry, onCountryChange]);

  const areaSlices = useMemo(
    () =>
      STARTUP_AREA_PIE_ORDER.map((id) => {
        const rows = items.filter((item) => (item.area ?? STARTUP_UNCATEGORIZED) === id);
        return { id, rows, value: rows.length };
      }),
    [items],
  );
  const modalitySlices = useMemo(
    () =>
      STARTUP_MODALITY_PIE_ORDER.map((id) => {
        const rows = items.filter((item) => primaryModalityOf(item) === id);
        return { id, rows, value: rows.length };
      }),
    [items],
  );

  const byIndication = primaryAxis === "indication";
  const slices = byIndication ? areaSlices : modalitySlices;
  const selectedId = byIndication ? selectedAreaId : selectedModalityId;
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const shownValue = (slice: { rows: IndicationDeskItem[]; value: number }) =>
    selectedCountry ? slice.rows.filter((row) => row.country === selectedCountry).length : slice.value;
  const visibleTotal =
    (selectedCountry ? slices.reduce((sum, slice) => sum + shownValue(slice), 0) : total) || 1;
  const chartData = slices
    .map((slice) => {
      const value = shownValue(slice);
      const id = slice.id;
      return {
        id,
        name: byIndication
          ? STARTUP_AREA_PIE_LABEL[id as StartupAreaPieId]?.[lang] || String(id)
          : STARTUP_MODALITY_PIE_LABEL[id as StartupModalityPieId]?.[lang] || String(id),
        value,
        pct: Math.round((value / visibleTotal) * 1000) / 10,
        fill: byIndication
          ? STARTUP_AREA_PIE_COLOR[id as StartupAreaPieId] || "#94a3b8"
          : STARTUP_MODALITY_PIE_COLOR[id as StartupModalityPieId] || "#94a3b8",
      };
    })
    .filter((slice) => slice.value > 0);
  const selected = slices.find((slice) => slice.id === selectedId) ?? null;
  const inSlice = selected?.rows ?? [];
  const filtered = inSlice.filter(
    (item) =>
      (!selectedCountry || item.country === selectedCountry) &&
      (!selectedCity || item.city === selectedCity),
  );
  const citiesFor = (country: "it" | "uk") => {
    const cities = new Set<string>();
    for (const item of inSlice) {
      if (item.country === country && item.city) cities.add(item.city);
    }
    return cities;
  };
  const countryTag = selectedCountry
    ? STARTUP_DESK_COUNTRY_LABEL[selectedCountry]?.[lang] || selectedCountry.toUpperCase()
    : null;
  const usInSlice = inSlice.filter((row) => row.country === "us").length;
  const listFilterCountries = STARTUP_DESK_COUNTRY_ORDER.filter(
    (id) => id !== "uk" && id !== "it" && inSlice.some((row) => row.country === id),
  );
  const pinColor = byIndication
    ? selectedAreaId
      ? STARTUP_AREA_PIE_COLOR[selectedAreaId] || "#64748b"
      : "#64748b"
    : selectedModalityId
      ? STARTUP_MODALITY_PIE_COLOR[selectedModalityId] || "#64748b"
      : "#64748b";
  const areaGroups = [
    { label: "Top 5 + Alzheimer", ids: STARTUP_AREA_VIVID as readonly StartupAreaPieId[] },
    {
      label: it ? "Altre aree terapeutiche" : "Other therapeutic areas",
      ids: [...STARTUP_AREA_EXTENDED] as StartupAreaPieId[],
    },
    {
      label: it ? "Trasversali" : "Across indications",
      ids: [STARTUP_PLATFORM_SLICE, STARTUP_UNCATEGORIZED] as StartupAreaPieId[],
    },
  ];
  const modalityGroups = [
    {
      label: it ? "Treatment modality" : "Treatment modality",
      ids: STARTUP_TREATMENT_MODALITY_ORDER.filter(
        (id) => id !== "digital_health",
      ) as StartupModalityPieId[],
    },
    {
      label: "Digital Health / AI",
      ids: ["digital_health"] as StartupModalityPieId[],
    },
    {
      label: it ? "Platform" : "Platform",
      ids: ["platform"] as StartupModalityPieId[],
    },
    {
      label: it ? "Senza modality" : "Unclassified",
      ids: [STARTUP_UNCATEGORIZED] as StartupModalityPieId[],
    },
  ];
  const sessionTitle = byIndication
    ? title
    : it
      ? "Modality · small mol / antibody / ADC / RNA / platform / …"
      : "Modality · small mol / antibody / ADC / RNA / platform / …";
  const sessionBlurb = byIndication
    ? blurb
    : it
      ? "Prima la modality di trattamento (small molecule, peptide, antibody, ADC, cell/gene/RNA, PROTAC, degraders, Digital Health); Platform = tech abilitante senza disease cue; poi clicca un’indicazione."
      : "Primary sort by treatment modality (small molecule, peptide, antibody, ADC, cell/gene/RNA, PROTAC, degraders, Digital Health); Platform = enabling tech with no disease cue; then click an indication.";
  const primaryLabel = byIndication
    ? selectedAreaId
      ? STARTUP_AREA_PIE_LABEL[selectedAreaId]?.[lang] || ""
      : ""
    : selectedModalityId
      ? STARTUP_MODALITY_PIE_LABEL[selectedModalityId]?.[lang] || ""
      : "";

  return (
    <section id="indication-area-session" className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
      <div className="mb-2 flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">{sessionTitle}</p>
          <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">{sessionBlurb}</p>
        </div>
        <div
          className="inline-flex shrink-0 rounded-md border border-slate-300/80 bg-slate-50 p-0.5"
          role="group"
          aria-label={it ? "Ordinamento primario" : "Primary sort"}
        >
          {(
            [
              { id: "indication" as const, en: "By indication", it: "Per indicazione" },
              { id: "modality" as const, en: "By modality", it: "Per modality" },
            ] as const
          ).map((opt) => {
            const on = primaryAxis === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                  on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-white"
                }`}
                aria-pressed={on}
                onClick={() => choosePrimary(opt.id)}
              >
                {it ? opt.it : opt.en}
              </button>
            );
          })}
        </div>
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
                    if (!row) return;
                    if (byIndication) chooseAreaSlice(row.id as StartupAreaPieId);
                    else chooseModalitySlice(row.id as StartupModalityPieId);
                  }}
                >
                  {chartData.map((row) => (
                    <Cell
                      key={String(row.id)}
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
                    return [`${value} (${pct ?? 0}%)`, value === 1 ? noun.singular[lang] : noun.plural[lang]];
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="m-0 flex h-full items-center justify-center px-2 text-center text-[12px] text-ink-muted">
              {it ? "Nessun elemento per questa attività." : "Nothing in this activity."}
            </p>
          )}
        </div>
        <ul className="m-0 grid list-none grid-cols-1 gap-1 p-0 content-start">
          {byIndication
            ? areaGroups.map((group) => {
                const groupSlices = group.ids
                  .map((id) => areaSlices.find((slice) => slice.id === id))
                  .filter((slice): slice is (typeof areaSlices)[number] => Boolean(slice))
                  .filter(
                    (slice) =>
                      slice.value > 0 || STARTUP_AREA_VIVID.includes(slice.id as StartupAreaId),
                  );
                if (!groupSlices.length) return null;
                return (
                  <li key={group.label} className="contents">
                    <p className="mb-0 mt-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-black/45">
                      {group.label}
                    </p>
                    {groupSlices.map((slice) => {
                      const on = selectedAreaId === slice.id;
                      const shown = shownValue(slice);
                      const pct = Math.round((shown / visibleTotal) * 1000) / 10;
                      return (
                        <button
                          key={slice.id}
                          type="button"
                          className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left ${
                            on ? "border-slate-800/40 bg-slate-900/5" : "border-transparent hover:bg-black/5"
                          }`}
                          onClick={() => chooseAreaSlice(slice.id)}
                        >
                          <span
                            className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ background: STARTUP_AREA_PIE_COLOR[slice.id] }}
                          />
                          <span className="min-w-0 flex-1 text-[12px] font-medium text-ink">
                            {STARTUP_AREA_PIE_LABEL[slice.id]?.[lang] || slice.id}
                          </span>
                          <span className="font-mono text-[11.5px] tabular-nums text-ink-muted">
                            {shown}
                            <span className="ml-1 text-ink-muted/70">{pct}%</span>
                          </span>
                        </button>
                      );
                    })}
                  </li>
                );
              })
            : modalityGroups.map((group) => {
                const groupSlices = group.ids
                  .map((id) => modalitySlices.find((slice) => slice.id === id))
                  .filter((slice): slice is (typeof modalitySlices)[number] => Boolean(slice))
                  // Always list Digital Health / AI (even at 0) so the slice is findable
                  // while screening No modality; hide other empty treatment rows? No —
                  // keep zeros for treatment modalities, only drop empty unclassified.
                  .filter(
                    (slice) =>
                      slice.value > 0 ||
                      slice.id === "digital_health" ||
                      slice.id !== STARTUP_UNCATEGORIZED,
                  );
                if (!groupSlices.length) return null;
                return (
                  <li key={group.label} className="contents">
                    <p className="mb-0 mt-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-black/45">
                      {group.label}
                    </p>
                    {groupSlices.map((slice) => {
                      const on = selectedModalityId === slice.id;
                      const shown = shownValue(slice);
                      const pct = Math.round((shown / visibleTotal) * 1000) / 10;
                      return (
                        <button
                          key={slice.id}
                          type="button"
                          className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left ${
                            on ? "border-slate-800/40 bg-slate-900/5" : "border-transparent hover:bg-black/5"
                          }`}
                          onClick={() => chooseModalitySlice(slice.id)}
                        >
                          <span
                            className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ background: STARTUP_MODALITY_PIE_COLOR[slice.id] }}
                          />
                          <span className="min-w-0 flex-1 text-[12px] font-medium text-ink">
                            {STARTUP_MODALITY_PIE_LABEL[slice.id]?.[lang] || slice.id}
                          </span>
                          <span className="font-mono text-[11.5px] tabular-nums text-ink-muted">
                            {shown}
                            <span className="ml-1 text-ink-muted/70">{pct}%</span>
                          </span>
                        </button>
                      );
                    })}
                  </li>
                );
              })}
        </ul>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TargetCoverageCountryMap
              country="uk"
              it={it}
              activeCities={citiesFor("uk")}
              instituteCount={inSlice.filter((row) => row.country === "uk").length}
              selectedCity={selectedCity}
              onSelectCity={(city) => {
                const next = selectedCity === city ? null : city;
                setSelectedCity(next);
                if (next) setSelectedCountry("uk");
                setBarPick(null);
                setOpenId(null);
              }}
              countrySelected={selectedCountry === "uk"}
              countryMuted={selectedCountry !== null && selectedCountry !== "uk"}
              onSelectCountry={() => chooseCountry("uk")}
              pinColor={pinColor}
              entityNoun={noun}
            />
            <TargetCoverageCountryMap
              country="it"
              it={it}
              activeCities={citiesFor("it")}
              instituteCount={inSlice.filter((row) => row.country === "it").length}
              selectedCity={selectedCity}
              onSelectCity={(city) => {
                const next = selectedCity === city ? null : city;
                setSelectedCity(next);
                if (next) setSelectedCountry("it");
                setBarPick(null);
                setOpenId(null);
              }}
              countrySelected={selectedCountry === "it"}
              countryMuted={selectedCountry !== null && selectedCountry !== "it"}
              onSelectCountry={() => chooseCountry("it")}
              pinColor={pinColor}
              entityNoun={noun}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {listFilterCountries.map((id) => {
              const n = inSlice.filter((row) => row.country === id).length;
              const on = selectedCountry === id;
              const label =
                id === "us"
                  ? `US Form D (${n || usInSlice})`
                  : `${STARTUP_DESK_COUNTRY_LABEL[id][lang]} (${n})`;
              return (
                <button
                  key={id}
                  type="button"
                  className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
                    on
                      ? "border-indigo-300 bg-indigo-50 font-semibold text-indigo-900"
                      : "border-black/10 text-black/70 hover:bg-black/[0.03]"
                  }`}
                  onClick={() => chooseCountry(id)}
                >
                  {label}
                </button>
              );
            })}
            <span className="text-[11px] text-ink-muted">
              {it
                ? "Filtri lista (senza mappa città) per US Form D e hub EU/globali."
                : "List filters (no city map) for US Form D and EU/global hubs."}
            </span>
          </div>
          {selectedId && byIndication ? (
            <IndicationBars
              it={it}
              lang={lang}
              areaLabel={
                primaryLabel +
                (countryTag ? ` · ${countryTag}` : "") +
                (selectedCity ? ` · ${selectedCity}` : "")
              }
              rows={filtered}
              baselineRows={inSlice}
              fraction={false}
              barPick={barPick}
              onPickBar={(pick) => {
                setBarPick(pick);
                setOpenId(null);
              }}
              noun={noun}
            />
          ) : null}
          {selectedId && !byIndication ? (
            <AreaBars
              it={it}
              lang={lang}
              modalityLabel={
                primaryLabel +
                (countryTag ? ` · ${countryTag}` : "") +
                (selectedCity ? ` · ${selectedCity}` : "")
              }
              rows={filtered}
              barPick={barPick}
              onPickBar={(pick) => {
                setBarPick(pick);
                setOpenId(null);
              }}
              noun={noun}
            />
          ) : null}
        </div>
      </div>
      {selectedId && barPick ? (
        <IndicationTable
          it={it}
          lang={lang}
          rows={filtered.filter((row) => barMatches(row, barPick))}
          pickedName={
            byIndication
              ? drillBarLabel(filtered, barPick, lang, it)
              : drillAreaLabel(barPick, lang)
          }
          noun={noun}
          openId={openId}
          onOpen={(id) => setOpenId(openId === id ? null : id)}
          renderDive={renderDive}
          onAuthorOpen={onAuthorOpen}
          onDiveOpen={onDiveOpen}
          peopleColumn={
            peopleColumn ||
            (items.length > 0 && items.every((row) => row.source === "company") ? "team" : "authors")
          }
        />
      ) : null}
    </section>
  );
}

function barMatches(row: IndicationDeskItem, pick: BarPick): boolean {
  if (pick.axis === "none") return row.modalities.length === 0 && row.technologies.length === 0;
  if (pick.axis === "modality") return row.modalities.includes(pick.id);
  if (pick.axis === "area") return (row.area ?? STARTUP_UNCATEGORIZED) === pick.id;
  return row.technologies.includes(pick.id);
}

function drillAreaLabel(pick: BarPick, lang: "en" | "it"): string {
  if (pick.axis !== "area") return "—";
  return STARTUP_AREA_PIE_LABEL[pick.id]?.[lang] || pick.id;
}

function sourceLabel(source: IndicationDeskItem["source"], it: boolean): string {
  if (source === "review") return it ? "Review" : "Review";
  if (source === "paper") return it ? "Paper" : "Paper";
  if (source === "patent") return it ? "Brevetto" : "Patent";
  if (source === "company") return it ? "Società" : "Company";
  return "—";
}

function modalityNames(ids: string[], lang: "en" | "it"): string {
  const labels = ids
    .filter((id): id is StartupModalityId => (STARTUP_MODALITY_ORDER as readonly string[]).includes(id))
    .map((id) => STARTUP_MODALITY_LABEL[id]?.[lang] || id);
  return labels.join(" · ") || "—";
}

function technologyNames(ids: string[], lang: "en" | "it"): string {
  const labels = ids
    .filter((id): id is PlatformFamilyId => (PLATFORM_FAMILY_ORDER as readonly string[]).includes(id))
    .map((id) => PLATFORM_FAMILY_SHORT[id][lang]);
  return labels.join(" · ") || "—";
}

function buildBars(rows: IndicationDeskItem[], lang: "en" | "it", it: boolean) {
  const modalityBars = STARTUP_MODALITY_ORDER.map((id) => ({
    pick: { axis: "modality", id } as BarPick,
    name: STARTUP_MODALITY_LABEL[id]?.[lang] || id,
    value: rows.filter((row) => row.modalities.includes(id)).length,
    fill: STARTUP_MODALITY_COLOR[id] || "#94a3b8",
  })).filter((bar) => bar.value > 0);
  const technologyBars = PLATFORM_FAMILY_ORDER.map((id) => ({
    pick: { axis: "technology", id } as BarPick,
    name: PLATFORM_FAMILY_SHORT[id][lang],
    fullName: PLATFORM_FAMILY_LABEL[id][lang],
    value: rows.filter((row) => row.technologies.includes(id)).length,
    fill: PLATFORM_FAMILY_COLOR[id],
  })).filter((bar) => bar.value > 0);
  const unclassified = rows.filter(
    (row) => row.modalities.length === 0 && row.technologies.length === 0,
  ).length;
  return {
    modalityBars,
    technologyBars,
    bars: [
      ...modalityBars,
      ...technologyBars,
      ...(unclassified
        ? [
            {
              pick: { axis: "none", id: "none" } as BarPick,
              name: it ? "Senza modality" : "No modality",
              value: unclassified,
              fill: "#94a3b8",
            },
          ]
        : []),
    ],
  };
}

function drillBarLabel(
  rows: IndicationDeskItem[],
  pick: BarPick,
  lang: "en" | "it",
  it: boolean,
): string {
  const { bars } = buildBars(rows, lang, it);
  return bars.find((bar) => bar.pick.axis === pick.axis && bar.pick.id === pick.id)?.name || "—";
}

function AreaBars({
  it,
  lang,
  modalityLabel,
  rows,
  barPick,
  onPickBar,
  noun,
}: {
  it: boolean;
  lang: "en" | "it";
  modalityLabel: string;
  rows: IndicationDeskItem[];
  barPick: BarPick | null;
  onPickBar: (pick: BarPick) => void;
  noun: { singular: { en: string; it: string }; plural: { en: string; it: string } };
}) {
  const groups = [
    { label: "Top 5 + Alzheimer", ids: STARTUP_AREA_VIVID as readonly StartupAreaPieId[] },
    {
      label: it ? "Altre aree terapeutiche" : "Other therapeutic areas",
      ids: [...STARTUP_AREA_EXTENDED] as StartupAreaPieId[],
    },
    {
      label: it ? "Trasversali" : "Across indications",
      ids: [STARTUP_PLATFORM_SLICE, STARTUP_UNCATEGORIZED] as StartupAreaPieId[],
    },
  ];
  const counts = STARTUP_AREA_PIE_ORDER.map((id) => ({
    id,
    value: rows.filter((row) => (row.area ?? STARTUP_UNCATEGORIZED) === id).length,
  }));
  const maxBar = Math.max(1, ...counts.map((bar) => bar.value));
  const any = counts.some((bar) => bar.value > 0);

  return (
    <div className="border-t border-black/10 pt-3">
      <p className="m-0 text-[12px] font-semibold text-ink">{modalityLabel}</p>
      <p className="mb-2 mt-0.5 text-[11.5px] text-ink-muted">
        {it
          ? `${rows.length} in questa modality. Clicca un’indicazione per la lista.`
          : `${rows.length} in this modality. Click an indication for the list.`}
      </p>
      {any ? (
        <div className="flex flex-col gap-1">
          {groups.map((group) => {
            const bars = group.ids
              .map((id) => counts.find((row) => row.id === id))
              .filter((bar): bar is (typeof counts)[number] => Boolean(bar && bar.value > 0));
            if (!bars.length) return null;
            return (
              <Fragment key={group.label}>
                <p className="m-0 mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                  {group.label}
                </p>
                {bars.map((bar) => {
                  const on = Boolean(barPick && barPick.axis === "area" && barPick.id === bar.id);
                  const width = Math.max(8, Math.round((bar.value / maxBar) * 100));
                  return (
                    <button
                      key={bar.id}
                      type="button"
                      className={`flex items-center gap-2 rounded-md px-1 py-0.5 text-left ${
                        on ? "bg-black/[0.05]" : "hover:bg-black/[0.03]"
                      }`}
                      onClick={() => onPickBar({ axis: "area", id: bar.id })}
                      aria-pressed={on}
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ background: STARTUP_AREA_PIE_COLOR[bar.id] }}
                      />
                      <span className="w-[148px] shrink-0 truncate text-[11.5px] text-ink">
                        {STARTUP_AREA_PIE_LABEL[bar.id][lang]}
                      </span>
                      <span
                        className="h-3.5 min-w-[8px] rounded-sm"
                        style={{
                          width: `${width}%`,
                          background: STARTUP_AREA_PIE_COLOR[bar.id],
                          opacity: barPick && !on ? 0.4 : 1,
                        }}
                      />
                      <span className="font-mono text-[11px] tabular-nums text-ink-muted">{bar.value}</span>
                    </button>
                  );
                })}
              </Fragment>
            );
          })}
        </div>
      ) : (
        <p className="m-0 text-[12px] text-ink-muted">
          {it
            ? `Nessun ${noun.singular.it} in questa modality.`
            : `No ${noun.plural.en} in this modality.`}
        </p>
      )}
    </div>
  );
}

function IndicationBars({
  it,
  lang,
  areaLabel,
  rows,
  baselineRows,
  fraction,
  barPick,
  onPickBar,
  noun,
}: {
  it: boolean;
  lang: "en" | "it";
  areaLabel: string;
  rows: IndicationDeskItem[];
  /** UK+IT rows for this indication. The bar scale stays on this set. */
  baselineRows: IndicationDeskItem[];
  /** Map selected: each bar is the country share of the UK+IT count. */
  fraction: boolean;
  barPick: BarPick | null;
  onPickBar: (pick: BarPick) => void;
  noun: { singular: { en: string; it: string }; plural: { en: string; it: string } };
}) {
  const { modalityBars, technologyBars, bars } = buildBars(fraction ? baselineRows : rows, lang, it);
  const part = fraction ? buildBars(rows, lang, it) : null;
  const partValue = (pick: BarPick) =>
    part?.bars.find((bar) => bar.pick.axis === pick.axis && bar.pick.id === pick.id)?.value ?? 0;
  const maxBar = Math.max(1, ...bars.map((bar) => bar.value));

  return (
    <div className="border-t border-black/10 pt-3">
      <p className="m-0 text-[12px] font-semibold text-ink">{areaLabel}</p>
      <p className="mb-2 mt-0.5 text-[11.5px] text-ink-muted">
        {it
          ? `${fraction ? `${rows.length}/${baselineRows.length}` : rows.length} in questa fetta. Modality = composizione / trattamento (o Platform se tech abilitante); Technology = famiglie di delivery.`
          : `${fraction ? `${rows.length}/${baselineRows.length}` : rows.length} in this slice. Modality = composition / treatment (or Platform for enabling tech); Technology = delivery families.`}
      </p>
      {bars.length ? (
        <div className="flex flex-col gap-1">
          {modalityBars.length ? (
            <p className="m-0 mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              Modality
            </p>
          ) : null}
          {bars
            .filter((bar) => bar.pick.axis !== "technology")
            .map((bar) => {
              const on = Boolean(barPick && barPick.axis === bar.pick.axis && barPick.id === bar.pick.id);
              const shown = fraction ? partValue(bar.pick) : bar.value;
              const width = Math.max(shown > 0 ? 8 : 0, Math.round((shown / maxBar) * 100));
              const track = Math.max(8, Math.round((bar.value / maxBar) * 100));
              return (
                <button
                  key={`${bar.pick.axis}-${bar.pick.id}`}
                  type="button"
                  className={`flex items-center gap-2 rounded-md px-1 py-0.5 text-left ${
                    on ? "bg-black/[0.05]" : "hover:bg-black/[0.03]"
                  }`}
                  onClick={() => onPickBar(bar.pick)}
                  aria-pressed={on}
                >
                  <span className="w-[132px] shrink-0 truncate text-[11.5px] text-ink" title={bar.name}>
                    {bar.name}
                  </span>
                  {fraction ? (
                    <span className="relative h-3.5 min-w-0 flex-1">
                      <span
                        className="absolute left-0 top-0 h-full rounded-sm bg-black/10"
                        style={{ width: `${track}%` }}
                      />
                      <span
                        className="absolute left-0 top-0 h-full rounded-sm"
                        style={{
                          width: `${width}%`,
                          background: bar.fill,
                          opacity: barPick && !on ? 0.4 : 1,
                        }}
                      />
                    </span>
                  ) : (
                    <span
                      className="h-3.5 min-w-[8px] rounded-sm"
                      style={{
                        width: `${width}%`,
                        background: bar.fill,
                        opacity: barPick && !on ? 0.4 : 1,
                      }}
                    />
                  )}
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {fraction ? `${shown}/${bar.value}` : bar.value}
                  </span>
                </button>
              );
            })}
          {technologyBars.length ? (
            <p className="m-0 mt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              {it ? "Tecnologie · famiglie di delivery" : "Technologies · delivery families"}
            </p>
          ) : null}
          {technologyBars.map((bar) => {
            const on = Boolean(barPick && barPick.axis === bar.pick.axis && barPick.id === bar.pick.id);
            const shown = fraction ? partValue(bar.pick) : bar.value;
            const width = Math.max(shown > 0 ? 8 : 0, Math.round((shown / maxBar) * 100));
            const track = Math.max(8, Math.round((bar.value / maxBar) * 100));
            return (
              <button
                key={`${bar.pick.axis}-${bar.pick.id}`}
                type="button"
                className={`flex items-center gap-2 rounded-md px-1 py-0.5 text-left ${
                  on ? "bg-black/[0.05]" : "hover:bg-black/[0.03]"
                }`}
                onClick={() => onPickBar(bar.pick)}
                aria-pressed={on}
                title={bar.fullName}
              >
                <span className="w-[148px] shrink-0 truncate text-[11.5px] text-ink" title={bar.fullName}>
                  {bar.name}
                </span>
                {fraction ? (
                  <span className="relative h-3.5 min-w-0 flex-1">
                    <span
                      className="absolute left-0 top-0 h-full rounded-sm bg-black/10"
                      style={{ width: `${track}%` }}
                    />
                    <span
                      className="absolute left-0 top-0 h-full rounded-sm"
                      style={{
                        width: `${width}%`,
                        background: bar.fill,
                        opacity: barPick && !on ? 0.4 : 1,
                      }}
                    />
                  </span>
                ) : (
                  <span
                    className="h-3.5 min-w-[8px] rounded-sm"
                    style={{
                      width: `${width}%`,
                      background: bar.fill,
                      opacity: barPick && !on ? 0.4 : 1,
                    }}
                  />
                )}
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {fraction ? `${shown}/${bar.value}` : bar.value}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="m-0 text-[12px] text-ink-muted">
          {it
            ? `Nessun ${noun.singular.it} in questa indicazione.`
            : `No ${noun.plural.en} in this indication.`}
        </p>
      )}
    </div>
  );
}

function NasdaqIpoBadge({ ticker, it }: { ticker: string; it: boolean }) {
  const sym = ticker.trim().toUpperCase();
  if (!sym) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full border border-indigo-300/80 bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-indigo-800"
      title={it ? `Quotata Nasdaq · ${sym}` : `Nasdaq-listed · ${sym}`}
    >
      IPO
      <span className="font-mono font-semibold normal-case tracking-normal text-indigo-700">{sym}</span>
    </span>
  );
}

function TeamCell({
  team,
  it,
}: {
  team: IndicationDeskItem["team"];
  it: boolean;
}) {
  if (!team) return <>—</>;
  const investors = (team.investors || []).filter(Boolean).slice(0, 4);
  const hasAny =
    Boolean(team.ceoName) ||
    Boolean(team.csoName) ||
    investors.length > 0 ||
    Boolean(team.teamPageUrl);
  if (!hasAny) return <>—</>;
  return (
    <div className="flex max-w-[16rem] flex-col gap-0.5" onClick={(e) => e.stopPropagation()}>
      {team.ceoName ? (
        <p className="m-0 leading-snug">
          <span className="font-semibold text-slate-500">CEO</span> {team.ceoName}
        </p>
      ) : null}
      {team.csoName ? (
        <p className="m-0 leading-snug">
          <span className="font-semibold text-slate-500">CSO</span> {team.csoName}
          <span className="ml-1 whitespace-nowrap font-mono text-[10px] text-slate-500">
            H {team.csoHIndex == null ? "–" : team.csoHIndex}
          </span>
        </p>
      ) : null}
      {investors.length ? (
        <p className="m-0 text-[10.5px] leading-snug text-slate-600">
          <span className="font-semibold text-slate-500">{it ? "Inv." : "Inv."}</span>{" "}
          {investors.join(" · ")}
        </p>
      ) : null}
      {team.teamPageUrl ? (
        <a
          href={team.teamPageUrl}
          target="_blank"
          rel="noreferrer"
          className="w-fit text-[11px] font-medium text-[rgb(var(--accent))] hover:underline"
          title={it ? "Pagina team sul sito" : "Team page on company site"}
        >
          {it ? "Team ↗" : "Team ↗"}
        </a>
      ) : null}
    </div>
  );
}

function IndicationTable({
  it,
  lang,
  rows,
  pickedName,
  noun,
  openId,
  onOpen,
  renderDive,
  onAuthorOpen,
  onDiveOpen,
  peopleColumn = "authors",
}: {
  it: boolean;
  lang: "en" | "it";
  rows: IndicationDeskItem[];
  pickedName: string;
  noun: { singular: { en: string; it: string }; plural: { en: string; it: string } };
  openId: string | null;
  onOpen: (id: string) => void;
  renderDive?: (item: IndicationDeskItem) => ReactNode;
  onAuthorOpen?: (authorId: string, item: IndicationDeskItem) => void;
  onDiveOpen?: (item: IndicationDeskItem) => void;
  peopleColumn?: "authors" | "team";
}) {
  const peopleHeader =
    peopleColumn === "team"
      ? it
        ? "Team (CEO · CSO · Inv.)"
        : "Team (CEO · CSO · Inv.)"
      : null;
  const clinicalCols = peopleColumn === "team";
  /** Patents/papers: authors live in the double-click dive, not as a table column. */
  const showPeopleCol = peopleColumn === "team";
  const headers = clinicalCols
    ? it
      ? [
          "Source",
          "Anno",
          peopleHeader!,
          "Progetto / società",
          "Indicazione",
          "Tecnologia",
          "Phase",
          "Series",
          "Raised",
          "Paese",
          "Città / istituto",
        ]
      : [
          "Source",
          "Year",
          peopleHeader!,
          "Project / company",
          "Indication",
          "Technology",
          "Phase",
          "Series",
          "Raised",
          "Country",
          "City / institute",
        ]
    : it
      ? [
          "Source",
          "Anno",
          "Progetto / società",
          "Indicazione",
          "Target",
          "Modality",
          "Tecnologia",
          "Paese",
          "Città / istituto",
        ]
      : [
          "Source",
          "Year",
          "Project / company",
          "Indication",
          "Target",
          "Modality",
          "Technology",
          "Country",
          "City / institute",
        ];
  const colCount = headers.length;
  return (
    <div className="mt-4 w-full border-t border-black/10 pt-3">
      <p className="m-0 text-[13px] font-semibold text-ink">
        {pickedName} · {rows.length} {rows.length === 1 ? noun.singular[lang] : noun.plural[lang]}
      </p>
      <p className="mb-2 mt-0.5 text-[11.5px] text-ink-muted">
        {peopleColumn === "team"
          ? it
            ? "Click su una riga → scheda società. Phase = preclinical / clinical / mkt. Series e Raised = ultimo round e capitale totale (na se assenti). Completion e readout CT.gov nella scheda."
            : "Click a row → company sheet. Phase = preclinical / clinical / mkt. Series and Raised = last round and total capital (na if missing). CT.gov completion and readout live in the sheet."
          : it
            ? "Doppio click → scheda prodotto (inventori/autori, H-index). Modality = composizione (protein / oligo / small mol; PROTAC incluso). Tecnologia = delivery (coniugazione, linker, payload, carrier, barriera, half-life) — non è la modality."
            : "Double-click → product sheet (inventors/authors, H-index). Modality = composition (protein / oligo / small mol; PROTAC included). Technology = delivery (conjugation, linker, payload, carrier, barrier, half-life) — not the modality."}
      </p>
      <div className="max-h-[min(55vh,520px)] w-full overflow-auto rounded-md border border-black/10 bg-white">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            {showPeopleCol ? (
              <>
                <col className="w-[5%]" />
                <col className="w-[4%]" />
                <col className="w-[11%]" />
                <col className="w-[15%]" />
                <col className="w-[12%]" />
                <col className="w-[14%]" />
                <col className="w-[7%]" />
                <col className="w-[6%]" />
                <col className="w-[8%]" />
                <col className="w-[5%]" />
                <col className="w-[13%]" />
              </>
            ) : (
              <>
                <col className="w-[7%]" />
                <col className="w-[5%]" />
                <col className="w-[26%]" />
                <col className="w-[12%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
                <col className="w-[5%]" />
                <col className="w-[15%]" />
              </>
            )}
          </colgroup>
          <thead className="sticky top-0 z-[1] bg-white">
            <tr className="border-b border-black/10 text-[10px] font-semibold uppercase tracking-wide text-black/50">
              {headers.map((label) => (
                <th key={label} className="px-3 py-2 font-semibold">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = openId === row.id;
              const chrome = ukItCountryChrome(row.country);
              const year =
                row.year && Number.isFinite(row.year) && row.year >= 1980 ? String(row.year) : "—";
              const team = row.team;
              const rowTone = row.clinicalStage
                ? open
                  ? "bg-rose-200/95 hover:bg-rose-200"
                  : "bg-rose-100/95 hover:bg-rose-200/80"
                : open
                  ? chrome.headerOpen
                  : chrome.header;
              return (
                <Fragment key={row.id}>
                  <tr
                    className={`cursor-pointer border-b border-black/5 ${rowTone}`}
                    title={
                      row.source === "company"
                        ? it
                          ? "Click per aprire la scheda società"
                          : "Click to open the company sheet"
                        : row.clinicalStage
                          ? it
                            ? "Start-up in clinica — doppio click per approfondire"
                            : "Clinical-stage start-up — double-click to open"
                          : it
                            ? "Doppio click per la scheda di approfondimento"
                            : "Double-click for the detail sheet"
                    }
                    onClick={() => {
                      if (row.source !== "company") return;
                      const opening = openId !== row.id;
                      onOpen(row.id);
                      if (opening) onDiveOpen?.(row);
                    }}
                    onDoubleClick={() => {
                      if (row.source === "company") return;
                      const opening = openId !== row.id;
                      onOpen(row.id);
                      if (opening) onDiveOpen?.(row);
                    }}
                  >
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                          row.source === "review"
                            ? "bg-fuchsia-100 text-fuchsia-900"
                            : row.source === "paper"
                              ? "bg-violet-100 text-violet-900"
                              : row.source === "patent"
                                ? "bg-sky-100 text-sky-900"
                                : row.source === "company"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {sourceLabel(row.source, it)}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] tabular-nums text-slate-800">{year}</td>
                    {showPeopleCol ? (
                      <td className="px-2 py-2 text-[11.5px] leading-snug text-slate-800">
                        <TeamCell team={team} it={it} />
                      </td>
                    ) : null}
                    <td className="px-3 py-2 text-[13px] font-semibold leading-snug text-slate-900">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {row.source === "paper" && paperIsHighlyCited(row.citations) ? (
                          <span
                            className="text-[15px] leading-none text-amber-500"
                            title={
                              it
                                ? `${row.citations} citazioni`
                                : `${row.citations} citations`
                            }
                            aria-label={
                              it
                                ? `${row.citations} citazioni`
                                : `${row.citations} citations`
                            }
                          >
                            ★
                          </span>
                        ) : null}
                        <ClampHoverText text={row.title} lines={2} className="min-w-0 flex-1" />
                        {row.nasdaqTicker ? <NasdaqIpoBadge ticker={row.nasdaqTicker} it={it} /> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[12px] leading-snug text-slate-800">
                      <HoverFullText label={row.indication?.trim() || ""} full={row.indicationFull} />
                    </td>
                    {clinicalCols ? (
                      <>
                        <td className="px-3 py-2 text-[12px] leading-snug text-slate-800">
                          <HoverFullText
                            label={
                              row.technologyLabel?.trim() ||
                              technologyNames(row.technologies, lang).replace(/^—$/, "")
                            }
                            full={row.technologyLabel?.trim() || undefined}
                          />
                        </td>
                        <td className="px-3 py-2 text-[12px] font-medium leading-snug text-slate-900">
                          {row.companyStage?.trim() || "na"}
                        </td>
                        <td className="px-3 py-2 text-[12px] font-medium leading-snug text-slate-900">
                          {row.lastFundingSeries?.trim() || "na"}
                        </td>
                        <td className="px-3 py-2 text-[11.5px] leading-snug text-slate-800">
                          {row.totalRaised?.trim() || "na"}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2 text-[12px] font-medium leading-snug text-slate-900">
                          {row.molecularTarget?.trim() || "—"}
                        </td>
                        <td className="px-3 py-2 text-[12.5px] text-slate-800">
                          {modalityNames(row.modalities, lang)}
                        </td>
                        <td className="px-3 py-2 text-[12.5px] text-slate-800">
                          {technologyNames(row.technologies, lang)}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${chrome.badge}`}
                      >
                        {row.country.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[12.5px] text-slate-800">
                      {[row.city, row.meta].filter(Boolean).join(" · ") || "—"}
                    </td>
                  </tr>
                  {open && renderDive ? (
                    <tr className={chrome.card}>
                      <td colSpan={colCount} className="session-opening-sheet px-3 py-3">
                        {renderDive(row)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!rows.length ? (
          <p className="m-0 px-3 py-3 text-[12.5px] text-slate-600">
            {it ? "Nessun progetto in questa modality." : "No projects in this modality."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
