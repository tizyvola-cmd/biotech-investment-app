/**
 * Traction BD interest map: prolonged traction vs recent interest.
 * Match lists (start-ups / patents / papers) stay hidden until a chip is selected;
 * then the space lists open with deep-dive links onto Platforms desks.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  fetchPlatformsDesk,
  fetchSpaceYearClinicalCensus,
  fetchSpaceYearPaperCensus,
  fetchSpaceYearPatentCensus,
  type SpaceYearClinicalCensus,
  type SpaceYearPaperCensus,
  type SpaceYearPatentCensus,
  type VcTractionDeal,
} from "../api/supernova";
import type { PlatformCompany } from "../sheet/modalityPlatformPatentScreen";
import { requestPlatformDeskFocus } from "../sheet/platformDeskFocus";
import {
  buildSpaceInterestYearSeries,
  buildTractionInterestMap,
  fmtCompactUsd,
  interestTagLabel,
  matchBelongsToTheme,
  matchPapersToInterest,
  matchPatentsToInterest,
  matchStartupsToInterest,
  pickCensusSpaceSeries,
  themeCensusKeys,
  themeIdentity,
  umbrellaAreaIdForTheme,
  uniqueInterestBands,
  inferUkItCountryFromOwners,
  type DeskPaperLite,
  type DeskPatentLite,
  type InterestTag,
  type InterestTheme,
  type MatchedOpportunity,
  type SpaceYearPoint,
} from "../sheet/tractionInterestMap";

const PAPER_LINE = "#7c3aed";
const PATENT_LINE = "#0284c7";
const STARTUP_LINE = "#be185d";
const CLINICAL_M_LINE = "#0d9488";
const CAPITAL_BAR = "#0f766e";
const DEAL_BAR = "#d97706";

const TAG_STYLE: Record<InterestTag, string> = {
  surging: "border-amber-300/90 bg-amber-50 text-amber-950",
  enduring: "border-emerald-300/90 bg-emerald-50 text-emerald-950",
  emerging: "border-sky-300/90 bg-sky-50 text-sky-950",
};

/** Cliff chip not on the patent list (e.g. Alzheimer synthetic). */
const CLIFF_OFFLIST_CHIP_STYLE =
  "border-blue-300/90 bg-blue-50 text-blue-950";

/** √(LOE / maxLOE) → 0..1 intensity; 0 when no LOE. */
function loeIntensity(riskUsd: number, maxRiskUsd: number): number {
  if (!(riskUsd > 0) || !(maxRiskUsd > 0)) return 0;
  return Math.sqrt(riskUsd / maxRiskUsd);
}

/** Enduring (emerald) / surging+emerging (amber) — LOE intensity ladder. */
function interestChipStyleByLoe(
  tag: InterestTag,
  riskUsd: number,
  maxRiskUsd: number,
): string {
  const t = loeIntensity(riskUsd, maxRiskUsd);
  if (tag === "enduring") {
    if (t >= 0.85) return "border-emerald-600 bg-emerald-300 text-emerald-950";
    if (t >= 0.65) return "border-emerald-500 bg-emerald-200 text-emerald-950";
    if (t >= 0.45) return "border-emerald-400 bg-emerald-100 text-emerald-950";
    if (t >= 0.28) return "border-emerald-300/95 bg-emerald-50 text-emerald-950";
    return "border-emerald-200/70 bg-white text-emerald-900/75";
  }
  // surging + emerging share the recent-interest amber band
  if (t >= 0.85) return "border-amber-600 bg-amber-300 text-amber-950";
  if (t >= 0.65) return "border-amber-500 bg-amber-200 text-amber-950";
  if (t >= 0.45) return "border-amber-400 bg-amber-100 text-amber-950";
  if (t >= 0.28) return "border-amber-300/95 bg-amber-50 text-amber-950";
  return "border-amber-200/70 bg-white text-amber-900/75";
}

function normLoeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** LOE $ for an interest chip: own cliff field, else match patent-cliff area. */
function loeUsdForTheme(
  theme: InterestTheme,
  cliffLoeByAreaId: Map<string, number>,
  cliffLoeByLabel: Map<string, number>,
): number {
  if (theme.cliffRiskUsd && theme.cliffRiskUsd > 0) return theme.cliffRiskUsd;
  const areaId = umbrellaAreaIdForTheme(theme);
  if (areaId) {
    const byId = cliffLoeByAreaId.get(areaId);
    if (byId && byId > 0) return byId;
  }
  const byLabel = cliffLoeByLabel.get(normLoeLabel(theme.label));
  if (byLabel && byLabel > 0) return byLabel;
  const byKey = cliffLoeByLabel.get(normLoeLabel(theme.key));
  return byKey && byKey > 0 ? byKey : 0;
}

const KIND_STYLE: Record<"startup" | "patent" | "paper", string> = {
  startup: "border-amber-300 bg-amber-100 text-amber-950",
  patent: "border-sky-300 bg-sky-100 text-sky-950",
  paper: "border-violet-300 bg-violet-100 text-violet-950",
};

/** White columns; saturated borders discriminate the three lanes. */
const KIND_COLUMN: Record<"startup" | "patent" | "paper", string> = {
  startup: "border-2 border-amber-500 bg-white",
  patent: "border-2 border-sky-500 bg-white",
  paper: "border-2 border-violet-500 bg-white",
};

const KIND_TITLE: Record<"startup" | "patent" | "paper", string> = {
  startup: "text-amber-800",
  patent: "text-sky-800",
  paper: "text-violet-800",
};

function kindLabel(kind: "startup" | "patent" | "paper", it: boolean): string {
  if (kind === "startup") return it ? "Start-up" : "Start-up";
  if (kind === "patent") return it ? "Brevetto" : "Patent";
  return "Paper";
}

function countryBadge(country: string | null | undefined): string | null {
  const c = String(country || "").trim().toLowerCase();
  if (!c) return null;
  if (c === "it" || c === "italy" || c === "italia") return "IT";
  if (c === "uk" || c === "gb" || c === "united kingdom") return "UK";
  if (c === "fr" || c === "france") return "FR";
  if (c === "dk" || c === "denmark" || c === "danmark") return "DK";
  if (c === "nl" || c === "netherlands" || c === "holland") return "NL";
  if (c === "de" || c === "germany" || c === "deutschland") return "DE";
  if (c === "us" || c === "usa" || c === "united states") return "US";
  if (c === "se" || c === "sweden") return "SE";
  if (c === "ch" || c === "switzerland") return "CH";
  if (c === "be" || c === "belgium") return "BE";
  if (c === "ie" || c === "ireland") return "IE";
  if (c === "es" || c === "spain") return "ES";
  if (c === "il" || c === "israel") return "IL";
  if (c === "ca" || c === "canada") return "CA";
  if (c === "au" || c === "australia") return "AU";
  if (c === "sg" || c === "singapore") return "SG";
  if (c === "jp" || c === "japan") return "JP";
  if (c === "kr" || c === "korea" || c === "south korea") return "KR";
  if (c === "cn" || c === "china") return "CN";
  return c.toUpperCase().slice(0, 3);
}

function formatEventDate(raw: string | null | undefined, it: boolean): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^\d{4}$/.test(s)) return s;
  const d = new Date(s.length <= 10 ? `${s}T12:00:00Z` : s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return d.toLocaleDateString(it ? "it-IT" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function eventDateCaption(
  kind: "startup" | "patent" | "paper",
  raw: string | null | undefined,
  it: boolean,
): string | null {
  const fmt = formatEventDate(raw, it);
  if (!fmt) return null;
  if (kind === "startup") return it ? `Incorp. ${fmt}` : `Incorp. ${fmt}`;
  if (kind === "patent") return it ? `Pub. ${fmt}` : `Pub. ${fmt}`;
  return it ? `Pub. ${fmt}` : `Pub. ${fmt}`;
}

/** Countries present in desk company/patent/paper collections. */
type SpaceCountry =
  | "it"
  | "uk"
  | "fr"
  | "dk"
  | "nl"
  | "de"
  | "us"
  | "se"
  | "ch"
  | "be"
  | "ie"
  | "es"
  | "il"
  | "ca"
  | "au"
  | "sg"
  | "jp"
  | "kr"
  | "cn";

/**
 * Chart / top filter hubs — full geo set (UK, US, IT, FR, DE, NL, DK).
 * Tables below stay UK + IT only via PATH_LIST_COUNTRIES.
 */
const SPACE_COUNTRY_CORE: readonly SpaceCountry[] = [
  "uk",
  "us",
  "it",
  "fr",
  "de",
  "nl",
  "dk",
] as const;

/** Desk list columns under the chart: UK + IT only (remaining desk tabs). */
const PATH_LIST_COUNTRIES = new Set<SpaceCountry>(["uk", "it"]);

const SPACE_COUNTRY_ORDER: SpaceCountry[] = [
  ...SPACE_COUNTRY_CORE,
  "se",
  "ch",
  "ie",
  "be",
  "es",
  "il",
  "ca",
  "au",
  "sg",
  "jp",
  "kr",
  "cn",
];

const _BTN = {
  sky: {
    on: "border-sky-500 bg-sky-100 text-sky-950 ring-2 ring-sky-500/25",
    off: "border-sky-200 bg-sky-50/80 text-sky-900 hover:bg-sky-50",
  },
  emerald: {
    on: "border-emerald-500 bg-emerald-100 text-emerald-950 ring-2 ring-emerald-500/25",
    off: "border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-50",
  },
  slate: {
    on: "border-slate-500 bg-slate-100 text-slate-950 ring-2 ring-slate-500/25",
    off: "border-slate-200 bg-slate-50/80 text-slate-900 hover:bg-slate-50",
  },
  amber: {
    on: "border-amber-500 bg-amber-100 text-amber-950 ring-2 ring-amber-500/25",
    off: "border-amber-200 bg-amber-50/80 text-amber-900 hover:bg-amber-50",
  },
  indigo: {
    on: "border-indigo-500 bg-indigo-100 text-indigo-950 ring-2 ring-indigo-500/25",
    off: "border-indigo-200 bg-indigo-50/80 text-indigo-900 hover:bg-indigo-50",
  },
  orange: {
    on: "border-orange-500 bg-orange-100 text-orange-950 ring-2 ring-orange-500/25",
    off: "border-orange-200 bg-orange-50/80 text-orange-900 hover:bg-orange-50",
  },
  cyan: {
    on: "border-cyan-500 bg-cyan-100 text-cyan-950 ring-2 ring-cyan-500/25",
    off: "border-cyan-200 bg-cyan-50/80 text-cyan-900 hover:bg-cyan-50",
  },
  teal: {
    on: "border-teal-500 bg-teal-100 text-teal-950 ring-2 ring-teal-500/25",
    off: "border-teal-200 bg-teal-50/80 text-teal-900 hover:bg-teal-50",
  },
  fuchsia: {
    on: "border-fuchsia-500 bg-fuchsia-100 text-fuchsia-950 ring-2 ring-fuchsia-500/25",
    off: "border-fuchsia-200 bg-fuchsia-50/80 text-fuchsia-900 hover:bg-fuchsia-50",
  },
  rose: {
    on: "border-rose-500 bg-rose-100 text-rose-950 ring-2 ring-rose-500/25",
    off: "border-rose-200 bg-rose-50/80 text-rose-900 hover:bg-rose-50",
  },
} as const;

const SPACE_COUNTRY_BTN: Record<SpaceCountry, { on: string; off: string }> = {
  uk: _BTN.sky,
  it: _BTN.emerald,
  us: _BTN.slate,
  de: _BTN.amber,
  fr: _BTN.indigo,
  nl: _BTN.orange,
  dk: _BTN.cyan,
  se: _BTN.cyan,
  ch: _BTN.teal,
  be: _BTN.teal,
  ie: _BTN.teal,
  es: _BTN.teal,
  il: _BTN.fuchsia,
  ca: _BTN.fuchsia,
  au: _BTN.fuchsia,
  sg: _BTN.fuchsia,
  jp: _BTN.rose,
  kr: _BTN.rose,
  cn: _BTN.rose,
};

function normalizeSpaceCountry(country: string | null | undefined): SpaceCountry | null {
  const badge = countryBadge(country);
  const map: Record<string, SpaceCountry> = {
    IT: "it",
    UK: "uk",
    FR: "fr",
    DK: "dk",
    NL: "nl",
    DE: "de",
    US: "us",
    SE: "se",
    CH: "ch",
    BE: "be",
    IE: "ie",
    ES: "es",
    IL: "il",
    CA: "ca",
    AU: "au",
    SG: "sg",
    JP: "jp",
    KR: "kr",
    CN: "cn",
  };
  return badge ? map[badge] || null : null;
}

function isPathListCountry(country: string | null | undefined): boolean {
  const c = normalizeSpaceCountry(country);
  return c != null && PATH_LIST_COUNTRIES.has(c);
}

/** Normalize patent numbers for desk ↔ inventor joins. */
function patentKey(raw: string | null | undefined): string {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Attribute UK/IT country onto desk patents from university inventor links
 * and owner text (patents themselves rarely carry ``country``).
 */
function resolveDeskPatentCountries(
  patents: Array<Record<string, unknown>>,
  universities: Array<Record<string, unknown>>,
): Map<string, "uk" | "it"> {
  const out = new Map<string, "uk" | "it">();
  const uniHints: Array<{ needle: string; country: "uk" | "it" }> = [];

  for (const uni of universities) {
    const countryRaw = String(uni.country || "")
      .trim()
      .toLowerCase();
    const country = countryRaw === "it" || countryRaw === "uk" ? countryRaw : null;
    if (!country) continue;
    const name = String(uni.name || "").trim().toLowerCase();
    if (name.length >= 6) uniHints.push({ needle: name, country });
    for (const inv of (uni.inventors as Array<Record<string, unknown>> | undefined) || []) {
      if (!inv || typeof inv !== "object") continue;
      for (const num of (inv.patentNumbers as unknown[]) || []) {
        const key = patentKey(String(num || ""));
        if (key && !out.has(key)) out.set(key, country);
      }
    }
  }

  for (const patent of patents) {
    const key = patentKey(String(patent.number || patent.id || ""));
    if (!key || out.has(key)) continue;
    const owners = (
      Array.isArray(patent.owners) ? patent.owners.map(String) : []
    )
      .join(" ")
      .toLowerCase();
    if (!owners) continue;
    for (const hint of uniHints) {
      if (owners.includes(hint.needle)) {
        out.set(key, hint.country);
        break;
      }
    }
    if (out.has(key)) continue;
    const inferred = inferUkItCountryFromOwners(
      Array.isArray(patent.owners) ? patent.owners.map(String) : [],
    );
    if (inferred) out.set(key, inferred);
  }
  return out;
}

function rowMatchesSpaceCountry(
  row: { country?: string | null; kind?: string },
  country: SpaceCountry | null,
  opts?: { keepUnknown?: boolean },
): boolean {
  if (!country) return true;
  const c = normalizeSpaceCountry(row.country);
  // Untagged rows (often worldwide patents) only when explicitly requested —
  // never treat them as DE and NL and DK at once (that inflated every hub to
  // the same patent count).
  if (!c) return Boolean(opts?.keepUnknown);
  return c === country;
}

function collectSpaceCountries(
  rows: Array<{ country?: string | null }>,
): SpaceCountry[] {
  const seen = new Set<SpaceCountry>();
  for (const row of rows) {
    const c = normalizeSpaceCountry(row.country);
    if (c) seen.add(c);
  }
  const extras = SPACE_COUNTRY_ORDER.filter(
    (c) => seen.has(c) && !(SPACE_COUNTRY_CORE as readonly string[]).includes(c),
  );
  return [...SPACE_COUNTRY_CORE, ...extras];
}

/** Badge counts: only rows that actually carry that country (never untagged patents). */
function countRowsForCountry(
  rows: Array<{ country?: string | null; kind?: string }>,
  country: SpaceCountry | null,
): number {
  if (!country) return rows.length;
  return rows.filter((r) => normalizeSpaceCountry(r.country) === country).length;
}

function SpaceCountryFilterBar({
  it,
  countryFilter,
  availableCountries,
  rows,
  onPick,
  onClear,
}: {
  it: boolean;
  countryFilter: SpaceCountry | null;
  availableCountries: SpaceCountry[];
  /** Combined list rows (start-ups + desk patents + papers) — not chart series. */
  rows: Array<{ country?: string | null; kind?: string }>;
  onPick: (c: SpaceCountry) => void;
  onClear: () => void;
}) {
  const nStartups = rows.filter((r) => r.kind === "startup").length;
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-teal-400/70 bg-teal-50 px-3 py-2 shadow-sm"
      role="toolbar"
      aria-label={it ? "Filtra opportunità per paese" : "Filter opportunities by country"}
    >
      <span className="text-[12px] font-bold uppercase tracking-wide text-teal-950">
        {it ? "Filtra per paese" : "Filter by country"}
      </span>
      <button
        type="button"
        aria-pressed={countryFilter == null}
        className={`rounded-md border px-3 py-1.5 text-[12px] font-bold ${
          countryFilter == null
            ? "border-teal-600 bg-teal-200 text-teal-950 ring-2 ring-teal-500/40"
            : "border-teal-300/80 bg-white text-teal-900 hover:bg-teal-100"
        }`}
        title={
          it
            ? "UK + IT; deal sempre globali. Conteggio = start-up nello spazio."
            : "UK + IT; deals always global. Count = start-ups in this space."
        }
        onClick={onClear}
      >
        {it ? "Tutti" : "All"}
        <span className="ml-1 font-mono text-[11px] font-semibold opacity-80">({nStartups})</span>
      </button>
      {availableCountries.map((c) => {
        const active = countryFilter === c;
        const style = SPACE_COUNTRY_BTN[c];
        const nSu = rows.filter(
          (r) => r.kind === "startup" && normalizeSpaceCountry(r.country) === c,
        ).length;
        return (
          <button
            key={c}
            type="button"
            aria-pressed={active}
            className={`rounded-md border px-3 py-1.5 text-[12px] font-bold ${
              active ? style.on : `${style.off} ${nSu === 0 ? "opacity-50" : ""}`
            }`}
            title={
              it
                ? `Mostra start-up ${c.toUpperCase()} (${nSu})`
                : `Show ${c.toUpperCase()} start-ups (${nSu})`
            }
            onClick={() => onPick(c)}
          >
            {c.toUpperCase()}
            <span className="ml-1 font-mono text-[11px] font-semibold opacity-80">({nSu})</span>
          </button>
        );
      })}
    </div>
  );
}

function ThemeChips({
  title,
  themes,
  it,
  selectedId,
  onPick,
  limit = 12,
  variant = "interest",
  cliffLoeByAreaId,
  cliffLoeByLabel,
  maxLoeUsd = 0,
}: {
  title: string;
  themes: InterestTheme[];
  it: boolean;
  selectedId: string | null;
  onPick?: (theme: InterestTheme) => void;
  limit?: number;
  /** Patent-cliff block uses rose chips and shows LOE $ at risk. */
  variant?: "interest" | "cliff";
  /** Area-id → LOE USD (from cliff block) — drives prolonged/recent intensity. */
  cliffLoeByAreaId?: Map<string, number>;
  cliffLoeByLabel?: Map<string, number>;
  /** Shared max LOE across the three columns (Oncology ceiling). */
  maxLoeUsd?: number;
}) {
  if (!themes.length) {
    return (
      <div>
        <h3 className="m-0 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
          {title}
        </h3>
        <p className="mb-0 mt-1 text-[12px] text-ink-muted">
          {it ? "Nessun tema in questa fascia." : "No themes in this band."}
        </p>
      </div>
    );
  }
  const visible = themes.slice(0, limit);
  const loeByArea = cliffLoeByAreaId || new Map<string, number>();
  const loeByLabel = cliffLoeByLabel || new Map<string, number>();
  const maxCliffLoeUsd =
    maxLoeUsd > 0
      ? maxLoeUsd
      : Math.max(
          0,
          ...visible.map((t) =>
            loeUsdForTheme(t, loeByArea, loeByLabel),
          ),
        );

  return (
    <div>
      <h3 className="m-0 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
        {title}
        <span className="ml-1 font-normal normal-case tracking-normal">({themes.length})</span>
      </h3>
      <ul className="mb-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0">
        {visible.map((t) => {
          const id = themeIdentity(t);
          const selected = selectedId === id;
          const loeUsd = loeUsdForTheme(t, loeByArea, loeByLabel);
          const chipClass =
            t.cliffOnPatentList === false
              ? CLIFF_OFFLIST_CHIP_STYLE
              : interestChipStyleByLoe(t.tag, loeUsd, maxCliffLoeUsd);
          return (
            <li key={`${variant}-${id}`}>
              <button
                type="button"
                aria-pressed={selected}
                className={`rounded-md border px-2 py-1 text-left text-[11px] font-medium ${chipClass} hover:brightness-[0.98] ${selected ? "ring-2 ring-ink/40 ring-offset-1" : ""}`}
                title={
                  t.hotToday
                    ? it
                      ? `🔥 Hot oggi · ${interestTagLabel(t.tag, it)} · ${t.axis} · ${t.focusDeals} deal focus · lift ${t.lift}× · prior ${t.priorDeals}${loeUsd > 0 ? ` · LOE ${fmtCompactUsd(loeUsd)}` : ""}`
                      : `🔥 Hot today · ${interestTagLabel(t.tag, it)} · ${t.axis} · ${t.focusDeals} deals focus · lift ${t.lift}× · prior ${t.priorDeals}${loeUsd > 0 ? ` · LOE ${fmtCompactUsd(loeUsd)}` : ""}`
                    : it
                      ? `${interestTagLabel(t.tag, it)} · ${t.axis} · ${t.focusDeals} deal focus · lift ${t.lift}× · prior ${t.priorDeals}${loeUsd > 0 ? ` · LOE ${fmtCompactUsd(loeUsd)}` : ""}`
                      : `${interestTagLabel(t.tag, it)} · ${t.axis} · ${t.focusDeals} deals focus · lift ${t.lift}× · prior ${t.priorDeals}${loeUsd > 0 ? ` · LOE ${fmtCompactUsd(loeUsd)}` : ""}`
                }
                onClick={() => onPick?.(t)}
              >
                <span className="block leading-tight">
                  {t.hotToday ? (
                    <span className="mr-0.5" aria-hidden>
                      🔥
                    </span>
                  ) : null}
                  {t.label}
                  {t.hotToday ? (
                    <span className="sr-only">{it ? " hot oggi" : " hot today"}</span>
                  ) : null}
                </span>
                <span className="block text-[10px] font-normal opacity-80">
                  {`${t.axis} · ${t.focusDeals} ${it ? "nel focus" : "in focus"}${
                    t.focusValueUsd > 0 ? ` · ${fmtCompactUsd(t.focusValueUsd)}` : ""
                  }${t.lift >= 2 ? ` · ↑${t.lift}×` : ""}${
                    loeUsd > 0 ? ` · LOE ${fmtCompactUsd(loeUsd)}` : ""
                  }`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function InterestMapLegend({ it }: { it: boolean }) {
  return (
    <p className="mb-0 mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px] leading-snug text-ink-muted">
      <span>
        <span className="font-semibold text-emerald-800">
          {interestTagLabel("enduring", it)}
        </span>
        {it
          ? " — interesse persistente (deal prior + ancora nel focus)"
          : " — prolonged interest (prior deals + still in focus)"}
      </span>
      <span>
        <span className="font-semibold text-amber-800">
          {interestTagLabel("surging", it)}
        </span>
        {it
          ? " — in forte aumento (lift ≥2× vs prior)"
          : " — hard acceleration (lift ≥2× vs prior)"}
      </span>
      <span>
        <span className="font-semibold text-sky-800">
          {interestTagLabel("emerging", it)}
        </span>
        {it
          ? " — nuova area (poca storia prior)"
          : " — newly visible (little prior history)"}
      </span>
      <span>
        {it
          ? "Colore ∝ LOE $ · un tema = una lista · 🔥 = hot oggi"
          : "Color ∝ LOE $ · one theme = one list · 🔥 = hot today"}
      </span>
    </p>
  );
}

function openDeepDive(row: MatchedOpportunity) {
  if (row.kind === "startup") {
    requestPlatformDeskFocus({
      screen: "platformStartups",
      id: row.id,
      query: row.name,
      kind: "company",
    });
    return;
  }
  if (row.kind === "patent" || row.kind === "paper") {
    requestPlatformDeskFocus({
      screen: "modalityPlatforms",
      id: row.id,
      query: row.kind === "patent" ? row.relatedPatentNumbers?.[0] || row.name : row.name,
      kind: row.kind,
    });
  }
}

function SpaceMatchList({
  title,
  kind,
  rows,
  it,
  empty,
  spaceLabel,
  countryFilter,
  countryCounts,
  onPickCountry,
  onClearCountry,
}: {
  title: string;
  kind: "startup" | "patent" | "paper";
  rows: MatchedOpportunity[];
  it: boolean;
  empty: string;
  /** Selected interest-map chip label — shown first on each row. */
  spaceLabel: string;
  countryFilter: SpaceCountry | null;
  /** Unfiltered theme rows for this kind — drives per-column country pills. */
  countryCounts: Array<{ country: SpaceCountry; n: number }>;
  onPickCountry: (c: SpaceCountry) => void;
  onClearCountry: () => void;
}) {
  return (
    <div className={`min-w-0 rounded-lg px-2.5 py-2 shadow-sm ${KIND_COLUMN[kind]}`}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h3 className={`m-0 text-[13px] font-semibold ${KIND_TITLE[kind]}`}>
          {title}
          <span className="ml-1.5 text-[11px] font-normal text-ink-muted">({rows.length})</span>
        </h3>
        <div className="flex flex-wrap items-center gap-1" aria-label={it ? "Paese" : "Country"}>
          <button
            type="button"
            aria-pressed={countryFilter == null}
            className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
              countryFilter == null
                ? "border-teal-600 bg-teal-200 text-teal-950"
                : "border-black/15 bg-white text-ink-muted hover:bg-black/[0.04]"
            }`}
            onClick={onClearCountry}
          >
            {it ? "Tutti" : "All"}
          </button>
          {countryCounts.map(({ country: c, n }) => {
            const active = countryFilter === c;
            const style = SPACE_COUNTRY_BTN[c];
            return (
              <button
                key={`${kind}-${c}`}
                type="button"
                aria-pressed={active}
                className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                  active ? style.on : `${style.off} ${n === 0 ? "opacity-45" : ""}`
                }`}
                title={`${c.toUpperCase()} · ${n}`}
                onClick={() => onPickCountry(c)}
              >
                {c.toUpperCase()}
                <span className="ml-0.5 font-mono text-[10px] opacity-80">{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="mb-0 mt-1 text-[12px] text-ink-muted">{empty}</p>
      ) : (
        <ul className="mb-0 mt-2 flex max-h-[min(52vh,520px)] list-none flex-col gap-1.5 overflow-y-auto p-0 pr-1">
          {rows.map((r) => {
            const cc =
              countryBadge(r.country) ||
              (kind === "patent"
                ? countryBadge(inferUkItCountryFromOwners(r.detail ? [r.detail] : []))
                : null);
            const dateLine = eventDateCaption(kind, r.eventDate, it);
            const clinical = kind === "startup" && Boolean(r.clinical);
            return (
              <li
                key={`${r.kind}-${r.id}`}
                className={
                  clinical
                    ? "rounded-md border-2 border-rose-300 bg-rose-100 px-2.5 py-1.5 text-ink shadow-[inset_3px_0_0_0_rgb(244,63,94)]"
                    : "rounded-md border border-black/15 bg-white px-2.5 py-1.5 text-ink"
                }
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${KIND_STYLE[kind]}`}
                    >
                      {kindLabel(kind, it)}
                    </span>
                    {cc ? (
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          clinical
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : cc === "IT"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                              : cc === "UK"
                                ? "border-sky-200 bg-sky-50 text-sky-900"
                                : "border-black/10 bg-black/[0.03] text-ink-muted"
                        }`}
                      >
                        {cc}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="min-w-0 whitespace-normal break-words text-left text-[13px] font-semibold leading-snug text-ink underline-offset-2 hover:underline"
                      onClick={() => openDeepDive(r)}
                      title={it ? "Apri scheda di approfondimento" : "Open deep-dive sheet"}
                    >
                      {r.name}
                    </button>
                  </div>
                  <span className="shrink-0 text-[11px] text-ink-muted">
                    score {r.score}
                    {r.detail ? ` · ${r.detail}` : ""}
                  </span>
                </div>
                {dateLine ? (
                  <p className="mb-0 mt-0.5 text-[11px] tabular-nums text-ink-muted">{dateLine}</p>
                ) : null}
                {kind === "startup" ? (
                  <p className="mb-0 mt-1 flex flex-wrap items-center gap-1.5 text-[11px] leading-snug">
                    <span className="rounded border border-amber-400 bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-950">
                      {it ? "Ultimo round" : "Last round"}:{" "}
                      {r.lastFundingRound?.trim() || "na"}
                    </span>
                    <span className="rounded border border-violet-400 bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-950">
                      {it ? "Market cap / raccolto" : "Market cap / raised"}:{" "}
                      {r.totalRaised?.trim() || "na"}
                    </span>
                  </p>
                ) : null}
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="rounded border border-teal-300/80 bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-950">
                    {spaceLabel}
                  </span>
                  {kind === "startup" ? (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                        clinical
                          ? "border-rose-300/90 bg-rose-50 text-rose-950"
                          : "border-slate-300/90 bg-slate-50 text-slate-800"
                      }`}
                    >
                      {clinical
                        ? it
                          ? "Clinica"
                          : "Clinical"
                        : it
                          ? "Preclinica"
                          : "Preclinical"}
                    </span>
                  ) : null}
                  {/* One momentum tag only (surging > enduring > emerging). */}
                  {r.tags[0] ? (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${TAG_STYLE[r.tags[0]]}`}
                    >
                      {interestTagLabel(r.tags[0], it)}
                    </span>
                  ) : null}
                  {r.matchedThemes
                    .filter((m) => m.label !== spaceLabel)
                    .slice(0, 2)
                    .map((m) => (
                    <span
                      key={`${m.axis}:${m.key}`}
                      className="rounded border border-black/10 bg-black/[0.03] px-1.5 py-0.5 text-[10px] text-ink-muted"
                    >
                      {m.label}
                    </span>
                  ))}
                  <button
                    type="button"
                    className="ml-auto rounded border border-[rgb(var(--accent))]/40 bg-[rgb(var(--accent))]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[rgb(var(--accent))] hover:bg-[rgb(var(--accent))]/15"
                    onClick={() => openDeepDive(r)}
                  >
                    {it ? "Approfondimento →" : "Deep dive →"}
                  </button>
                  {kind === "startup" && (r.relatedPatentNumbers?.length || 0) > 0 ? (
                    <button
                      type="button"
                      className="rounded border border-sky-300/80 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-950 hover:bg-sky-100"
                      title={r.relatedPatentNumbers!.join(" · ")}
                      onClick={() =>
                        requestPlatformDeskFocus({
                          screen: "modalityPlatforms",
                          id: r.relatedPatentNumbers![0],
                          // Space-separated pub numbers → desk search ORs them (see indicationMatchesQuery).
                          query: r.relatedPatentNumbers!.join(" "),
                          kind: "patent",
                        })
                      }
                    >
                      {it
                        ? `Brevetti (${r.relatedPatentNumbers!.length}) →`
                        : `Patents (${r.relatedPatentNumbers!.length}) →`}
                    </button>
                  ) : null}
                  {r.href ? (
                    <a
                      href={r.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded border border-black/10 px-1.5 py-0.5 text-[10px] text-ink-muted hover:bg-black/[0.03]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {it ? "Fonte" : "Source"}
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type SpaceChartRow = {
  year: string;
  deals: number;
  valueM: number;
  papers: number | null;
  patents: number | null;
  startups: number | null;
  /** Clinical maturity M as 0–100 for the chart axis. */
  clinicalMPct: number | null;
};

function fmtUsdM(valueM: number): string {
  if (!Number.isFinite(valueM) || valueM <= 0) return "$0";
  if (valueM >= 1000) {
    const billions = valueM / 1000;
    return `$${billions >= 10 ? billions.toFixed(0) : billions.toFixed(1)}B`;
  }
  if (valueM >= 100) return `$${Math.round(valueM)}M`;
  return `$${valueM >= 10 ? valueM.toFixed(0) : valueM.toFixed(1)}M`;
}

function axisUsdM(valueM: number): string {
  if (!Number.isFinite(valueM) || valueM <= 0) return "0";
  if (valueM >= 1000) return `${(valueM / 1000).toFixed(valueM >= 10000 ? 0 : 1)}B`;
  return valueM >= 100 ? String(Math.round(valueM)) : String(Math.round(valueM * 10) / 10);
}

function peakOf(
  series: SpaceYearPoint[],
  pick: (row: SpaceYearPoint) => number | null,
): { year: number; n: number } | null {
  let best: { year: number; n: number } | null = null;
  for (const row of series) {
    const n = pick(row);
    if (n == null || n <= 0) continue;
    if (!best || n > best.n) best = { year: row.year, n };
  }
  return best;
}

function coveredSpan(
  series: SpaceYearPoint[],
  key: "papers" | "patents" | "startups" | "clinicalM",
): string | null {
  const years = series.filter((row) => row[key] != null).map((row) => row.year);
  if (!years.length) return null;
  return years[0] === years[years.length - 1]
    ? String(years[0])
    : `${years[0]}–${years[years.length - 1]}`;
}

function SpaceYearTooltip({
  active,
  payload,
  it,
}: {
  active?: boolean;
  payload?: Array<{ payload?: SpaceChartRow }>;
  it: boolean;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const missing = it ? "non raccolti" : "not collected";
  return (
    <div className="rounded-md border border-black/10 bg-white px-2.5 py-2 text-[11px] shadow-md">
      <div className="font-semibold text-ink">{row.year}</div>
      <div className="mt-1" style={{ color: CAPITAL_BAR }}>
        {it ? "Capitale" : "Capital"}: {fmtUsdM(row.valueM)}
      </div>
      <div style={{ color: DEAL_BAR }}>
        {it ? "Deal" : "Deals"}: {row.deals}
      </div>
      <div style={{ color: PAPER_LINE }}>
        Paper: {row.papers == null ? missing : row.papers.toLocaleString("en-US")}
      </div>
      <div style={{ color: PATENT_LINE }}>
        {it ? "Brevetti" : "Patents"}:{" "}
        {row.patents == null ? missing : row.patents.toLocaleString("en-US")}
      </div>
      <div style={{ color: STARTUP_LINE }}>
        Start-up: {row.startups == null ? missing : row.startups}
      </div>
      <div style={{ color: CLINICAL_M_LINE }}>
        M (Ph3+4 / Ph1–4):{" "}
        {row.clinicalMPct == null ? missing : `${row.clinicalMPct.toFixed(1)}%`}
      </div>
    </div>
  );
}

function SpaceInterestYearChart({
  theme,
  deals,
  patents,
  papers,
  startups,
  paperCensus,
  patentCensus,
  clinicalCensus,
  countryFilter,
  it,
  loading,
}: {
  theme: InterestTheme;
  deals: VcTractionDeal[];
  patents: DeskPatentLite[];
  papers: DeskPaperLite[];
  startups: Array<{ eventDate?: string | null }>;
  paperCensus: SpaceYearPaperCensus | null;
  patentCensus: SpaceYearPatentCensus | null;
  clinicalCensus: SpaceYearClinicalCensus | null;
  countryFilter: SpaceCountry | null;
  it: boolean;
  loading: boolean;
}) {
  /**
   * Deals + papers + clinical + patent census = keyword/worldwide (no country
   * slice on patents — modality/area bag × year only). Country chip still
   * filters desk start-up / paper lists. Patent Path never falls back to desk.
   */
  const usePaperCensus = !countryFilter;
  const censusPaperByYear = usePaperCensus
    ? pickCensusSpaceSeries(paperCensus?.spaces, theme)
    : null;
  const censusPatentByYear = pickCensusSpaceSeries(patentCensus?.spaces, theme);
  const usePatentCensus = Boolean(censusPatentByYear);
  const patentCensusSource = String(patentCensus?.source || "").toLowerCase();
  const patentCensusLabel =
    patentCensusSource.includes("epo") || patentCensusSource.includes("ops")
      ? it
        ? "EPO OPS · pubblicazioni × anno"
        : "EPO OPS · publications × year"
      : patentCensusSource.includes("google")
        ? it
          ? "Google Patents · keyword × anno"
          : "Google Patents · keyword × year"
        : it
          ? "census brevetti × anno"
          : "patent census × year";
  const censusClinicalByYear = pickCensusSpaceSeries(clinicalCensus?.spaces, theme);
  const series = useMemo(
    () =>
      buildSpaceInterestYearSeries({
        theme,
        deals,
        patents,
        papers,
        startups,
        censusPaperByYear,
        censusPaperYearFrom: usePaperCensus ? paperCensus?.yearFrom ?? null : null,
        censusPaperYearTo: usePaperCensus ? paperCensus?.yearTo ?? null : null,
        censusPatentByYear,
        censusPatentYearFrom: usePatentCensus ? patentCensus?.yearFrom ?? null : null,
        censusPatentYearTo: usePatentCensus ? patentCensus?.yearTo ?? null : null,
        censusPatentCountry: "global",
        censusClinicalByYear,
        censusClinicalYearFrom: clinicalCensus?.yearFrom ?? null,
        censusClinicalYearTo: clinicalCensus?.yearTo ?? null,
      }),
    [
      theme,
      deals,
      patents,
      papers,
      startups,
      censusPaperByYear,
      usePaperCensus,
      paperCensus?.yearFrom,
      paperCensus?.yearTo,
      censusPatentByYear,
      usePatentCensus,
      patentCensus?.yearFrom,
      patentCensus?.yearTo,
      censusClinicalByYear,
      clinicalCensus?.yearFrom,
      clinicalCensus?.yearTo,
    ],
  );
  const rows = useMemo<SpaceChartRow[]>(
    () =>
      series.map((row) => ({
        year: String(row.year),
        deals: row.deals,
        valueM: Math.round((row.valueUsd / 1e6) * 10) / 10,
        papers: row.papers,
        patents: row.patents,
        startups: row.startups,
        clinicalMPct:
          row.clinicalM == null ? null : Math.round(row.clinicalM * 1000) / 10,
      })),
    [series],
  );
  const endYear = series[series.length - 1]?.year ?? new Date().getFullYear();
  const paperSpan = coveredSpan(series, "papers");
  const patentSpan = coveredSpan(series, "patents");
  const startupSpan = coveredSpan(series, "startups");
  const clinicalSpan = coveredSpan(series, "clinicalM");
  const capitalPeak = peakOf(series, (row) => (row.valueUsd > 0 ? row.valueUsd : null));
  const dealPeak = peakOf(series, (row) => (row.deals > 0 ? row.deals : null));
  const paperPeak = peakOf(series, (row) => row.papers);
  const patentPeak = peakOf(series, (row) => row.patents);
  const startupPeak = peakOf(series, (row) => row.startups);
  const clinicalPeak = peakOf(series, (row) =>
    row.clinicalM == null ? null : row.clinicalM * 100,
  );
  const hasPapers = paperSpan != null;
  const usingPatentCensus = Boolean(censusPatentByYear);
  const usingClinicalCensus = Boolean(censusClinicalByYear);

  const peaks = [
    capitalPeak
      ? `${it ? "Picco capitale" : "Capital peak"} ${capitalPeak.year} · ${fmtCompactUsd(capitalPeak.n)}`
      : null,
    dealPeak ? `${it ? "Picco deal" : "Deal peak"} ${dealPeak.year} · ${dealPeak.n}` : null,
    paperPeak ? `Paper ${paperPeak.year} · ${paperPeak.n}` : null,
    usingPatentCensus
      ? patentPeak
        ? `${it ? "Brevetti" : "Patents"} ${patentPeak.year} · ${patentPeak.n}`
        : `${it ? "Brevetti" : "Patents"} —`
      : `${it ? "Brevetti" : "Patents"} —`,
    startupPeak
      ? `Start-up ${startupPeak.year} · ${startupPeak.n}`
      : null,
    clinicalPeak
      ? `M ${clinicalPeak.year} · ${clinicalPeak.n.toFixed(1)}%`
      : null,
  ].filter(Boolean);

  return (
    <div className="rounded-lg border border-black/10 bg-white px-3 py-3 shadow-sm">
      <h3 className="m-0 text-[13px] font-semibold text-ink">
        {it
          ? `Andamento · ${theme.label} · 2019–${endYear}`
          : `Path · ${theme.label} · 2019–${endYear}`}
      </h3>
      <p className="mb-0 mt-0.5 text-[11px] text-ink-muted">
        {it
          ? "Deal e capitale = globali. Paper = OpenAlex worldwide. Brevetti sul grafico = census keyword mondiale (EPO OPS) · title/abstract × anno — non la search Google Patents del browser. Liste sotto = solo desk UK/IT. M = CT.gov."
          : "Deals and capital = global. Papers = OpenAlex worldwide. Chart patents = worldwide keyword census (EPO OPS) · title/abstract × year — not a browser Google Patents search. Lists below = UK/IT desk only. M = CT.gov."}
      </p>
      {!usingPatentCensus ? (
        <div className="mt-1 rounded-md border border-amber-300/70 bg-amber-50 px-2 py-1 text-[11px] text-amber-950">
          <p className="mb-0">
            {it
              ? "Census brevetti non disponibile — linea Patents nascosta (niente fallback sul desk)."
              : "Patent census not available — Patents line hidden (no desk fallback)."}
          </p>
          <p className="mb-0 mt-0.5 font-mono text-[10px] text-amber-900/80">
            UK n/a · IT n/a · US n/a · global n/a
          </p>
        </div>
      ) : (
        <p className="mb-0 mt-1 text-[11px] text-ink-muted">
          {it ? "Filings brevetti mondiali" : "Patent filings worldwide"}
          {" · "}
          {patentCensusLabel}
          {patentCensus?.unit ? ` · ${patentCensus.unit}` : ""}
          {patentCensus?.date_basis || patentCensus?.fields
            ? ` · ${[patentCensus.date_basis, patentCensus.fields].filter(Boolean).join(" · ")}`
            : ""}
          {(() => {
            const keys = themeCensusKeys(theme);
            const q =
              keys.map((k) => patentCensus?.queries?.[k] || patentCensus?.searches?.[k]).find(Boolean) ||
              null;
            if (!q) return null;
            const href = `https://worldwide.espacenet.com/patent/search?q=${encodeURIComponent(String(q))}`;
            return (
              <>
                {" · "}
                <a
                  className="font-medium text-sky-800 underline-offset-2 hover:underline"
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  title={String(q)}
                >
                  {it ? "Apri ricerca equivalente (Espacenet)" : "Open equivalent search (Espacenet)"}
                </a>
              </>
            );
          })()}
        </p>
      )}
      <p className="mb-0 mt-1 text-[11px] text-ink-muted">
        {loading && !hasPapers && !usingPatentCensus && !usingClinicalCensus
          ? it
            ? "Carico paper, brevetti e M clinico…"
            : "Loading papers, patents and clinical M…"
          : it
            ? `Paper ${paperSpan || "non nel corpus"}${censusPaperByYear ? ` (${paperCensus?.scope === "worldwide" || !paperCensus?.scope ? "OpenAlex worldwide" : paperCensus.scope})` : countryFilter ? ` (${countryFilter.toUpperCase()} desk)` : ""} · brevetti ${usingPatentCensus ? `${patentSpan || "—"} (${patentCensusLabel})` : "n/a"} · start-up ${startupSpan || "senza data incorp."}${countryFilter ? ` · ${countryFilter.toUpperCase()}` : " · tutti i paesi desk"} · M ${clinicalSpan || "non nel corpus"}${usingClinicalCensus ? " (CT.gov)" : ""}.`
            : `Papers ${paperSpan || "not in the corpus"}${censusPaperByYear ? ` (${paperCensus?.scope === "worldwide" || !paperCensus?.scope ? "OpenAlex worldwide" : paperCensus.scope})` : countryFilter ? ` (${countryFilter.toUpperCase()} desk)` : ""} · patents ${usingPatentCensus ? `${patentSpan || "—"} (${patentCensusLabel})` : "n/a"} · start-ups ${startupSpan || "no incorp. date"}${countryFilter ? ` · ${countryFilter.toUpperCase()}` : " · all desk countries"} · M ${clinicalSpan || "not in the corpus"}${usingClinicalCensus ? " (CT.gov)" : ""}.`}
      </p>
      {peaks.length ? (
        <p className="mb-0 mt-1 text-[11px] font-medium text-ink">{peaks.join(" · ")}</p>
      ) : null}
      <p className="mb-0 mt-1 text-[10px] text-ink-muted">
        {it
          ? "Linea Start-up = incorporazioni per anno (solo desk con data incorp.)."
          : "Start-up line = incorporations by year (desk rows with an incorp. date only)."}
      </p>
      <div className="mt-2 h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 12, right: 8, left: 0, bottom: 4 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid stroke="rgba(15,23,42,0.08)" vertical={false} />
            <XAxis
              dataKey="year"
              tick={{ fontSize: 10, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              interval={0}
              angle={-30}
              textAnchor="end"
              height={42}
            />
            <YAxis
              yAxisId="usd"
              tick={{ fontSize: 10, fill: CAPITAL_BAR }}
              axisLine={false}
              tickLine={false}
              width={40}
              tickFormatter={axisUsdM}
            />
            <YAxis
              yAxisId="counts"
              orientation="right"
              allowDecimals={false}
              /* Deals + start-ups only — patents use a separate axis so desk
                 start-ups (single digits) are not crushed by EPO counts (~1k+). */
              domain={[0, (dataMax: number) => Math.max(8, Math.ceil((Number(dataMax) || 0) * 1.15))]}
              tickCount={5}
              tick={{ fontSize: 10, fill: "#475569" }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <YAxis yAxisId="lit" hide />
            <YAxis yAxisId="patent" hide domain={[0, (dataMax: number) => Math.max(50, Number(dataMax) || 0)]} />
            <YAxis yAxisId="maturity" domain={[0, 100]} hide />
            <Tooltip content={<SpaceYearTooltip it={it} />} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar
              yAxisId="usd"
              dataKey="valueM"
              name={it ? "Capitale $M" : "Capital $M"}
              fill={CAPITAL_BAR}
              maxBarSize={16}
              radius={[2, 2, 0, 0]}
            />
            <Bar
              yAxisId="counts"
              dataKey="deals"
              name={it ? "N. deal" : "Deals"}
              fill={DEAL_BAR}
              maxBarSize={16}
              radius={[2, 2, 0, 0]}
            />
            {hasPapers ? (
              <Line
                yAxisId="lit"
                type="monotone"
                dataKey="papers"
                name={censusPaperByYear ? (it ? "Paper OpenAlex" : "OpenAlex papers") : "Paper"}
                stroke={PAPER_LINE}
                strokeWidth={2.25}
                dot={{ r: 3, fill: PAPER_LINE }}
                connectNulls={false}
              />
            ) : null}
            {usingPatentCensus ? (
              <Line
                yAxisId="patent"
                type="monotone"
                dataKey="patents"
                name={
                  it
                    ? patentCensusSource.includes("epo") || patentCensusSource.includes("ops")
                      ? "Brevetti (EPO OPS)"
                      : "Brevetti (census)"
                    : patentCensusSource.includes("epo") || patentCensusSource.includes("ops")
                      ? "Patents (EPO OPS)"
                      : "Patents (census)"
                }
                stroke={PATENT_LINE}
                strokeWidth={2.25}
                strokeDasharray="5 3"
                dot={{ r: 3, fill: PATENT_LINE }}
                connectNulls={false}
              />
            ) : null}
            <Line
              yAxisId="counts"
              type="monotone"
              dataKey="startups"
              name="Start-up"
              stroke={STARTUP_LINE}
              strokeWidth={2.25}
              strokeDasharray="2 3"
              dot={{ r: 3.5, fill: STARTUP_LINE, stroke: STARTUP_LINE }}
              connectNulls={false}
            />
            <Line
              yAxisId="maturity"
              type="monotone"
              dataKey="clinicalMPct"
              name={it ? "M clinico %" : "Clinical M %"}
              stroke={CLINICAL_M_LINE}
              strokeWidth={2.25}
              dot={{ r: 3, fill: CLINICAL_M_LINE }}
              connectNulls={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function VcTractionInterestPanel({
  deals,
  it,
  focusYear,
  selectedTheme,
  onSelectTheme,
}: {
  deals: VcTractionDeal[];
  it: boolean;
  focusYear: number;
  selectedTheme: InterestTheme | null;
  onSelectTheme: (theme: InterestTheme | null) => void;
}) {
  const [companies, setCompanies] = useState<PlatformCompany[]>([]);
  const [patents, setPatents] = useState<
    Array<{
      id?: string;
      number?: string;
      title?: string;
      short?: { en?: string; it?: string } | null;
      href?: string | null;
      families?: string[];
      modalities?: string[];
      indication?: { en?: string; it?: string } | string | null;
      technology?: { en?: string; it?: string } | string | null;
      valueProposition?: { en?: string; it?: string } | string | null;
      note?: { en?: string; it?: string } | string | null;
      claims?: string | null;
      owners?: string[];
      country?: string | null;
      year?: number | null;
      filingYear?: number | null;
    }>
  >([]);
  const [papers, setPapers] = useState<
    Array<{
      id?: string;
      title?: string;
      href?: string | null;
      note?: { en?: string; it?: string } | null;
      abstract?: string | null;
      venue?: string | null;
      country?: string | null;
      publishedDate?: string | null;
      year?: number | null;
    }>
  >([]);
  const [paperCensus, setPaperCensus] = useState<SpaceYearPaperCensus | null>(null);
  const [patentCensus, setPatentCensus] = useState<SpaceYearPatentCensus | null>(null);
  const [clinicalCensus, setClinicalCensus] = useState<SpaceYearClinicalCensus | null>(null);
  const [loadingOpp, setLoadingOpp] = useState(false);
  const [oppError, setOppError] = useState<string | null>(null);
  /** Optional IT / UK filter on space lists (toggle off by re-clicking). */
  const [countryFilter, setCountryFilter] = useState<SpaceCountry | null>(null);

  const interest = useMemo(
    () =>
      buildTractionInterestMap(deals, {
        focusYear,
        priorYears: [focusYear - 3, focusYear - 2, focusYear - 1],
        it,
      }),
    [deals, focusYear, it],
  );

  /** Shared LOE scale for chip intensity (from patent-cliff LOE $). */
  const { cliffLoeByAreaId, cliffLoeByLabel, maxCliffLoeUsd } = useMemo(() => {
    const byArea = new Map<string, number>();
    const byLabel = new Map<string, number>();
    let maxUsd = 0;
    for (const t of interest.cliffAreas) {
      const usd = t.cliffRiskUsd && t.cliffRiskUsd > 0 ? t.cliffRiskUsd : 0;
      if (usd > maxUsd) maxUsd = usd;
      if (usd <= 0) continue;
      const areaId = umbrellaAreaIdForTheme(t);
      if (areaId) byArea.set(areaId, usd);
      byLabel.set(normLoeLabel(t.label), usd);
      byLabel.set(normLoeLabel(t.key), usd);
    }
    return {
      cliffLoeByAreaId: byArea,
      cliffLoeByLabel: byLabel,
      maxCliffLoeUsd: maxUsd,
    };
  }, [interest.cliffAreas]);

  /** Enduring / Surging / Emerging — cliff folded in, no duplicate identities. */
  const bands = useMemo(() => uniqueInterestBands(interest), [interest]);

  const selectedId = selectedTheme ? themeIdentity(selectedTheme) : null;

  const startupMatchesRaw = useMemo(
    () => matchStartupsToInterest(companies, interest, { limit: 500 }),
    [companies, interest],
  );

  const patentMatchesAll = useMemo(
    () => matchPatentsToInterest(patents, interest, { limit: 400 }),
    [patents, interest],
  );

  const paperMatchesAll = useMemo(
    () => matchPapersToInterest(papers, interest, { limit: 300 }),
    [papers, interest],
  );

  /**
   * Only trust ``company.patentNumbers`` from the desk. Do not invent links by
   * substring-matching name tokens into patent owners — e.g. "BRIDGE" hits
   * every "Cam**bridge** Enterprise" filing and shows a fake Patents (6).
   */
  const themeStartupsAll = useMemo(() => {
    if (!selectedTheme) return [];
    return startupMatchesRaw.filter((r) => matchBelongsToTheme(r, selectedTheme));
  }, [startupMatchesRaw, selectedTheme]);

  const themePatentsAll = useMemo(() => {
    if (!selectedTheme) return [];
    return patentMatchesAll.filter((r) => matchBelongsToTheme(r, selectedTheme));
  }, [patentMatchesAll, selectedTheme]);

  const themePapersAll = useMemo(() => {
    if (!selectedTheme) return [];
    return paperMatchesAll.filter((r) => matchBelongsToTheme(r, selectedTheme));
  }, [paperMatchesAll, selectedTheme]);

  /** List columns under the chart — UK + IT desk only. */
  const themeStartups = useMemo(
    () => themeStartupsAll.filter((r) => isPathListCountry(r.country)),
    [themeStartupsAll],
  );

  const themePatents = useMemo(() => {
    // Re-attach UK/IT from owner detail when the desk row omitted country.
    return themePatentsAll
      .map((r) => {
        if (normalizeSpaceCountry(r.country)) return r;
        const inferred = inferUkItCountryFromOwners(r.detail ? [r.detail] : []);
        return inferred ? { ...r, country: inferred } : r;
      })
      .filter((r) => isPathListCountry(r.country));
  }, [themePatentsAll]);

  const themePapers = useMemo(
    () => themePapersAll.filter((r) => isPathListCountry(r.country)),
    [themePapersAll],
  );

  /** Full geo hubs for the chart filter bars (always UK/US/IT/FR/DE/NL/DK + extras). */
  const availableCountries = useMemo(
    () => collectSpaceCountries([...themeStartupsAll, ...themePatentsAll, ...themePapersAll]),
    [themeStartupsAll, themePatentsAll, themePapersAll],
  );

  /** List column pills — UK / IT only. */
  const listCountries = useMemo(
    () => availableCountries.filter((c) => PATH_LIST_COUNTRIES.has(c)),
    [availableCountries],
  );

  useEffect(() => {
    if (countryFilter && !availableCountries.includes(countryFilter)) {
      setCountryFilter(null);
    }
  }, [availableCountries, countryFilter]);

  /** Chart start-up series — all desk countries, then optional country chip. */
  const chartStartups = useMemo(
    () => themeStartupsAll.filter((r) => rowMatchesSpaceCountry(r, countryFilter)),
    [themeStartupsAll, countryFilter],
  );

  /** List filter: only apply when the chip is UK/IT; US/FR/… leave UK/IT lists intact. */
  const listCountryFilter =
    countryFilter && PATH_LIST_COUNTRIES.has(countryFilter) ? countryFilter : null;

  /** Clinical-stage first, then score — light-pink cards stay easy to spot. */
  const spaceStartups = useMemo(() => {
    const rows = themeStartups.filter((r) => rowMatchesSpaceCountry(r, listCountryFilter));
    return [...rows].sort((a, b) => {
      const ac = a.clinical ? 1 : 0;
      const bc = b.clinical ? 1 : 0;
      if (ac !== bc) return bc - ac;
      return b.score - a.score || a.name.localeCompare(b.name);
    });
  }, [themeStartups, listCountryFilter]);
  // Strict country match — never keep untagged patents when IT/UK is selected.
  const spacePatents = useMemo(
    () => themePatents.filter((r) => rowMatchesSpaceCountry(r, listCountryFilter)),
    [themePatents, listCountryFilter],
  );
  const spacePapers = useMemo(
    () => themePapers.filter((r) => rowMatchesSpaceCountry(r, listCountryFilter)),
    [themePapers, listCountryFilter],
  );

  const pickCountry = (c: SpaceCountry | null) => {
    setCountryFilter((prev) => (prev === c ? null : c));
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingOpp(true);
    setOppError(null);
    void (async () => {
      try {
        const [desk, paperDirect, patentDirect, clinDirect] = await Promise.all([
          fetchPlatformsDesk({
            include:
              "companies,patents,papers,universities,spaceYearPaperCensus,spaceYearPatentCensus,spaceYearClinicalCensus",
            timeoutMs: 90_000,
          }),
          fetchSpaceYearPaperCensus().catch(() => null),
          fetchSpaceYearPatentCensus().catch(() => null),
          fetchSpaceYearClinicalCensus().catch(() => null),
        ]);
        if (cancelled) return;
        setCompanies((desk?.companies || []) as PlatformCompany[]);
        const paperDesk = desk?.spaceYearPaperCensus || null;
        const patentDesk = desk?.spaceYearPatentCensus || null;
        setPaperCensus(
          paperDirect?.spaces && Object.keys(paperDirect.spaces).length
            ? paperDirect
            : paperDesk,
        );
        setPatentCensus(
          patentDirect?.spaces && Object.keys(patentDirect.spaces).length
            ? patentDirect
            : patentDesk,
        );
        const clinDesk = desk?.spaceYearClinicalCensus || null;
        const clin =
          clinDirect?.spaces && Object.keys(clinDirect.spaces).length
            ? clinDirect
            : clinDesk;
        setClinicalCensus(clin);
        const deskPatents = (desk?.patents || []) as Array<Record<string, unknown>>;
        const deskUnis = (desk?.universities || []) as Array<Record<string, unknown>>;
        const patentCountries = resolveDeskPatentCountries(deskPatents, deskUnis);
        setPatents(
          deskPatents.map((p, i) => {
            const number = p.number != null ? String(p.number) : undefined;
            const key = patentKey(number || String(p.id || ""));
            const fromDesk = p.country != null ? String(p.country) : null;
            const resolved = fromDesk || (key ? patentCountries.get(key) || null : null);
            return {
              id: String(p.number || p.id || `patent-${i}`),
              number,
              title: p.title != null ? String(p.title) : undefined,
              short: (p.short as { en?: string; it?: string } | null) || null,
              href: p.href != null ? String(p.href) : null,
              families: Array.isArray(p.families) ? p.families.map(String) : [],
              modalities: Array.isArray(p.modalities) ? p.modalities.map(String) : [],
              indication: (p.indication as { en?: string; it?: string } | string | null) || null,
              technology: (p.technology as { en?: string; it?: string } | string | null) || null,
              valueProposition:
                (p.valueProposition as { en?: string; it?: string } | string | null) || null,
              note: (p.note as { en?: string; it?: string } | string | null) || null,
              claims: p.claims != null ? String(p.claims) : null,
              owners: Array.isArray(p.owners) ? p.owners.map(String) : [],
              country: resolved,
              year: typeof p.year === "number" ? p.year : p.year != null ? Number(p.year) : null,
              filingYear:
                typeof p.filingYear === "number"
                  ? p.filingYear
                  : p.filingYear != null
                    ? Number(p.filingYear)
                    : null,
            };
          }),
        );
        setPapers(
          ((desk?.papers || []) as Array<Record<string, unknown>>).map((p, i) => ({
            id: String(p.href || p.id || `paper-${i}`),
            title: p.title != null ? String(p.title) : undefined,
            href: p.href != null ? String(p.href) : null,
            note: (p.note as { en?: string; it?: string } | null) || null,
            abstract: p.abstract != null ? String(p.abstract) : null,
            venue: p.venue != null ? String(p.venue) : null,
            country: p.country != null ? String(p.country) : null,
            publishedDate: p.publishedDate != null ? String(p.publishedDate) : null,
            year: typeof p.year === "number" ? p.year : p.year != null ? Number(p.year) : null,
          })),
        );
      } catch (exc) {
        if (!cancelled) {
          setOppError(exc instanceof Error ? exc.message : String(exc));
        }
      } finally {
        if (!cancelled) setLoadingOpp(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const pick = (theme: InterestTheme) => {
    if (selectedTheme && themeIdentity(selectedTheme) === themeIdentity(theme)) {
      onSelectTheme(null);
      return;
    }
    onSelectTheme(theme);
  };

  return (
    <section className="rounded-xl border border-teal-200/80 bg-gradient-to-b from-teal-50/70 to-white px-3 py-3 shadow-sm sm:px-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-ink">
            {it ? "Mappa interesse BD" : "BD interest map"}
          </h2>
          <p className="mb-0 mt-0.5 max-w-[92ch] text-[12px] text-ink-muted">
            {it
              ? `Clicca uno spazio (es. Peptide): compare l’andamento 2019–oggi, capitale e numero di deal insieme a paper e brevetti, poi le liste. I grafici sotto seguono lo stesso filtro. (${interest.priorYears.join("–")} → ${focusYear})`
              : `Click a space (e.g. Peptide): the 2019–today path opens, deal capital and count with papers and patents, then the lists. Charts below follow the same filter. (${interest.priorYears.join("–")} → ${focusYear})`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={`rounded-md border px-2 py-1 font-medium ${TAG_STYLE.enduring}`}>
            {bands.enduring.length} {interestTagLabel("enduring", it)}
          </span>
          <span className={`rounded-md border px-2 py-1 font-medium ${TAG_STYLE.surging}`}>
            {bands.surging.length} {interestTagLabel("surging", it)}
          </span>
          <span className={`rounded-md border px-2 py-1 font-medium ${TAG_STYLE.emerging}`}>
            {bands.emerging.length} {interestTagLabel("emerging", it)}
          </span>
          {selectedTheme ? (
            <button
              type="button"
              className="rounded-md border border-black/15 bg-white px-2 py-1 font-medium text-ink hover:bg-black/[0.03]"
              onClick={() => onSelectTheme(null)}
            >
              {it ? "Chiudi spazio" : "Close space"}
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <ThemeChips
          title={interestTagLabel("enduring", it)}
          themes={bands.enduring}
          it={it}
          selectedId={selectedId}
          onPick={pick}
          limit={20}
          cliffLoeByAreaId={cliffLoeByAreaId}
          cliffLoeByLabel={cliffLoeByLabel}
          maxLoeUsd={maxCliffLoeUsd}
        />
        <ThemeChips
          title={interestTagLabel("surging", it)}
          themes={bands.surging}
          it={it}
          selectedId={selectedId}
          onPick={pick}
          limit={20}
          cliffLoeByAreaId={cliffLoeByAreaId}
          cliffLoeByLabel={cliffLoeByLabel}
          maxLoeUsd={maxCliffLoeUsd}
        />
        <ThemeChips
          title={interestTagLabel("emerging", it)}
          themes={bands.emerging}
          it={it}
          selectedId={selectedId}
          onPick={pick}
          limit={20}
          cliffLoeByAreaId={cliffLoeByAreaId}
          cliffLoeByLabel={cliffLoeByLabel}
          maxLoeUsd={maxCliffLoeUsd}
        />
      </div>
      <InterestMapLegend it={it} />

      {!selectedTheme ? (
        <p className="mb-0 mt-4 rounded-md border border-dashed border-teal-300/80 bg-white/70 px-3 py-3 text-[13px] text-ink-muted">
          {it
            ? "Nessuna lista aperta. Clicca un box sopra (Enduring, Surging o Emerging) per vedere l’andamento dello spazio e le liste di start-up, brevetti e paper."
            : "No list open. Click a box above (Enduring, Surging, or Emerging) to see that space’s path and its start-ups, patents and papers."}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="mb-0 text-[12px] font-medium text-ink">
              {it ? "Spazio selezionato:" : "Selected space:"}{" "}
              <span
                className={`rounded border px-1.5 py-0.5 ${
                  selectedTheme.cliffOnPatentList === false
                    ? CLIFF_OFFLIST_CHIP_STYLE
                    : interestChipStyleByLoe(
                        selectedTheme.tag,
                        loeUsdForTheme(
                          selectedTheme,
                          cliffLoeByAreaId,
                          cliffLoeByLabel,
                        ),
                        maxCliffLoeUsd,
                      )
                }`}
              >
                {selectedTheme.label}
              </span>
              <span className="ml-2 font-normal text-ink-muted">
                {it
                  ? `${spaceStartups.length} start-up · ${spacePatents.length} brevetti desk · ${spacePapers.length} paper · census ${
                      patentCensus?.spaces && pickCensusSpaceSeries(patentCensus.spaces, selectedTheme)
                        ? "ok"
                        : "n/a"
                    }`
                  : `${spaceStartups.length} start-ups · ${spacePatents.length} desk patents · ${spacePapers.length} papers · census ${
                      patentCensus?.spaces && pickCensusSpaceSeries(patentCensus.spaces, selectedTheme)
                        ? "ok"
                        : "n/a"
                    }`}
                {countryFilter
                  ? ` · ${countryFilter.toUpperCase()}`
                  : it
                    ? " · tutti i paesi · deal globali"
                    : " · all countries · global deals"}
              </span>
            </p>
          </div>
          <SpaceCountryFilterBar
            it={it}
            countryFilter={countryFilter}
            availableCountries={availableCountries}
            rows={[...themePatentsAll, ...themePapersAll, ...themeStartupsAll]}
            onPick={pickCountry}
            onClear={() => setCountryFilter(null)}
          />
          <SpaceInterestYearChart
            theme={selectedTheme}
            deals={deals}
            patents={patents.filter((p) => rowMatchesSpaceCountry(p, countryFilter))}
            papers={papers.filter((p) => rowMatchesSpaceCountry(p, countryFilter))}
            startups={chartStartups}
            paperCensus={paperCensus}
            patentCensus={patentCensus}
            clinicalCensus={clinicalCensus}
            countryFilter={countryFilter}
            it={it}
            loading={loadingOpp}
          />
          <div className="grid gap-3 lg:grid-cols-3">
            <SpaceMatchList
              kind="patent"
              title={
                it
                  ? `Brevetti desk UK/IT (${spacePatents.length})`
                  : `UK/IT desk patents (${spacePatents.length})`
              }
              rows={spacePatents}
              it={it}
              spaceLabel={selectedTheme.label}
              countryFilter={listCountryFilter}
              countryCounts={(["uk", "it"] as SpaceCountry[]).map((c) => ({
                country: c,
                n: countRowsForCountry(themePatentsAll, c),
              }))}
              onPickCountry={pickCountry}
              onClearCountry={() => setCountryFilter(null)}
              empty={
                loadingOpp
                  ? it
                    ? "Carico brevetti desk…"
                    : "Loading desk patents…"
                  : listCountryFilter
                    ? it
                      ? `Nessun brevetto desk ${listCountryFilter.toUpperCase()} in questo spazio.`
                      : `No ${listCountryFilter.toUpperCase()} desk patent in this space.`
                    : it
                      ? "Nessun brevetto desk in questo spazio (il grafico usa il census EPO, non questa lista)."
                      : "No desk patent in this space (the chart uses the EPO census, not this list)."
              }
            />
            <SpaceMatchList
              kind="paper"
              title="Paper"
              rows={spacePapers}
              it={it}
              spaceLabel={selectedTheme.label}
              countryFilter={listCountryFilter}
              countryCounts={listCountries.map((c) => ({
                country: c,
                n: countRowsForCountry(themePapers, c),
              }))}
              onPickCountry={pickCountry}
              onClearCountry={() => setCountryFilter(null)}
              empty={
                loadingOpp
                  ? it
                    ? "Carico paper…"
                    : "Loading papers…"
                  : listCountryFilter
                    ? it
                      ? `Nessun paper ${listCountryFilter.toUpperCase()} in questo spazio.`
                      : `No ${listCountryFilter.toUpperCase()} paper in this space.`
                    : it
                      ? "Nessun paper in questo spazio."
                      : "No paper in this space."
              }
            />
            <SpaceMatchList
              kind="startup"
              title={it ? "Start-up" : "Start-ups"}
              rows={spaceStartups}
              it={it}
              spaceLabel={selectedTheme.label}
              countryFilter={listCountryFilter}
              countryCounts={listCountries.map((c) => ({
                country: c,
                n: countRowsForCountry(themeStartups, c),
              }))}
              onPickCountry={pickCountry}
              onClearCountry={() => setCountryFilter(null)}
              empty={
                loadingOpp
                  ? it
                    ? "Carico start-up…"
                    : "Loading start-ups…"
                  : listCountryFilter
                    ? it
                      ? `Nessuna start-up ${listCountryFilter.toUpperCase()} in questo spazio.`
                      : `No ${listCountryFilter.toUpperCase()} start-up in this space.`
                    : it
                      ? "Nessuna start-up in questo spazio."
                      : "No start-up in this space."
              }
            />
          </div>
        </div>
      )}
      {oppError ? (
        <p className="mb-0 mt-2 text-[12px] text-rose-800">
          {it ? "Match desk:" : "Desk match:"} {oppError}
        </p>
      ) : null}
    </section>
  );
}
