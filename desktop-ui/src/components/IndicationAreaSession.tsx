/**
 * Indication pie shared by Start-ups and Patents.
 * Vivid slices: Top 5 LOE + Alzheimer. Then the other identified therapeutic areas.
 * Callers pass only the rows of the activity selected at the top of the page.
 */
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { TargetCoverageCountryMap } from "./IndicationLoeDesk";
import {
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_LABEL,
  PLATFORM_FAMILY_ORDER,
  PLATFORM_FAMILY_SHORT,
  type PlatformFamilyId,
} from "../sheet/modalityPlatformPatentScreen";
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
  STARTUP_PLATFORM_SLICE,
  STARTUP_UNCATEGORIZED,
  type StartupAreaId,
  type StartupAreaPieId,
  type StartupModalityId,
} from "../sheet/platformStartupVerticals";

export type IndicationDeskItem = {
  id: string;
  title: string;
  /** Disease area, `platform` when the technology is not pinned to one indication, or null when not yet enriched. */
  area: StartupAreaId | typeof STARTUP_PLATFORM_SLICE | null;
  country: "it" | "uk";
  city: string;
  meta: string;
  /** Composition-of-matter modality, plus `platform` for a delivery technology on a company. */
  modalities: string[];
  /** Delivery-family technologies (conjugate, linker, payload, carrier, barrier, half_life). */
  technologies: string[];
  /** Initial evidence that put the row on the desk. */
  source?: "patent" | "paper" | "company";
  /** Publication / filing year of the source patent or paper. */
  year?: number | null;
  /** Authors/inventors shown in the table (click → researcher deep dive). */
  authors?: Array<{
    id: string;
    name: string;
    hIndex?: number | null;
    role?: "corresponding" | "inventor" | "first";
  }>;
};

type BarPick =
  | { axis: "modality"; id: StartupModalityId }
  | { axis: "technology"; id: PlatformFamilyId }
  | { axis: "none"; id: "none" };

export function IndicationAreaSession({
  it,
  lang,
  title,
  blurb,
  items,
  noun,
  renderDive,
  onAuthorOpen,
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
  /** Author/inventor name clicked in the table (open researcher deep dive). */
  onAuthorOpen?: (authorId: string, item: IndicationDeskItem) => void;
}) {
  const [selectedId, setSelectedId] = useState<StartupAreaPieId | null>("oncology");
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [barPick, setBarPick] = useState<BarPick | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const chooseSlice = (id: StartupAreaPieId) => {
    setSelectedId(id);
    setSelectedCity(null);
    setBarPick(null);
    setOpenId(null);
  };

  const slices = useMemo(
    () =>
      STARTUP_AREA_PIE_ORDER.map((id) => {
        const rows = items.filter((item) => (item.area ?? STARTUP_UNCATEGORIZED) === id);
        return { id, rows, value: rows.length };
      }),
    [items],
  );
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const chartData = slices
    .filter((slice) => slice.value > 0)
    .map((slice) => ({
      id: slice.id,
      name: STARTUP_AREA_PIE_LABEL[slice.id][lang],
      value: slice.value,
      pct: Math.round((slice.value / total) * 1000) / 10,
      fill: STARTUP_AREA_PIE_COLOR[slice.id],
    }));
  const selected = slices.find((slice) => slice.id === selectedId) ?? null;
  const inSlice = selected?.rows ?? [];
  const filtered = inSlice.filter((item) => !selectedCity || item.city === selectedCity);
  const citiesFor = (country: "it" | "uk") => {
    const cities = new Set<string>();
    for (const item of inSlice) {
      if (item.country === country && item.city) cities.add(item.city);
    }
    return cities;
  };
  const groups = [
    { label: "Top 5 + Alzheimer", ids: STARTUP_AREA_VIVID },
    {
      label: it ? "Altre aree terapeutiche" : "Other therapeutic areas",
      ids: [...STARTUP_AREA_EXTENDED],
    },
    {
      label: it ? "Trasversali" : "Across indications",
      ids: [STARTUP_PLATFORM_SLICE, STARTUP_UNCATEGORIZED],
    },
  ];

  return (
    <section id="indication-area-session" className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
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
                    if (!row) return;
                    chooseSlice(row.id);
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
          {groups.map((group) => {
            const groupSlices = group.ids
              .map((id) => slices.find((slice) => slice.id === id))
              .filter((slice): slice is (typeof slices)[number] => Boolean(slice))
              .filter((slice) => slice.value > 0 || STARTUP_AREA_VIVID.includes(slice.id as StartupAreaId));
            if (!groupSlices.length) return null;
            return (
              <li key={group.label} className="contents">
                <p className="mb-0 mt-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-black/45">
                  {group.label}
                </p>
                {groupSlices.map((slice) => {
                  const on = selectedId === slice.id;
                  const pct = Math.round((slice.value / total) * 1000) / 10;
                  return (
                    <button
                      key={slice.id}
                      type="button"
                      className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left ${
                        on ? "border-slate-800/40 bg-slate-900/5" : "border-transparent hover:bg-black/5"
                      }`}
                      onClick={() => chooseSlice(slice.id)}
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ background: STARTUP_AREA_PIE_COLOR[slice.id] }}
                      />
                      <span className="min-w-0 flex-1 text-[12px] font-medium text-ink">
                        {STARTUP_AREA_PIE_LABEL[slice.id][lang]}
                      </span>
                      <span className="font-mono text-[11.5px] tabular-nums text-ink-muted">
                        {slice.value}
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
                setSelectedCity(selectedCity === city ? null : city);
                setBarPick(null);
                setOpenId(null);
              }}
              pinColor={selectedId ? STARTUP_AREA_PIE_COLOR[selectedId] : "#64748b"}
              entityNoun={noun}
            />
            <TargetCoverageCountryMap
              country="it"
              it={it}
              activeCities={citiesFor("it")}
              instituteCount={inSlice.filter((row) => row.country === "it").length}
              selectedCity={selectedCity}
              onSelectCity={(city) => {
                setSelectedCity(selectedCity === city ? null : city);
                setBarPick(null);
                setOpenId(null);
              }}
              pinColor={selectedId ? STARTUP_AREA_PIE_COLOR[selectedId] : "#64748b"}
              entityNoun={noun}
            />
          </div>
          {selectedId ? (
            <IndicationBars
              it={it}
              lang={lang}
              areaLabel={
                STARTUP_AREA_PIE_LABEL[selectedId][lang] + (selectedCity ? ` · ${selectedCity}` : "")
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
          pickedName={drillBarLabel(filtered, barPick, lang, it)}
          noun={noun}
          openId={openId}
          onOpen={(id) => setOpenId(openId === id ? null : id)}
          renderDive={renderDive}
          onAuthorOpen={onAuthorOpen}
        />
      ) : null}
    </section>
  );
}

function barMatches(row: IndicationDeskItem, pick: BarPick): boolean {
  if (pick.axis === "none") return row.modalities.length === 0 && row.technologies.length === 0;
  if (pick.axis === "modality") return row.modalities.includes(pick.id);
  return row.technologies.includes(pick.id);
}

function sourceLabel(source: IndicationDeskItem["source"], it: boolean): string {
  if (source === "paper") return it ? "Paper" : "Paper";
  if (source === "patent") return it ? "Brevetto" : "Patent";
  if (source === "company") return it ? "Società" : "Company";
  return "—";
}

function modalityNames(ids: string[], lang: "en" | "it"): string {
  const labels = ids
    .filter((id): id is StartupModalityId => (STARTUP_MODALITY_ORDER as readonly string[]).includes(id))
    .map((id) => STARTUP_MODALITY_LABEL[id][lang]);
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
    name: STARTUP_MODALITY_LABEL[id][lang],
    value: rows.filter((row) => row.modalities.includes(id)).length,
    fill: STARTUP_MODALITY_COLOR[id],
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

function IndicationBars({
  it,
  lang,
  areaLabel,
  rows,
  barPick,
  onPickBar,
  noun,
}: {
  it: boolean;
  lang: "en" | "it";
  areaLabel: string;
  rows: IndicationDeskItem[];
  barPick: BarPick | null;
  onPickBar: (pick: BarPick) => void;
  noun: { singular: { en: string; it: string }; plural: { en: string; it: string } };
}) {
  const { modalityBars, technologyBars, bars } = buildBars(rows, lang, it);
  const maxBar = Math.max(1, ...bars.map((bar) => bar.value));

  return (
    <div className="border-t border-black/10 pt-3">
      <p className="m-0 text-[12px] font-semibold text-ink">{areaLabel}</p>
      <p className="mb-2 mt-0.5 text-[11.5px] text-ink-muted">
        {it
          ? `${rows.length} in questa fetta. Modality = composizione (oligo / protein / small mol); Technology = famiglie di delivery. La platform non è una modality.`
          : `${rows.length} in this slice. Modality = composition of matter (oligo / protein / small mol); Technology = delivery families. Platform is not a modality.`}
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
              const width = Math.max(8, Math.round((bar.value / maxBar) * 100));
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
                  <span
                    className="h-3.5 min-w-[8px] rounded-sm"
                    style={{
                      width: `${width}%`,
                      background: bar.fill,
                      opacity: barPick && !on ? 0.4 : 1,
                    }}
                  />
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">{bar.value}</span>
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
            const width = Math.max(8, Math.round((bar.value / maxBar) * 100));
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
                <span
                  className="h-3.5 min-w-[8px] rounded-sm"
                  style={{
                    width: `${width}%`,
                    background: bar.fill,
                    opacity: barPick && !on ? 0.4 : 1,
                  }}
                />
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">{bar.value}</span>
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
}) {
  return (
    <div className="mt-4 w-full border-t border-black/10 pt-3">
      <p className="m-0 text-[13px] font-semibold text-ink">
        {pickedName} · {rows.length} {rows.length === 1 ? noun.singular[lang] : noun.plural[lang]}
      </p>
      <p className="mb-2 mt-0.5 text-[11.5px] text-ink-muted">
        {it
          ? "Clicca una riga per la scheda prodotto; clicca un autore per bio + H-index + schede collegate."
          : "Click a row for the product sheet; click an author for bio + H-index + linked cards."}
      </p>
      <div className="max-h-[min(55vh,520px)] w-full overflow-auto rounded-md border border-black/10 bg-white">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[7%]" />
            <col className="w-[5%]" />
            <col className="w-[18%]" />
            <col className="w-[24%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
            <col className="w-[6%]" />
            <col className="w-[16%]" />
          </colgroup>
          <thead className="sticky top-0 z-[1] bg-white">
            <tr className="border-b border-black/10 text-[10px] font-semibold uppercase tracking-wide text-black/50">
              {(it
                ? [
                    "Source",
                    "Anno",
                    "Autore / inventori",
                    "Progetto / società",
                    "Modality",
                    "Tecnologia",
                    "Paese",
                    "Città / istituto",
                  ]
                : [
                    "Source",
                    "Year",
                    "Author / inventors",
                    "Project / company",
                    "Modality",
                    "Technology",
                    "Country",
                    "City / institute",
                  ]
              ).map((label) => (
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
              const authors = row.authors || [];
              return (
                <Fragment key={row.id}>
                  <tr
                    className={`cursor-pointer border-b border-black/5 ${open ? chrome.headerOpen : chrome.header}`}
                    onClick={() => onOpen(row.id)}
                  >
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                          row.source === "paper"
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
                    <td className="px-2 py-2 text-[11.5px] leading-snug text-slate-800">
                      {authors.length ? (
                        <div className="flex max-w-[16rem] flex-col gap-0.5">
                          {authors.map((author) => (
                            <button
                              key={`${author.id}:${author.name}`}
                              type="button"
                              className="w-fit max-w-full rounded px-1 py-0.5 text-left font-medium text-[rgb(var(--accent))] hover:bg-black/[0.04] hover:underline"
                              title={
                                author.role === "corresponding"
                                  ? it
                                    ? "Corresponding author — apri deep dive"
                                    : "Corresponding author — open deep dive"
                                  : it
                                    ? "Inventore — apri deep dive (bio, H-index, schede prodotto)"
                                    : "Inventor — open deep dive (bio, H-index, product cards)"
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                onAuthorOpen?.(author.id, row);
                                if (openId !== row.id) onOpen(row.id);
                              }}
                            >
                              <span className="break-words">{author.name}</span>
                              <span className="ml-1 whitespace-nowrap font-mono text-[10px] font-normal text-slate-500">
                                H {author.hIndex == null ? "–" : author.hIndex}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-[13px] font-semibold leading-snug text-slate-900">
                      {row.title}
                    </td>
                    <td className="px-3 py-2 text-[12.5px] text-slate-800">
                      {modalityNames(row.modalities, lang)}
                    </td>
                    <td className="px-3 py-2 text-[12.5px] text-slate-800">
                      {technologyNames(row.technologies, lang)}
                    </td>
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
                      <td colSpan={8} className="session-opening-sheet px-3 py-3">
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
