/**
 * Vi26 UK & Italy focus — leadership map (city pins + institute lists),
 * Founders/KOLs under the map (click institute), then indication coverage:
 * cliff indication → reference institutes → researchers → Next Gen Scout deep dive.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import raw from "../sheet/vi26UkItalyDataset.json";
import mapRaw from "../sheet/vi26UkItalyMapDataset.json";
import cliffRaw from "../sheet/patentCliffDataset.json";
import scoutRaw from "../sheet/nextGenScoutDataset.json";
import foundersRaw from "../sheet/vi26FoundersDataset.json";
import type { PatentCliffDataset } from "../sheet/patentCliffMeta";
import {
  NEXT_GEN_PLATFORM_COLOR,
  ukItCountryChrome,
  type NextGenEvidencePerson,
  type NextGenPlatformId,
  type NextGenScoutDataset,
  type NextGenSupplyNode,
} from "../sheet/nextGenScoutMeta";
import { stashNextGenScoutFocus } from "../sheet/nextGenScoutFocus";
import { takeUkItalyIndicationFocus } from "../sheet/ukItalyIndicationFocus";
import { personFitsLaneDesk, type LaneTopicContext } from "../sheet/nextGenAssetSignal";
import { DeskPageScroll } from "./DeskPageScroll";
import { UkItCorpusCompareChart } from "./UkItCorpusCharts";
import {
  IndicationResearchersChart,
  type IndicationChartRow,
} from "./UkItIndicationCharts";
import { FoundersDetailPanel } from "./Vi26FoundersPage";

type Country = "uk" | "it";
type AreaCode = "onc" | "cardio" | "immuno" | "diabetes" | "neuro";

type InstituteRow = {
  country: Country;
  name: string;
  science: number;
  companies: number;
  strength: string;
  tto: string;
  ttoHref: string;
  contact: string;
  role: string;
};

type Section = {
  k: string;
  sub: string;
  rows: InstituteRow[];
};

type UkItalyDataset = {
  asof: string;
  title: { en: string; it: string };
  lead: { en: string; it: string };
  tiles: { b: string; s: string }[];
  blurb: { uk: { en: string; it: string }; it: { en: string; it: string } };
  sections: Section[];
};

type MapInstitute = {
  name: string;
  areas: AreaCode[];
  science: number;
  companies: number;
};

type MapGroup = {
  country: Country;
  city: string;
  institutes: MapInstitute[];
};

type MapPin = {
  city: string;
  cx: number;
  cy: number;
  areas: AreaCode[];
};

type MapCountry = {
  label: { en: string; it: string };
  summary: { en: string; it: string };
  viewBox: string;
  land: string[];
  pins: MapPin[];
};

type MapDataset = {
  title: { en: string; it: string };
  lead: { en: string; it: string };
  legend: { k: AreaCode; label: { en: string; it: string }; color: string }[];
  countries: { it: MapCountry; uk: MapCountry };
  groups: MapGroup[];
};

const D = raw as UkItalyDataset;
const M = mapRaw as MapDataset;
const CLIFF = cliffRaw as PatentCliffDataset;
const SCOUT = scoutRaw as NextGenScoutDataset;

type FoundersExpert = {
  name: string;
  title?: string;
  focus?: string;
  hIndex: number | null;
  publications: number | null;
  patents: number | null;
};
type FoundersInstitute = {
  name: string;
  experts: FoundersExpert[];
};

const TOP_RESEARCHERS_PER_INSTITUTE = 20;

const CLIFF_CL_BY_K = new Map(CLIFF.vc.cl.map((a) => [a.k, a]));
const FOUNDERS_BY_NAME = new Map(
  ((foundersRaw as { institutes: FoundersInstitute[] }).institutes ?? []).map((i) => [
    i.name,
    i,
  ]),
);

const AREA_COLOR: Record<AreaCode, string> = {
  onc: "#2a78d6",
  cardio: "#eb6834",
  immuno: "#1baf7a",
  diabetes: "#eda100",
  neuro: "#4a3aa7",
};

const TOP5_TO_AREA: Record<string, AreaCode> = {
  "Oncology & haem-onc": "onc",
  "Immunology & dermatology": "immuno",
  "Neuroscience & psychiatry": "neuro",
  "Alzheimer & neurodegeneration": "neuro",
  "Cardiovascular & renal": "cardio",
  "Diabetes & obesity": "diabetes",
};

function fmtBn(n: number): string {
  if (!(n > 0)) return "–";
  return n >= 100 ? n.toFixed(0) : n.toFixed(1);
}

function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type LanePersonRow = {
  person: NextGenEvidencePerson;
  platformId: NextGenPlatformId;
  productNames: string[];
  hIndex: number | null;
};

function peopleForNode(node: NextGenSupplyNode, laneCtx: LaneTopicContext): LanePersonRow[] {
  const byNorm = new Map<string, LanePersonRow>();
  const founders = FOUNDERS_BY_NAME.get(node.institute);
  const expertByNorm = new Map(
    (founders?.experts ?? []).map((e) => [normName(e.name), e] as const),
  );
  const defaultPlat = (node.platforms?.[0] ?? "protein_eng") as NextGenPlatformId;

  for (const platId of Object.keys(node.evidence || {}) as NextGenPlatformId[]) {
    const block = node.evidence?.[platId];
    if (!block) continue;
    for (const person of block.people || []) {
      const key = normName(person.name);
      if (!key) continue;
      const fe = expertByNorm.get(key);
      // Must have asset signal AND match this LOE indication (not just institute H-index)
      if (!personFitsLaneDesk(person, laneCtx, fe ?? null)) continue;
      const products = (person.products ?? []).map((p) => p.name).filter(Boolean);
      const existing = byNorm.get(key);
      if (!existing) {
        byNorm.set(key, {
          person,
          platformId: platId,
          productNames: products,
          hIndex: fe?.hIndex ?? null,
        });
      } else {
        for (const n of products) {
          if (!existing.productNames.includes(n)) existing.productNames.push(n);
        }
      }
    }
  }

  // Pad founders with patents only if their focus matches the lane
  for (const fe of founders?.experts ?? []) {
    if (byNorm.size >= TOP_RESEARCHERS_PER_INSTITUTE) break;
    const key = normName(fe.name);
    if (!key || byNorm.has(key)) continue;
    if (!(fe.patents != null && fe.patents > 0)) continue;
    const stub = {
      name: fe.name,
      role: fe.title || "",
      focus: fe.focus || "",
    };
    if (!personFitsLaneDesk(stub, laneCtx, fe)) continue;
    byNorm.set(key, {
      person: stub,
      platformId: defaultPlat,
      productNames: [],
      hIndex: fe.hIndex ?? null,
    });
  }

  return [...byNorm.values()]
    .sort((a, b) => (b.hIndex ?? -1) - (a.hIndex ?? -1))
    .slice(0, TOP_RESEARCHERS_PER_INSTITUTE);
}

const LAND_FILL = "#e6e9e4";
const LAND_STROKE = "#c9cfc6";

const BULB_PATH =
  "M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2zM9.5 20h5a1 1 0 0 1 0 2h-5a1 1 0 0 1 0-2z";
const HOUSE_PATH = "M3 21V9.6L12 3l9 6.6V21h-6.5v-6h-5v6H3z";

function polar(cx: number, cy: number, r: number, a: number) {
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function wedgePath(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  return [
    `M${cx},${cy}`,
    `L${p0.x.toFixed(2)},${p0.y.toFixed(2)}`,
    `A${r},${r} 0 ${large} 1 ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function CityPin({
  pin,
  active,
  dimmed,
  onSelect,
}: {
  pin: MapPin;
  active: boolean;
  dimmed: boolean;
  onSelect: () => void;
}) {
  const areas = pin.areas.length ? pin.areas : (["onc"] as AreaCode[]);
  const r = 5.7 + Math.max(0, areas.length - 1) * 0.9;
  const hit = r + 8;
  const slices =
    areas.length === 1
      ? null
      : areas.map((a, i) => {
          const a0 = -Math.PI / 2 + (i / areas.length) * Math.PI * 2;
          const a1 = -Math.PI / 2 + ((i + 1) / areas.length) * Math.PI * 2;
          return { a, d: wedgePath(pin.cx, pin.cy, r, a0, a1) };
        });

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={pin.city}
      aria-pressed={active}
      className="cursor-pointer outline-none"
      opacity={dimmed ? 0.35 : 1}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <circle cx={pin.cx} cy={pin.cy} r={hit} fill="transparent" />
      {slices ? (
        slices.map((s) => (
          <path key={s.a} d={s.d} fill={AREA_COLOR[s.a]} stroke="#fff" strokeWidth={0.6} />
        ))
      ) : (
        <circle cx={pin.cx} cy={pin.cy} r={r} fill={AREA_COLOR[areas[0]]} />
      )}
      <circle
        cx={pin.cx}
        cy={pin.cy}
        r={r}
        fill="none"
        stroke={active ? "#0f172a" : "#fff"}
        strokeWidth={active ? 1.6 : 0.9}
      />
      <text
        x={pin.cx}
        y={pin.cy - r - 4}
        textAnchor="middle"
        style={{ fontSize: 8.5, fontWeight: 600, fill: "#334155", pointerEvents: "none" }}
      >
        {pin.city}
      </text>
    </g>
  );
}

function ScoreIcons({
  n,
  kind,
  color,
}: {
  n: number;
  kind: "bulb" | "house";
  color: string;
}) {
  const filled = Math.max(0, Math.min(3, Math.round(n)));
  const d = kind === "bulb" ? BULB_PATH : HOUSE_PATH;
  return (
    <span
      className="inline-flex items-center gap-px"
      title={`${filled}/3`}
      aria-label={`${filled} of 3`}
    >
      {[1, 2, 3].map((i) => (
        <svg key={i} viewBox="0 0 24 24" width={12} height={12} aria-hidden>
          <path
            d={d}
            fill={i <= filled ? color : "none"}
            stroke={i <= filled ? color : "#cbd5e1"}
            strokeWidth={1.4}
          />
        </svg>
      ))}
    </span>
  );
}

function AreaDots({ areas }: { areas: AreaCode[] }) {
  return (
    <span className="inline-flex items-center gap-0.5 ml-1.5 align-middle">
      {areas.map((a) => (
        <i
          key={a}
          className="inline-block w-2 h-2 rounded-full"
          style={{ background: AREA_COLOR[a] }}
          title={a}
        />
      ))}
    </span>
  );
}

/**
 * Indication → institutes → researchers. Researcher opens Next Gen Scout deep dive.
 * Also reused as the second block on the Trials tab (bar click → institute table).
 */
export function IndicationCoveragePanel({
  it,
  filterArea,
  onFilterArea,
  onOpenScout,
  showMapFilterReset = true,
}: {
  it: boolean;
  filterArea: AreaCode | null;
  onFilterArea: (a: AreaCode | null) => void;
  onOpenScout?: () => void;
  /** Hide UK/IT map filter chip when embedded outside the map page. */
  showMapFilterReset?: boolean;
}) {
  const lang = it ? "it" : "en";
  const sectionRef = useRef<HTMLElement | null>(null);
  const [openLane, setOpenLane] = useState<string | null>(null);
  const [openInst, setOpenInst] = useState<string | null>(null);

  const lanes = useMemo(() => {
    return [...SCOUT.lanes].sort((a, b) => {
      const ra = CLIFF_CL_BY_K.get(a.cliffKey)?.risk ?? 0;
      const rb = CLIFF_CL_BY_K.get(b.cliffKey)?.risk ?? 0;
      return rb - ra;
    });
  }, []);

  // Top 6 sunburst → open this indication's institutes / researchers
  useEffect(() => {
    const focus = takeUkItalyIndicationFocus();
    if (!focus?.laneId) return;
    const lane = lanes.find((l) => l.id === focus.laneId);
    if (!lane) return;
    setOpenLane(lane.id);
    setOpenInst(null);
    const area = TOP5_TO_AREA[lane.top5Area] ?? null;
    if (area) onFilterArea(area);
    requestAnimationFrame(() => {
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    // intentionally once on mount / when arriving from Top 6
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const platLabel = useMemo(() => {
    const m = {} as Record<NextGenPlatformId, string>;
    for (const p of SCOUT.platforms) m[p.id] = p.label[lang];
    return m;
  }, [lang]);

  const chartRows = useMemo((): IndicationChartRow[] => {
    return lanes.map((lane) => {
      const cliff = CLIFF_CL_BY_K.get(lane.cliffKey);
      const loeBn = (cliff?.u2 ?? 0) / 1000;
      const laneCtx: LaneTopicContext = {
        laneId: lane.id,
        top5Area: lane.top5Area,
        cliffKey: lane.cliffKey,
        labelEn: lane.label?.en,
      };
      const ukInstitutes: string[] = [];
      const itInstitutes: string[] = [];
      let uk = 0;
      let itCount = 0;
      for (const node of lane.supply) {
        const n = peopleForNode(node, laneCtx).length;
        if (node.country === "it") {
          itCount += n;
          itInstitutes.push(node.institute);
        } else {
          uk += n;
          ukInstitutes.push(node.institute);
        }
      }
      return {
        id: lane.id,
        label: lane.label[lang],
        loeLabel: loeBn >= 0.05 ? `$${fmtBn(loeBn)}bn` : "—",
        uk,
        itCount,
        ukInstitutes,
        itInstitutes,
      };
    });
  }, [lanes, lang]);

  const openScout = (
    laneId: string,
    institute: string,
    person: string,
    platformId: NextGenPlatformId,
  ) => {
    stashNextGenScoutFocus({ laneId, institute, person, platformId });
    onOpenScout?.();
  };

  return (
    <section
      ref={sectionRef}
      id="uk-italy-indication-coverage"
      className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold m-0 text-ink">
            {it
              ? "Indicazioni di interesse"
              : "Indications of interest"}
          </h2>
          <p className="text-[12.5px] text-ink-muted mt-1 mb-0 max-w-[95ch] leading-relaxed">
            {it
              ? "Per ogni indicazione: quanti ricercatori ci lavorano, in quali istituti UK e IT, e la revenue at risk. Clicca una barra per aprire istituti e ricercatori. Gli studi clinici per sponsor sono nella tab Trials."
              : "For each indication: how many researchers are on it, which UK and IT institutes, and the revenue at risk. Click a bar to open institutes and researchers. Clinical studies by sponsor live on the Trials tab."}
          </p>
        </div>
        {showMapFilterReset && filterArea ? (
          <button
            type="button"
            className="text-[11.5px] border border-[rgb(var(--border))] rounded-full px-2.5 py-0.5 text-ink hover:bg-[rgb(var(--accent))]/10 shrink-0"
            onClick={() => {
              onFilterArea(null);
              setOpenLane(null);
              setOpenInst(null);
            }}
          >
            {it ? "reset filtro mappa" : "reset map filter"}
          </button>
        ) : null}
      </div>

      <IndicationResearchersChart
        rows={chartRows}
        selectedId={openLane}
        onSelect={(id) => {
          const lane = lanes.find((l) => l.id === id);
          const next = openLane === id ? null : id;
          setOpenLane(next);
          setOpenInst(null);
          const area = lane ? (TOP5_TO_AREA[lane.top5Area] ?? null) : null;
          onFilterArea(next ? area : null);
        }}
        it={it}
      />

      {openLane ? (
      <div className="mt-4 mb-3 flex flex-col gap-2">
        {lanes.filter((lane) => lane.id === openLane).map((lane) => {
          const area = TOP5_TO_AREA[lane.top5Area] ?? "onc";
          const color = AREA_COLOR[area];
          const laneCtx: LaneTopicContext = {
            laneId: lane.id,
            top5Area: lane.top5Area,
            cliffKey: lane.cliffKey,
            labelEn: lane.label?.en,
          };

          return (
            <div
              key={lane.id}
              className="rounded-lg border overflow-hidden border-[rgb(var(--accent))]"
            >
              <div className="flex items-center justify-between gap-2 bg-[rgb(var(--accent))]/10 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <i
                    className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ background: color }}
                  />
                  <span className="text-[13px] font-semibold text-ink">
                    {lane.label[lang]}
                  </span>
                  <span className="text-[11px] text-ink-muted">· {lane.top5Area}</span>
                </span>
                <button
                  type="button"
                  className="text-[11.5px] text-ink-muted hover:text-ink"
                  onClick={() => {
                    setOpenLane(null);
                    setOpenInst(null);
                    onFilterArea(null);
                  }}
                >
                  {it ? "Chiudi" : "Close"}
                </button>
              </div>
              <div className="border-t border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]/15 px-2.5 py-2 flex flex-col gap-1.5">
                  {lane.supply.length === 0 ? (
                    <p className="text-[12px] text-ink-muted m-0 px-1">
                      {it
                        ? "Nessun istituto di riferimento mappato."
                        : "No reference institutes mapped."}
                    </p>
                  ) : (
                    [...lane.supply]
                      .sort((a, b) => a.country.localeCompare(b.country) || a.institute.localeCompare(b.institute))
                      .map((node) => {
                        const instKey = `${lane.id}::${node.institute}`;
                        const instOpen = openInst === instKey;
                        const people = peopleForNode(node, laneCtx);
                        const chrome = ukItCountryChrome(node.country);
                        return (
                          <div
                            key={instKey}
                            className={`rounded-md border overflow-hidden ${chrome.card}`}
                          >
                            <button
                              type="button"
                              className={`w-full text-left px-2.5 py-2 flex items-start justify-between gap-2 ${
                                instOpen ? chrome.headerOpen : chrome.header
                              }`}
                              onClick={() =>
                                setOpenInst(instOpen ? null : instKey)
                              }
                              aria-expanded={instOpen}
                            >
                              <span className="min-w-0">
                                <span className="text-[12.5px] font-semibold text-ink block leading-snug">
                                  {node.institute}
                                </span>
                                <span className="text-[11px] text-ink-muted">
                                  <span
                                    className={`inline-block rounded px-1 py-0 text-[10px] font-semibold mr-1 ${chrome.badge}`}
                                  >
                                    {node.country.toUpperCase()}
                                  </span>
                                  {node.why?.[lang] ? ` · ${node.why[lang]}` : ""}
                                </span>
                              </span>
                              <span className="text-[11px] text-ink-muted font-mono tabular-nums shrink-0 pt-0.5">
                                {people.length}{" "}
                                {it ? "ricercatori" : "researchers"}
                              </span>
                            </button>

                            {instOpen ? (
                              <ul className="m-0 p-0 list-none border-t border-[rgb(var(--border))]/40">
                                {people.length ? (
                                  people.map((row) => {
                                    const platColor =
                                      NEXT_GEN_PLATFORM_COLOR[row.platformId];
                                    return (
                                      <li
                                        key={row.person.name}
                                        className="border-b border-[rgb(var(--border))]/25 last:border-0 px-2.5 py-2"
                                      >
                                        <div className="flex items-start justify-between gap-2 flex-wrap">
                                          <div className="min-w-0">
                                            <div className="text-[13px] font-semibold text-ink">
                                              {row.person.name}
                                              {row.hIndex != null ? (
                                                <span className="text-[11px] text-ink-muted font-normal font-mono ml-1.5">
                                                  H {row.hIndex}
                                                </span>
                                              ) : null}
                                            </div>
                                            <div className="text-[11.5px] text-ink-muted mt-0.5">
                                              {row.person.role}
                                              {row.person.focus
                                                ? ` — ${row.person.focus}`
                                                : ""}
                                            </div>
                                            <div className="mt-1 flex flex-wrap gap-1 items-center">
                                              <span
                                                className="inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                                                style={{
                                                  background: `${platColor}22`,
                                                  color: platColor,
                                                }}
                                              >
                                                {platLabel[row.platformId]}
                                              </span>
                                              {row.productNames.slice(0, 3).map((n) => (
                                                <span
                                                  key={n}
                                                  className="inline-block rounded px-1.5 py-0.5 text-[10.5px] bg-[rgb(var(--bg-deep))]/40 text-ink"
                                                >
                                                  {n}
                                                </span>
                                              ))}
                                              {row.productNames.length > 3 ? (
                                                <span className="text-[10.5px] text-ink-muted">
                                                  +{row.productNames.length - 3}
                                                </span>
                                              ) : null}
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            className="shrink-0 text-[11.5px] font-semibold rounded-md border border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/10 text-[rgb(var(--accent))] px-2.5 py-1 hover:bg-[rgb(var(--accent))]/20"
                                            onClick={() =>
                                              openScout(
                                                lane.id,
                                                node.institute,
                                                row.person.name,
                                                row.platformId,
                                              )
                                            }
                                          >
                                            {it
                                              ? "Deep dive tecnologia →"
                                              : "Technology deep dive →"}
                                          </button>
                                        </div>
                                      </li>
                                    );
                                  })
                                ) : (
                                  <li className="px-2.5 py-2 text-[12px] text-ink-muted">
                                    {it
                                      ? "Nessun ricercatore ancora mappato su questo istituto per l'indicazione."
                                      : "No researchers mapped yet at this institute for the indication."}
                                  </li>
                                )}
                              </ul>
                            ) : null}
                          </div>
                        );
                      })
                  )}
                </div>
            </div>
          );
        })}
      </div>
      ) : (
        <p className="mt-3 mb-3 text-[12px] text-ink-muted">
          {it
            ? "Clicca una barra per gli istituti UK e IT e i ricercatori."
            : "Click a bar for the UK and IT institutes and researchers."}
        </p>
      )}
    </section>
  );
}

function CountryMapColumn({
  country,
  lang,
  it,
  selectedCity,
  onSelectCity,
  selectedInstitute,
  onSelectInstitute,
  filterArea,
}: {
  country: Country;
  lang: "en" | "it";
  it: boolean;
  selectedCity: string | null;
  onSelectCity: (city: string | null) => void;
  selectedInstitute: string | null;
  onSelectInstitute: (name: string | null) => void;
  filterArea: AreaCode | null;
}) {
  const meta = M.countries[country];
  const groups = useMemo(
    () => M.groups.filter((g) => g.country === country),
    [country],
  );
  const areaFiltered = useMemo(() => {
    if (!filterArea) return groups;
    return groups
      .map((g) => ({
        ...g,
        institutes: g.institutes.filter((inst) => inst.areas.includes(filterArea)),
      }))
      .filter((g) => g.institutes.length > 0);
  }, [groups, filterArea]);
  const visible = selectedCity
    ? areaFiltered.filter((g) => g.city === selectedCity)
    : areaFiltered;
  const chrome = ukItCountryChrome(country);

  return (
    <div className={`min-w-0 flex flex-col gap-2 rounded-lg border p-2.5 ${chrome.card}`}>
      <div className="flex items-baseline gap-2 flex-wrap">
        <h3 className="text-[15px] font-semibold m-0 text-ink">{meta.label[lang]}</h3>
        <span className="text-[12px] text-ink-muted">{meta.summary[lang]}</span>
        {selectedCity ? (
          <button
            type="button"
            className="ml-auto text-[11.5px] border border-[rgb(var(--border))] rounded-full px-2.5 py-0.5 text-ink hover:bg-[rgb(var(--accent))]/10"
            onClick={() => onSelectCity(null)}
          >
            {it ? "tutte le città" : "all cities"}
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[minmax(140px,42%)_minmax(0,1fr)] gap-3 items-start">
        <svg
          viewBox={meta.viewBox}
          className="w-full h-auto max-h-[280px]"
          role="img"
          aria-label={meta.label[lang]}
          onClick={() => onSelectCity(null)}
        >
          {meta.land.map((d, i) => (
            <path
              key={i}
              d={d}
              fill={LAND_FILL}
              stroke={LAND_STROKE}
              strokeWidth={0.7}
            />
          ))}
          {meta.pins.map((pin) => {
            const areaOk = !filterArea || pin.areas.includes(filterArea);
            return (
              <CityPin
                key={pin.city}
                pin={
                  filterArea && areaOk
                    ? { ...pin, areas: pin.areas.filter((a) => a === filterArea) }
                    : pin
                }
                active={selectedCity === pin.city}
                dimmed={
                  !areaOk ||
                  Boolean(selectedCity && selectedCity !== pin.city)
                }
                onSelect={() => {
                  if (!areaOk) return;
                  onSelectCity(selectedCity === pin.city ? null : pin.city);
                }}
              />
            );
          })}
        </svg>

        <div className="min-w-0 max-h-[320px] overflow-y-auto pr-1 text-[11.5px]">
          <p className="text-[10.5px] text-ink-muted m-0 mb-1.5">
            {it
              ? "Clicca un istituto → Founders sotto la mappa"
              : "Click an institute → Founders below the map"}
            {filterArea
              ? it
                ? ` · filtro: ${M.legend.find((l) => l.k === filterArea)?.label.it ?? filterArea}`
                : ` · filter: ${M.legend.find((l) => l.k === filterArea)?.label.en ?? filterArea}`
              : ""}
          </p>
          {visible.length ? (
            visible.map((g) => (
              <div key={g.city} className="mb-2.5">
                <b className="block text-[12px] text-ink mb-1 uppercase tracking-wide">
                  {g.city}
                </b>
                <ul className="m-0 p-0 list-none">
                  {g.institutes.map((inst) => {
                    const on = selectedInstitute === inst.name;
                    return (
                      <li key={inst.name} className="border-b border-[rgb(var(--border))]/25 last:border-0">
                        <button
                          type="button"
                          className={`w-full text-left grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-2 gap-y-0.5 items-center py-1.5 px-1 rounded-md transition-colors ${
                            on ? chrome.headerOpen : chrome.header
                          }`}
                          onClick={() =>
                            onSelectInstitute(on ? null : inst.name)
                          }
                          aria-pressed={on}
                        >
                          <span className="text-ink leading-snug min-w-0 font-medium">
                            {inst.name}
                            <AreaDots areas={inst.areas} />
                          </span>
                          <ScoreIcons n={inst.science} kind="bulb" color="#eda100" />
                          <ScoreIcons n={inst.companies} kind="house" color="#2a78d6" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          ) : (
            <p className="text-[12px] text-ink-muted m-0">
              {it
                ? "Nessun istituto in questo filtro."
                : "No institutes in this filter."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function LeadershipMap({
  it,
  filterArea,
  onOpenScout,
}: {
  it: boolean;
  filterArea: AreaCode | null;
  onOpenScout?: () => void;
}) {
  const lang = it ? "it" : "en";
  const [selIt, setSelIt] = useState<string | null>(null);
  const [selUk, setSelUk] = useState<string | null>(null);
  const [selectedInstitute, setSelectedInstitute] = useState<string | null>(null);
  const foundersRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedInstitute || !foundersRef.current) return;
    foundersRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedInstitute]);

  useEffect(() => {
    setSelIt(null);
    setSelUk(null);
    setSelectedInstitute(null);
  }, [filterArea]);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4">
        <h2 className="text-[18px] font-semibold m-0 text-ink">{M.title[lang]}</h2>
        <p className="text-[12.5px] text-ink-muted mt-1 mb-4 max-w-[90ch]">{M.lead[lang]}</p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CountryMapColumn
            country="it"
            lang={lang}
            it={it}
            selectedCity={selIt}
            onSelectCity={setSelIt}
            selectedInstitute={selectedInstitute}
            onSelectInstitute={setSelectedInstitute}
            filterArea={filterArea}
          />
          <CountryMapColumn
            country="uk"
            lang={lang}
            it={it}
            selectedCity={selUk}
            onSelectCity={setSelUk}
            selectedInstitute={selectedInstitute}
            onSelectInstitute={setSelectedInstitute}
            filterArea={filterArea}
          />
        </div>

        <div className="mt-4 pt-3 border-t border-dashed border-[rgb(var(--border))] flex flex-wrap gap-x-4 gap-y-2 text-[11.5px] text-ink-muted items-center">
          {M.legend.map((l) => (
            <span key={l.k} className="inline-flex items-center gap-1.5">
              <i
                className="inline-block w-2.5 h-2.5 rounded-sm"
                style={{ background: l.color }}
              />
              {l.label[lang]}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 sm:ml-2">
            <ScoreIcons n={2} kind="bulb" color="#eda100" />
            {it
              ? "bulb: forza scientifica (idee)"
              : "bulbs: scientific strength, that is how many ideas it generates"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ScoreIcons n={1} kind="house" color="#2a78d6" />
            {it
              ? "case: aziende finanziate che ha dimostrato di generare"
              : "houses: funded companies it has shown it can generate"}
          </span>
        </div>
      </section>

      <div ref={foundersRef}>
        <FoundersDetailPanel
          instituteName={selectedInstitute}
          it={it}
          onOpenDeepDive={onOpenScout}
        />
      </div>
    </div>
  );
}

export function Vi26UkItalyPage({
  it = false,
  onOpenScout,
}: {
  it?: boolean;
  /** Jump to Next Gen Scout after stashing researcher focus. */
  onOpenScout?: () => void;
}) {
  const lang = it ? "it" : "en";
  const [filterArea, setFilterArea] = useState<AreaCode | null>(null);

  return (
    <DeskPageScroll data-page="vi26UkItaly" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-5 py-5 pb-12 flex flex-col gap-5">
        <header>
          <h1 className="text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight m-0 text-ink">
            {D.title[lang]}
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] text-ink-muted max-w-[75ch] leading-relaxed">
            {it
              ? "Mappa leadership e Founders, poi Indicazione LOE → istituti di riferimento → ricercatori → deep dive tecnologia."
              : "Leadership map and Founders, then LOE indication → reference institutes → researchers → technology deep dive."}{" "}
            <span className="text-ink-muted/80">
              {it ? `Aggiornato ${D.asof}.` : `As of ${D.asof}.`}
            </span>
          </p>
        </header>

        <section
          className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-px rounded-[10px] overflow-hidden border border-[rgb(var(--border))] bg-[rgb(var(--border))]"
          aria-label="Summary"
        >
          {D.tiles.map((kpi) => (
            <div
              key={kpi.s}
              className="bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5 flex flex-col gap-0.5"
            >
              <b className="font-mono font-medium text-[22px] tabular-nums text-ink">
                {kpi.b}
              </b>
              <span className="text-[12px] text-ink-muted leading-snug">{kpi.s}</span>
            </div>
          ))}
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <aside className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5">
            <h2 className="text-[14px] font-semibold m-0 text-ink">United Kingdom</h2>
            <p className="text-[12.5px] text-ink-muted mt-1.5 mb-0 leading-relaxed">
              {D.blurb.uk[lang]}
            </p>
          </aside>
          <aside className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5">
            <h2 className="text-[14px] font-semibold m-0 text-ink">Italia</h2>
            <p className="text-[12.5px] text-ink-muted mt-1.5 mb-0 leading-relaxed">
              {D.blurb.it[lang]}
            </p>
          </aside>
        </div>

        <UkItCorpusCompareChart it={it} />

        <LeadershipMap it={it} filterArea={filterArea} onOpenScout={onOpenScout} />

        <IndicationCoveragePanel
          it={it}
          filterArea={filterArea}
          onFilterArea={setFilterArea}
          onOpenScout={onOpenScout}
        />
      </div>
    </DeskPageScroll>
  );
}
