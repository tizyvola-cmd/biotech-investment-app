/**
 * VC desk — technology platforms and composition of matter for new products
 * at UK and Italian institutes (numbered patent and/or keyword paper ≤2y).
 * Two sessions on one page: Platforms (delivery families) then Modalities
 * (composition of matter). Each has its own pie + IT/UK maps, then
 * university → researchers → deep dive.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { DeskPageScroll } from "./DeskPageScroll";
import { TargetCoverageCountryMap } from "./IndicationLoeDesk";
import { PlatformsNewHitsModal } from "./PlatformsNewHitsModal";
import { SessionOpeningList, type SessionOpeningRow } from "./SessionOpeningList";
import { IndicationAreaSession, type IndicationDeskItem } from "./IndicationAreaSession";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import {
  ackPlatformsNewHits,
  fetchPlatformsDesk,
  type PlatformsNewHit,
} from "../api/supernova";
import {
  claimBiweeklyAutoOpen,
  noticeFromHits,
  readBiweeklyNotice,
  writeBiweeklyNotice,
  type BiweeklyNotice,
} from "../sheet/platformsBiweeklyNotice";
import {
  clearModalityPlatformFocus,
  peekModalityPlatformFocus,
} from "../sheet/modalityPlatformFocus";
import { cliffRiskForArea, formatCliffRiskBn } from "../sheet/sessionCliffRisk";
import {
  STARTUP_ACTIVITY_LABEL,
  STARTUP_ACTIVITY_ORDER,
  STARTUP_AREA_LABEL,
  STARTUP_AREA_PIE_LABEL,
  STARTUP_FORTNIGHT_DAYS,
  STARTUP_MODALITY_LABEL,
  STARTUP_MODALITY_ORDER,
  classifyActivityFromText,
  classifyAreaFromText,
  emptyActivityCounts,
  indicationAreaBucket,
  isPlatformTechnologyText,
  incorporatedWithinDays,
  type StartupActivityKind,
  type StartupModalityId,
} from "../sheet/platformStartupVerticals";
import {
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_ORDER,
  PLATFORM_FAMILY_SHORT,
  PLATFORM_MODALITY_COLOR,
  PLATFORM_MODALITY_ORDER,
  PLATFORM_MODALITY_SHORT,
  PLATFORM_PATENT_ASOF,
  PLATFORM_UNIVERSITIES,
  PLATFORM_PROFILE_ASOF,
  applyPlatformsDeskOverlay,
  deskPeopleForFamily,
  modalitiesOfPaper,
  modalitiesOfPatent,
  modalitiesOfText,
  patentByNumber,
  patentInWindow,
  profileForInventor,
  spinoffsForPatent,
  type PlatformFamilyId,
  type PlatformInventorRow,
  type PlatformModalityId,
  type PlatformPaper,
  type PlatformPatent,
  type PlatformUniversity,
} from "../sheet/modalityPlatformPatentScreen";

function textOf(value: { en: string; it: string } | undefined, lang: "en" | "it"): string {
  return (value?.[lang] || value?.en || "").trim();
}

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function indicationMatchesQuery(item: IndicationDeskItem, qNorm: string): boolean {
  if (!qNorm) return true;
  const modalityBits = item.modalities.flatMap((id) => {
    if (!(STARTUP_MODALITY_ORDER as readonly string[]).includes(id)) return [id];
    const mid = id as StartupModalityId;
    return [id, STARTUP_MODALITY_LABEL[mid].en, STARTUP_MODALITY_LABEL[mid].it];
  });
  const techBits = item.technologies.flatMap((id) => {
    if (!(PLATFORM_FAMILY_ORDER as readonly string[]).includes(id)) return [id];
    const fid = id as PlatformFamilyId;
    return [id, PLATFORM_FAMILY_SHORT[fid].en, PLATFORM_FAMILY_SHORT[fid].it];
  });
  const areaBits = item.area
    ? [
        item.area,
        STARTUP_AREA_PIE_LABEL[item.area]?.en || "",
        STARTUP_AREA_PIE_LABEL[item.area]?.it || "",
      ]
    : ["uncategorized", STARTUP_AREA_PIE_LABEL.uncategorized.en, STARTUP_AREA_PIE_LABEL.uncategorized.it];
  const hay = normalizeSearch(
    [item.id, item.title, item.city, item.meta, ...modalityBits, ...techBits, ...areaBits]
      .filter(Boolean)
      .join(" "),
  );
  return qNorm.split(/\s+/).every((tok) => hay.includes(tok));
}

function openingMatchesQuery(row: SessionOpeningRow, qNorm: string): boolean {
  if (!qNorm) return true;
  const hay = normalizeSearch(
    [row.id, row.title, row.kind, row.areaOrIndication, row.modality, row.place, row.country]
      .filter(Boolean)
      .join(" "),
  );
  return qNorm.split(/\s+/).every((tok) => hay.includes(tok));
}

function PatentCard({
  patent,
  it,
  lang,
  portfolio,
}: {
  patent: PlatformPatent;
  it: boolean;
  lang: "en" | "it";
  portfolio?: boolean;
}) {
  const technology = textOf(patent.technology, lang);
  const indication = textOf(patent.indication, lang);
  const valueProposition = textOf(patent.valueProposition, lang);
  const claims = textOf(patent.claims, lang);
  const note = textOf(patent.note, lang);
  const filingYear = patent.filingYear || undefined;
  const ipLifeTo = patent.ipLifeTo || (filingYear ? filingYear + 20 : undefined);
  const owners = (patent.owners || []).map((row) => row.trim()).filter(Boolean);
  const spinoffs = spinoffsForPatent(patent);
  const filingLabel = patent.filingDate
    ? patent.filingDate
    : filingYear
      ? String(filingYear)
      : "";
  return (
    <article className="rounded-[8px] border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] px-3.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="m-0 text-[13px] font-semibold leading-snug text-ink">{patent.title}</h4>
        <span className="font-mono text-[11px] text-ink-muted">{patent.year}</span>
      </div>
      <p className="mb-0 mt-1 font-mono text-[11.5px] text-ink-muted">{patent.number}</p>
      {(filingLabel || ipLifeTo) && (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{it ? "Filing. " : "Filing. "}</span>
          {filingLabel || "—"}
          {ipLifeTo ? (
            <span className="text-ink-muted">
              {it ? ` · vita IP stimata fino al ~${ipLifeTo}` : ` · est. IP life to ~${ipLifeTo}`}
            </span>
          ) : null}
        </p>
      )}
      {owners.length > 0 ? (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{it ? "Titolari. " : "Owners. "}</span>
          {owners.join(" · ")}
        </p>
      ) : null}
      {spinoffs.length > 0 ? (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{it ? "Spin-off. " : "Spin-off. "}</span>
          {spinoffs.map((row, idx) => (
            <span key={row.id}>
              {idx > 0 ? " · " : null}
              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[rgb(var(--accent))] hover:underline"
                >
                  {row.name}
                </a>
              ) : (
                row.name
              )}
            </span>
          ))}
        </p>
      ) : null}
      <div className="mt-1.5 flex flex-wrap gap-1">
        {spinoffs.map((row) => (
          <span
            key={`spin-${row.id}`}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ color: "#9a3412", background: "#9a341218" }}
          >
            {row.name}
          </span>
        ))}
        {modalitiesOfPatent(patent).map((modality) => (
          <span
            key={modality}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              color: PLATFORM_MODALITY_COLOR[modality],
              background: `${PLATFORM_MODALITY_COLOR[modality]}18`,
            }}
          >
            {PLATFORM_MODALITY_SHORT[modality][lang]}
          </span>
        ))}
        {patent.families.map((family) => (
          <span
            key={family}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              color: PLATFORM_FAMILY_COLOR[family],
              background: `${PLATFORM_FAMILY_COLOR[family]}18`,
            }}
          >
            {PLATFORM_FAMILY_SHORT[family][lang]}
          </span>
        ))}
      </div>
      {technology ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Tecnologia. " : "Technology. "}</span>
          {technology}
        </p>
      ) : null}
      {indication ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Indicazione. " : "Indication. "}</span>
          {indication}
        </p>
      ) : null}
      {claims ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Claim. " : "Claims. "}</span>
          {claims}
        </p>
      ) : null}
      {valueProposition ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Value proposition. " : "Value proposition. "}</span>
          {valueProposition}
        </p>
      ) : null}
      {note ? <p className="mb-0 mt-1.5 text-[12px] leading-relaxed text-ink-muted">{note}</p> : null}
      <a
        href={patent.href}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-block text-[12px] font-medium text-[rgb(var(--accent))] hover:underline"
      >
        {portfolio
          ? it
            ? "Testo del brevetto"
            : "Patent text"
          : it
            ? "Scheda sul filing"
            : "Filing"}
      </a>
    </article>
  );
}

function PaperRow({ paper, lang }: { paper: PlatformPaper; lang: "en" | "it" }) {
  const note = textOf(paper.note, lang);
  return (
    <li className="rounded-[8px] border border-[rgb(var(--border))] px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a
          href={paper.href}
          target="_blank"
          rel="noreferrer"
          className="text-[13px] font-medium leading-snug text-ink hover:underline"
        >
          {paper.title}
        </a>
        <span className="font-mono text-[11px] text-ink-muted">{paper.year}</span>
      </div>
      <div className="mt-0.5 text-[11.5px] text-ink-muted">{paper.venue}</div>
      {note ? <p className="mb-0 mt-1 text-[12px] leading-relaxed text-ink-muted">{note}</p> : null}
    </li>
  );
}

function ProfileMetric({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="inline-flex min-w-[3.5rem] flex-col items-center rounded-md border border-[rgb(var(--border))]/70 bg-[rgb(var(--bg-deep))]/35 px-2.5 py-1.5">
      <span className="text-[9.5px] font-semibold uppercase leading-none tracking-wide text-ink-muted">{label}</span>
      <span className="mt-1 text-[15px] font-semibold tabular-nums leading-tight text-ink">
        {value == null ? "–" : value}
      </span>
    </span>
  );
}

function ResearcherProfile({
  person,
  it,
  lang,
}: {
  person: PlatformInventorRow;
  it: boolean;
  lang: "en" | "it";
}) {
  const profile = profileForInventor(person.id);
  const linked = person.patents.length;
  const cards = person.patents.filter((patent) => patentInWindow(patent)).length;
  const startups = profile?.startups ?? [];
  const fallbackBio = it
    ? `${person.name} compare sul desk Platforms presso ${person.university.name}. Profilo OpenAlex non ancora risolto per questo inventore/autore dallo screening.`
    : `${person.name} appears on the Platforms desk at ${person.university.name}. OpenAlex profile not yet resolved for this screened inventor/author.`;
  const bioText = profile ? textOf(profile.bio, lang) : fallbackBio;
  return (
    <section className="rounded-xl border border-[rgb(var(--border))]/70 border-l-4 border-l-[rgb(var(--accent))] bg-[rgb(var(--panel-lab-card-bg))] px-3.5 py-3.5">
      <p className="m-0 mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
        {it ? "A · Profilo ricercatore" : "A · Researcher profile"}
      </p>
      <h4 className="m-0 text-[16px] font-semibold leading-snug text-ink">{person.name}</h4>
      <p className="mb-0 mt-0.5 text-[12px] text-ink-muted">
        {person.university.name} · {textOf(person.role, lang)}
      </p>
      {profile?.email ? (
        <a
          href={`mailto:${profile.email}`}
          className="mt-1 inline-flex break-all text-[12px] font-medium text-[rgb(var(--accent))] hover:underline"
        >
          {profile.email}
        </a>
      ) : null}
      {bioText ? (
        <p className="mb-0 mt-2 text-[12.5px] leading-relaxed text-ink">{bioText}</p>
      ) : null}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <ProfileMetric label="H-index" value={profile?.hIndex ?? null} />
        <ProfileMetric label={it ? "Lavori" : "Works"} value={profile?.works ?? null} />
        <ProfileMetric label={it ? "Brevetti in scheda" : "Patents on card"} value={linked} />
        <ProfileMetric label={it ? "Schede prodotto" : "Product cards"} value={cards} />
        <ProfileMetric label={it ? "Start-up" : "Start-ups"} value={startups.length} />
      </div>
      <p className="mb-0 mt-2 text-[11px] leading-snug text-ink-muted">
        {it
          ? `H-index e lavori da OpenAlex al ${PLATFORM_PROFILE_ASOF}. I brevetti nel riquadro sono i filing numerati di questo screening, non l’intero portafoglio.`
          : `H-index and works from OpenAlex on ${PLATFORM_PROFILE_ASOF}. Patents in the tile are the numbered filings in this screen, not the full portfolio.`}
      </p>
      {startups.length ? (
        <div className="mt-2.5">
          <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
            {it ? "Spin-off / start-up collegate" : "Linked spin-offs / start-ups"}
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {startups.map((startup) => (
              <li key={startup.name} className="flex flex-wrap items-baseline gap-2 text-[12px] leading-snug">
                <span
                  className="inline-flex shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    background: startup.founder ? "#c2410c18" : "#2a78d618",
                    color: startup.founder ? "#c2410c" : "#2a78d6",
                  }}
                >
                  {startup.founder
                    ? it
                      ? "Fondatore"
                      : "Founder"
                    : textOf(startup.role, lang)}
                </span>
                {startup.href ? (
                  <a
                    href={startup.href}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-[rgb(var(--accent))] hover:underline"
                  >
                    {startup.name}
                  </a>
                ) : (
                  <span className="font-medium text-ink">{startup.name}</span>
                )}
                {startup.note ? (
                  <span className="text-[11px] text-ink-muted">— {textOf(startup.note, lang)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mb-0 mt-2 text-[11.5px] text-ink-muted">
          {it
            ? "Nessuna start-up nominata: non risulta fondatore né un incarico con il nome della società."
            : "No named start-up: no founder role and no appointment with a company name."}
        </p>
      )}
    </section>
  );
}

function ResearcherDive({ person, it, lang }: { person: PlatformInventorRow; it: boolean; lang: "en" | "it" }) {
  const cards = person.patents.filter((patent) => patentInWindow(patent));
  const older = person.patents.filter((patent) => !patentInWindow(patent));
  const paperOnly = person.patents.length === 0;
  return (
    <div className="mt-3 flex flex-col gap-4 border-t border-[rgb(var(--border))] pt-3">
      <div>
        <h3 className="m-0 text-[13px] font-semibold text-ink">
          {it ? "Schede prodotto · brevetti" : "Product cards · patents"}
        </h3>
        <p className="mb-0 mt-1 text-[12px] leading-relaxed text-ink-muted">
          {it
            ? "Una scheda prodotto per filing pubblico numerato degli ultimi 5 anni. I paper non aprono una scheda prodotto."
            : "One product card per numbered public filing from the last 5 years. Papers do not open a product card."}
        </p>
        {cards.length ? (
          <div className="mt-2.5 flex flex-col gap-2.5">
            {cards.map((patent) => (
              <PatentCard key={patent.number} patent={patent} it={it} lang={lang} />
            ))}
          </div>
        ) : (
          <p className="mb-0 mt-1.5 text-[12px] text-ink-muted">
            {paperOnly
              ? it
                ? "Nessun brevetto numerato in questa selezione: solo paper in screening. Nessuna scheda prodotto."
                : "No numbered patent in this selection: screened papers only. No product card."
              : it
                ? "Nessun filing pubblico degli ultimi 5 anni. I brevetti più vecchi restano nel portafoglio."
                : "No public filing from the last 5 years. Older patents stay in the portfolio."}
          </p>
        )}
      </div>

      {older.length ? (
        <div>
          <h3 className="m-0 text-[13px] font-semibold text-ink">
            {it ? "Portafoglio, fuori dalla finestra di 5 anni" : "Portfolio, outside the 5-year window"}
          </h3>
          <div className="mt-2.5 flex flex-col gap-2.5">
            {older.map((patent) => (
              <PatentCard key={patent.number} patent={patent} it={it} lang={lang} portfolio />
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <h3 className="m-0 text-[13px] font-semibold text-ink">
          {it ? "Paper collegati · ≤2 anni" : "Linked papers · ≤2 years"}
        </h3>
        {person.papers.length ? (
          <ul className="mb-0 mt-2 flex list-none flex-col gap-2 p-0">
            {person.papers.map((paper) => (
              <PaperRow key={`${paper.year}-${paper.title}`} paper={paper} lang={lang} />
            ))}
          </ul>
        ) : (
          <p className="mb-0 mt-1.5 text-[12px] text-ink-muted">
            {it
              ? "Nessuna pubblicazione degli ultimi 2 anni collegata a questo ricercatore."
              : "No publication from the last 2 years linked to this researcher."}
          </p>
        )}
      </div>
    </div>
  );
}

type AxisSliceId = PlatformFamilyId | PlatformModalityId;

type CoverageAxisSectionProps<T extends AxisSliceId> = {
  it: boolean;
  lang: "en" | "it";
  axisKind: "family" | "modality";
  axisWord: { en: string; it: string };
  title: { en: string; it: string };
  blurb: { en: string; it: string };
  order: readonly T[];
  label: Record<T, { en: string; it: string }>;
  short: Record<T, { en: string; it: string }>;
  color: Record<T, string>;
  defaultId: T;
  deskRevision: number;
  peopleFor: (id: T) => PlatformInventorRow[];
  universitiesFor: (id: T) => PlatformUniversity[];
};

function CoverageAxisSection<T extends AxisSliceId>({
  it,
  lang,
  axisKind,
  axisWord,
  title,
  blurb,
  order,
  label,
  short,
  color,
  defaultId,
  deskRevision,
  peopleFor,
  universitiesFor,
}: CoverageAxisSectionProps<T>) {
  const [sliceId, setSliceId] = useState<T | null>(defaultId);
  const [metric, setMetric] = useState<"researchers" | "institutes">("researchers");
  const [universityId, setUniversityId] = useState<string | null>(null);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const deskRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const focus = peekModalityPlatformFocus();
    if (!focus || focus.axis !== axisKind) return;
    if (!order.includes(focus.sliceId as T)) return;
    setSliceId(focus.sliceId as T);
    setUniversityId(focus.universityId);
    setOpenId(focus.openId);
    setSelectedCity(null);
    clearModalityPlatformFocus();
  }, [axisKind, order, deskRevision]);

  const slices = useMemo(
    () =>
      order.map((id) => {
        const people = peopleFor(id);
        const instituteCount = new Set(people.map((person) => person.university.id)).size;
        return { id, people, instituteCount };
      }),
    [order, peopleFor, deskRevision],
  );

  const selected = slices.find((slice) => slice.id === sliceId) ?? null;
  const total =
    slices.reduce(
      (sum, slice) => sum + (metric === "researchers" ? slice.people.length : slice.instituteCount),
      0,
    ) || 1;
  const chartData = slices
    .map((slice) => {
      const value = metric === "researchers" ? slice.people.length : slice.instituteCount;
      return {
        ...slice,
        name: label[slice.id][lang],
        value,
        pct: Math.round((value / total) * 1000) / 10,
        fill: color[slice.id],
      };
    })
    .filter((slice) => slice.value > 0);

  const universities = useMemo(() => {
    if (!selected) return [];
    return universitiesFor(selected.id).filter(
      (university) => !selectedCity || university.place === selectedCity,
    );
  }, [selected, selectedCity, universitiesFor]);

  const citiesFor = (country: "it" | "uk") => {
    const cities = new Set<string>();
    if (!selected) return cities;
    for (const person of selected.people) {
      if (person.university.country === country) cities.add(person.university.place);
    }
    return cities;
  };
  const citiesIt = citiesFor("it");
  const citiesUk = citiesFor("uk");
  const countCountry = (country: "it" | "uk") => {
    if (!selected) return 0;
    return new Set(
      selected.people
        .filter((person) => person.university.country === country)
        .map((person) => person.university.id),
    ).size;
  };

  const selectedUniversity = universities.find((university) => university.id === universityId) ?? null;
  const researchers =
    selected && selectedUniversity
      ? selected.people.filter((person) => person.university.id === selectedUniversity.id)
      : [];
  const selectedPerson = researchers.find((person) => person.id === openId) ?? null;
  const shownResearchers = selected
    ? selected.people.filter((person) =>
        universities.some((university) => university.id === person.university.id),
      ).length
    : 0;

  const pickSlice = (id: T) => {
    setSliceId((prev) => (prev === id ? null : id));
    setUniversityId(null);
    setSelectedCity(null);
    setOpenId(null);
  };

  useEffect(() => {
    if (!universityId) return;
    if (!universities.some((university) => university.id === universityId)) {
      setUniversityId(null);
      setOpenId(null);
    }
  }, [universityId, universities]);

  useEffect(() => {
    if (!universityId || !deskRef.current) return;
    deskRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [universityId]);

  const axis = axisWord[lang];

  return (
    <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">
            {title[lang]}
          </p>
          <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">{blurb[lang]}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {(
            [
              ["researchers", it ? "Ricercatori %" : "Researchers %"],
              ["institutes", it ? "Istituti %" : "Institutes %"],
            ] as const
          ).map(([key, metricLabel]) => (
            <button
              key={key}
              type="button"
              className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                metric === key
                  ? "border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/12 text-ink"
                  : "border-[rgb(var(--border))] text-ink-muted hover:bg-black/5"
              }`}
              onClick={() => setMetric(key)}
            >
              {metricLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,200px)_minmax(0,0.95fr)_minmax(0,1.15fr)]">
        <div className="h-[220px] min-w-0">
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
                  if (row) pickSlice(row.id);
                }}
              >
                {chartData.map((entry) => (
                  <Cell
                    key={entry.id}
                    fill={entry.fill}
                    stroke="#fff"
                    strokeWidth={sliceId === entry.id ? 2.5 : 1}
                    opacity={sliceId == null || sliceId === entry.id ? 1 : 0.45}
                  />
                ))}
              </Pie>
              <Tooltip
                formatter={(value, _name, item) => {
                  const row = item?.payload as { pct?: number; name?: string } | undefined;
                  const count = typeof value === "number" ? value : Number(value ?? 0);
                  return [`${count} · ${row?.pct ?? 0}%`, row?.name || ""];
                }}
                contentStyle={{ fontSize: 11, borderRadius: 8, border: "1px solid #d4d4d8", color: "#111" }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <ul className="m-0 max-h-[220px] list-none space-y-1.5 overflow-y-auto p-0 text-[11.5px] text-black">
          {order.map((id) => {
            const slice = slices.find((row) => row.id === id);
            const value = metric === "researchers" ? slice?.people.length ?? 0 : slice?.instituteCount ?? 0;
            const pct = Math.round((value / total) * 1000) / 10;
            return (
              <li key={id}>
                <button
                  type="button"
                  className={`flex w-full items-start gap-2 rounded-md border px-1.5 py-1 text-left ${
                    sliceId === id
                      ? "border-[rgb(var(--accent))]/50 bg-[rgb(var(--accent))]/8"
                      : "border-transparent hover:bg-black/[0.03]"
                  }`}
                  onClick={() => pickSlice(id)}
                >
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ background: color[id] }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="font-medium leading-snug">{label[id][lang]}</span>
                    <span className="mt-0.5 block text-[10.5px] text-black/55">{short[id][lang]}</span>
                    <span className="mt-0.5 block tabular-nums text-black/65">
                      {pct}% · {value}{" "}
                      {metric === "researchers" ? (it ? "ric" : "res") : it ? "ist" : "inst"}
                    </span>
                    {value === 0 ? (
                      <span className="mt-0.5 block text-[10.5px] text-black/55">
                        {it
                          ? "Nessun hit (brevetto o paper) in questo screening."
                          : "No hit (patent or paper) in this screen."}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <TargetCoverageCountryMap
            country="it"
            it={it}
            activeCities={citiesIt}
            instituteCount={countCountry("it")}
            selectedCity={selectedCity}
            onSelectCity={setSelectedCity}
            pinColor={color[sliceId ?? defaultId]}
          />
          <TargetCoverageCountryMap
            country="uk"
            it={it}
            activeCities={citiesUk}
            instituteCount={countCountry("uk")}
            selectedCity={selectedCity}
            onSelectCity={setSelectedCity}
            pinColor={color[sliceId ?? defaultId]}
          />
          <p className="m-0 leading-snug text-[11px] text-ink-muted sm:col-span-2">
            {selected
              ? it
                ? `Su questa ${axis} ci sono ${countCountry("it") + countCountry("uk")} ${countCountry("it") + countCountry("uk") === 1 ? "istituto" : "istituti"} (${countCountry("it")} IT · ${countCountry("uk")} UK) in ${citiesIt.size + citiesUk.size} ${citiesIt.size + citiesUk.size === 1 ? "città" : "città"}. I pin = città, non il conteggio istituti.`
                : `This ${axis} has ${countCountry("it") + countCountry("uk")} ${countCountry("it") + countCountry("uk") === 1 ? "institute" : "institutes"} (${countCountry("it")} IT · ${countCountry("uk")} UK) across ${citiesIt.size + citiesUk.size} ${citiesIt.size + citiesUk.size === 1 ? "city" : "cities"}. Pins = cities, not institute count.`
              : it
                ? `Seleziona una ${axis}: a destra le mappe IT/UK; sotto le università (i pin sono le città).`
                : `Select a ${axis}: IT/UK maps on the right; universities below (pins are cities).`}
          </p>
        </div>
      </div>

      {selected ? (
        <div className="mt-3 rounded-lg border border-[rgb(var(--accent))]/35 bg-[rgb(var(--accent))]/5 px-3 py-2.5">
          <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                {it ? `1 · Pre-menu università su questa ${axis}` : `1 · University pre-menu on this ${axis}`}
              </p>
              <h2 className="m-0 mt-0.5 text-[14px] font-semibold text-ink">{label[selected.id][lang]}</h2>
              <p className="m-0 mt-0.5 text-[11.5px] text-ink-muted">
                {universities.length}{" "}
                {it
                  ? universities.length === 1
                    ? "istituto"
                    : "istituti"
                  : universities.length === 1
                    ? "institute"
                    : "institutes"}{" "}
                · {shownResearchers}{" "}
                {it
                  ? shownResearchers === 1
                    ? "ricercatore"
                    : "ricercatori"
                  : shownResearchers === 1
                    ? "researcher"
                    : "researchers"}
                {selectedCity ? ` · ${selectedCity}` : ""}
              </p>
            </div>
            <button
              type="button"
              className="rounded-md border border-[rgb(var(--border))] px-2 py-0.5 text-[11px] text-ink-muted hover:bg-white"
              onClick={() => {
                setSliceId(null);
                setUniversityId(null);
                setSelectedCity(null);
                setOpenId(null);
              }}
            >
              {it ? "Chiudi" : "Close"}
            </button>
          </div>

          <div className="mb-2 flex max-h-[280px] flex-col gap-2.5 overflow-y-auto">
            {(["it", "uk"] as const).map((country) => {
              const rows = universities.filter((university) => university.country === country);
              const chrome = ukItCountryChrome(country);
              return (
                <div key={country}>
                  <p className="m-0 mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
                    {country === "it" ? (it ? "Italia" : "Italy") : it ? "Regno Unito" : "United Kingdom"}
                  </p>
                  {rows.length ? (
                    <ul className="m-0 grid list-none grid-cols-1 gap-1.5 p-0 sm:grid-cols-2">
                      {rows.map((university) => {
                        const count = selected.people.filter(
                          (person) => person.university.id === university.id,
                        ).length;
                        return (
                          <UniversityCard
                            key={university.id}
                            university={university}
                            count={count}
                            on={universityId === university.id}
                            chrome={chrome}
                            it={it}
                            onSelect={() => {
                              setUniversityId((prev) => (prev === university.id ? null : university.id));
                              setOpenId(null);
                            }}
                          />
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mb-0 rounded-md border border-[rgb(var(--border))] px-2.5 py-2 text-[12px] text-ink-muted">
                      {selectedCity
                        ? it
                          ? `Nessuna università a ${selectedCity}.`
                          : `No university in ${selectedCity}.`
                        : it
                          ? `Nessuna università su questa ${axis}.`
                          : `No university on this ${axis}.`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {selectedUniversity ? (
            <div ref={deskRef} className="rounded-md border border-[rgb(var(--border))]/50 bg-white px-2.5 py-2">
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {it ? "2 · Ricercatori · " : "2 · Researchers · "}
                  <span className="font-semibold normal-case text-ink">{selectedUniversity.name}</span>
                </p>
                <span className="text-[11px] tabular-nums text-ink-muted">{researchers.length}</span>
              </div>
              <p className="mb-2 text-[11.5px] leading-snug text-ink-muted">
                {it
                  ? "Hit da brevetto numerato e/o keyword paper ≤2 anni. Clicca il nome per il deep dive (schede prodotto dai brevetti ≤5 anni + paper sul ricercatore)."
                  : "Hits from a numbered patent and/or a keyword paper ≤2 years. Click the name for the deep dive (product cards from patents ≤5 years + papers on the researcher)."}
              </p>
              <div className="max-h-[280px] overflow-x-auto overflow-y-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[rgb(var(--border))]/50 text-[11px] uppercase tracking-wide text-ink-muted">
                      <th className="px-2 py-1.5 font-medium">{it ? "Ricercatore" : "Researcher"}</th>
                      <th className="px-2 py-1.5 font-medium">{it ? "Ruolo / hit" : "Role / hit"}</th>
                      <th className="px-2 py-1.5 text-right font-medium">{it ? "Brevetti" : "Patents"}</th>
                      <th className="px-2 py-1.5 text-right font-medium">
                        {it ? "Schede prodotto" : "Product cards"}
                      </th>
                      <th className="px-2 py-1.5 text-right font-medium">{it ? "Paper ≤2 anni" : "Papers ≤2y"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {researchers.map((person) => {
                      const on = openId === person.id;
                      const cards = person.patents.filter((patent) => patentInWindow(patent)).length;
                      return (
                        <tr
                          key={person.id}
                          className={`border-b border-[rgb(var(--border))]/30 last:border-0 ${
                            on ? "bg-[rgb(var(--accent))]/8" : ""
                          }`}
                        >
                          <td className="px-2 py-2 align-top">
                            <button
                              type="button"
                              className="cursor-pointer border-0 bg-transparent p-0 text-left text-[13px] font-semibold text-[rgb(var(--accent))] hover:underline"
                              onClick={() => setOpenId(on ? null : person.id)}
                            >
                              {person.name}
                            </button>
                            <div className="mt-0.5 text-[10.5px] text-ink-muted">
                              {it ? "Apri deep dive" : "Open deep dive"} →
                            </div>
                          </td>
                          <td className="px-2 py-2 align-top text-ink-muted">{textOf(person.role, lang)}</td>
                          <td className="px-2 py-2 text-right align-top font-mono tabular-nums text-ink">
                            {person.patents.length}
                          </td>
                          <td className="px-2 py-2 text-right align-top font-mono tabular-nums text-ink">{cards}</td>
                          <td className="px-2 py-2 text-right align-top font-mono tabular-nums text-ink">
                            {person.papers.length}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {selectedPerson ? (
                <section className="mt-3 rounded-[10px] border border-[rgb(var(--accent))]/40 bg-[rgb(var(--bg-deep))]/40 p-4">
                  <p className="m-0 mb-1 text-[11px] uppercase tracking-wide text-ink-muted">
                    {it
                      ? "3 · Deep dive — schede prodotto · paper"
                      : "3 · Deep dive — product cards · papers"}
                  </p>
                  <ResearcherProfile person={selectedPerson} it={it} lang={lang} />
                  <ResearcherDive person={selectedPerson} it={it} lang={lang} />
                </section>
              ) : (
                <p className="mb-0 mt-2 text-[12px] text-ink-muted">
                  {it
                    ? "Clicca il nome di un ricercatore per aprire la scheda di deep dive."
                    : "Click a researcher’s name to open the deep dive."}
                </p>
              )}
            </div>
          ) : (
            <p className="mb-0 text-[12px] text-ink-muted">
              {it
                ? "1 · Pre-menu: clicca un’università (o un pin città) per aprire i ricercatori. I paper non restano in lista piatta — stanno nel deep dive del ricercatore."
                : "1 · Pre-menu: click a university (or a city pin) to open researchers. Papers are not a flat list — they sit on the researcher deep dive."}
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}

const FAMILY_MODALITY: Record<string, PlatformModalityId> = {
  conjugate: "protein",
  linker: "protein",
  payload: "small_mol",
  carrier: "oligo",
  barrier: "protein",
  half_life: "protein",
};

type OpeningFocus = {
  axis: "family" | "modality";
  sliceId: string;
  universityId: string;
  openId: string;
};

function modalityLabelForHit(
  title: string,
  sliceId: string | undefined,
  lang: "en" | "it",
): string {
  const fromText = modalitiesOfText(title);
  const fromSlice =
    sliceId && (PLATFORM_MODALITY_ORDER as readonly string[]).includes(sliceId)
      ? [sliceId as PlatformModalityId]
      : sliceId && FAMILY_MODALITY[sliceId]
        ? [FAMILY_MODALITY[sliceId]]
        : [];
  const ids = fromText.length ? fromText : fromSlice;
  if (!ids.length) return lang === "it" ? "Non classificata" : "Not classified";
  return [...new Set(ids)].map((id) => PLATFORM_MODALITY_SHORT[id][lang]).join(" · ");
}

function cliffFields(blob: string, indication: string, lang: "en" | "it") {
  const area = classifyAreaFromText(`${blob}\n${indication}`);
  const areaLabel = area ? STARTUP_AREA_LABEL[area][lang] : "";
  const specific = indication.trim();
  const areaOrIndication =
    specific && areaLabel && specific.toLowerCase() !== areaLabel.toLowerCase()
      ? `${specific} · ${areaLabel}`
      : specific || areaLabel || (lang === "it" ? "Non classificata" : "Not classified");
  const cliff = cliffRiskForArea(area);
  return {
    areaOrIndication,
    inCliff: cliff.inCliff,
    cliffHint: cliff.inCliff
      ? lang === "it"
        ? `LOE a rischio dell'area ${cliff.cliffArea}`
        : `LOE revenue at risk for ${cliff.cliffArea}`
      : "",
    riskLabel: formatCliffRiskBn(cliff.riskMn),
  };
}

function placeForUniversity(universityId: string | undefined, universityName: string | undefined) {
  const uni = universityId
    ? PLATFORM_UNIVERSITIES.find((row) => row.id === universityId)
    : undefined;
  const city = uni?.place || "";
  const name = String(universityName || uni?.name || "").trim();
  const country: "it" | "uk" = uni?.country === "it" ? "it" : "uk";
  return {
    country,
    place: [city, name].filter(Boolean).join(" · ") || "—",
  };
}

type ActivityFilter = StartupActivityKind | "all";

function patentActivityText(patent: PlatformPatent): string {
  return [
    patent.title,
    patent.short.en,
    patent.technology.en,
    patent.indication.en,
    patent.valueProposition.en,
    patent.note?.en || "",
    ...(patent.families || []),
  ].join("\n");
}

function paperActivityText(paper: PlatformPaper): string {
  return [paper.title, paper.venue, paper.note?.en || ""].join("\n");
}

function filterPersonByActivity(
  person: PlatformInventorRow,
  activity: ActivityFilter,
): PlatformInventorRow | null {
  if (activity === "all") return person;
  const patents = person.patents.filter(
    (patent) => classifyActivityFromText(patentActivityText(patent)) === activity,
  );
  const papers = person.papers.filter(
    (paper) => classifyActivityFromText(paperActivityText(paper)) === activity,
  );
  if (!patents.length && !papers.length) return null;
  return {
    ...person,
    patents,
    papers,
    patentNumbers: patents.map((patent) => patent.number),
  };
}

function universitiesOf(people: PlatformInventorRow[]): PlatformUniversity[] {
  const byId = new Map<string, PlatformUniversity>();
  for (const person of people) byId.set(person.university.id, person.university);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function rowFromHit(hit: PlatformsNewHit, lang: "en" | "it"): { row: SessionOpeningRow; focus: OpeningFocus | null } {
  const title = String(hit.title || hit.patentNumber || hit.paperHref || "—");
  const located = placeForUniversity(hit.universityId, hit.universityName);
  const country: "it" | "uk" = hit.country === "it" || hit.country === "uk" ? hit.country : located.country;
  const fields = cliffFields(title, "", lang);
  const axis = hit.axis === "modality" ? "modality" : "family";
  const sliceId = String(hit.sliceId || "");
  const focus =
    hit.universityId && hit.personId && sliceId
      ? { axis, sliceId, universityId: hit.universityId, openId: hit.personId }
      : null;
  return {
    focus,
    row: {
      id: hit.id || `${hit.patentNumber || hit.paperHref || title}`,
      when: String(hit.detectedAt || "").slice(0, 10),
      title,
      kind: hit.kind === "paper" ? "Paper" : lang === "it" ? "Brevetto" : "Patent",
      modality: modalityLabelForHit(title, sliceId, lang),
      country,
      place: located.place,
      activity: classifyActivityFromText(title),
      ...fields,
    },
  };
}

function rowsFromRecentFilings(lang: "en" | "it"): SessionOpeningRow[] {
  const seen = new Set<string>();
  const rows: SessionOpeningRow[] = [];
  for (const uni of PLATFORM_UNIVERSITIES) {
    for (const inventor of uni.inventors) {
      for (const number of inventor.patentNumbers) {
        const patent = patentByNumber(number);
        if (!patent || seen.has(patent.number)) continue;
        if (!incorporatedWithinDays(patent.filingDate, STARTUP_FORTNIGHT_DAYS)) continue;
        seen.add(patent.number);
        const fields = cliffFields(
          [patent.title, patent.technology.en, patent.indication.en].join("\n"),
          textOf(patent.indication, lang),
          lang,
        );
        const mods = modalitiesOfPatent(patent);
        rows.push({
          id: `filing-${patent.number}`,
          when: String(patent.filingDate || "").slice(0, 10),
          title: patent.title,
          kind: lang === "it" ? "Brevetto" : "Patent",
          modality: mods.length
            ? mods.map((id) => PLATFORM_MODALITY_SHORT[id][lang]).join(" · ")
            : lang === "it"
              ? "Non classificata"
              : "Not classified",
          country: uni.country,
          place: [uni.place, uni.name].filter(Boolean).join(" · ") || "—",
          activity: classifyActivityFromText(patentActivityText(patent)),
          ...fields,
        });
      }
    }
  }
  return rows;
}

export function ModalityPlatformPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [deskRevision, setDeskRevision] = useState(0);
  const [notice, setNotice] = useState<BiweeklyNotice | null>(() => readBiweeklyNotice());
  const [newHitsOpen, setNewHitsOpen] = useState(false);
  /** Same activity session as Start-ups. Default keeps diagnostics and lab tools off the LOE view. */
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("therapeutics");
  const [deskQuery, setDeskQuery] = useState("");
  const [searchOpenId, setSearchOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const desk = await fetchPlatformsDesk();
        if (cancelled) return;
        applyPlatformsDeskOverlay({
          patents: (desk.patents || []) as PlatformPatent[],
          universities: (desk.universities || []) as PlatformUniversity[],
          profiles: (desk.profiles || {}) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["profiles"],
          spinoffs: (desk.spinoffs || []) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["spinoffs"],
          companies: (desk.companies || []) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["companies"],
          papers: (desk.papers || []) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["papers"],
        });
        setDeskRevision((n) => n + 1);
        const unread = desk.newHits || [];
        if (unread.length) {
          const next = noticeFromHits(unread);
          writeBiweeklyNotice(next);
          setNotice(next);
          if (claimBiweeklyAutoOpen(next.batchId)) setNewHitsOpen(true);
          return;
        }
        const saved = desk.biweeklyNotice;
        const research = saved?.research || [];
        const startupCount = Number(saved?.startupCount) || 0;
        if (!research.length && startupCount <= 0) return;
        const next: BiweeklyNotice = {
          batchId: String(saved?.batchId || ""),
          research,
          startupCount,
        };
        writeBiweeklyNotice(next);
        setNotice(next);
      } catch {
        /* offline / local — curated TS desk only */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const dismissNewHits = async () => {
    setNewHitsOpen(false);
    try {
      await ackPlatformsNewHits({ all: true });
    } catch {
      /* ignore — the session copy stays on the Patents button */
    }
  };

  const activityCounts = useMemo(() => {
    const counts = emptyActivityCounts();
    const seen = new Set<string>();
    for (const person of deskPeopleForFamily("all")) {
      for (const patent of person.patents) {
        if (seen.has(`p:${patent.number}`)) continue;
        seen.add(`p:${patent.number}`);
        counts[classifyActivityFromText(patentActivityText(patent))] += 1;
      }
      for (const paper of person.papers) {
        const key = `a:${paper.href || paper.title}`;
        if (seen.has(key)) continue;
        seen.add(key);
        counts[classifyActivityFromText(paperActivityText(paper))] += 1;
      }
    }
    return { counts, total: seen.size };
  }, [deskRevision]);

  const filteredPeople = useMemo(
    () =>
      deskPeopleForFamily("all")
        .map((person) => filterPersonByActivity(person, activityFilter))
        .filter((person): person is PlatformInventorRow => Boolean(person)),
    [deskRevision, activityFilter],
  );
  const researcherCount = filteredPeople.length;
  const inWindowPatents = new Set(
    filteredPeople.flatMap((person) =>
      person.patents.filter((patent) => patentInWindow(patent)).map((patent) => patent.number),
    ),
  );
  const paperCount = new Set(
    filteredPeople.flatMap((person) => person.papers.map((paper) => paper.href || paper.title)),
  );

  const buildIndicationItems = (people: PlatformInventorRow[]): IndicationDeskItem[] => {
    const seen = new Set<string>();
    const items: IndicationDeskItem[] = [];
    for (const person of people) {
      for (const patent of person.patents) {
        if (seen.has(patent.number)) continue;
        seen.add(patent.number);
        const patentText = patentActivityText(patent);
        const patentArea = classifyAreaFromText(patentText);
        items.push({
          id: patent.number,
          title: patent.title,
          area: indicationAreaBucket(
            patentArea,
            (patent.families || []).length > 0 || isPlatformTechnologyText(patentText),
          ),
          country: person.university.country,
          city: person.university.place,
          meta: person.university.name,
          modalities: modalitiesOfPatent(patent),
          technologies: patent.families || [],
        });
      }
      for (const paper of person.papers) {
        const key = paper.href || paper.title;
        if (seen.has(`paper:${key}`)) continue;
        seen.add(`paper:${key}`);
        const paperText = paperActivityText(paper);
        const paperArea = classifyAreaFromText(paperText);
        items.push({
          id: `paper:${key}`,
          title: paper.title,
          area: indicationAreaBucket(paperArea, isPlatformTechnologyText(paperText)),
          country: person.university.country,
          city: person.university.place,
          meta: person.university.name,
          modalities: modalitiesOfPaper(paper),
          technologies: [],
        });
      }
    }
    return items;
  };

  const indicationItems = useMemo(
    () => buildIndicationItems(filteredPeople),
    [filteredPeople],
  );

  const allIndicationItems = useMemo(
    () => buildIndicationItems(deskPeopleForFamily("all")),
    [deskRevision],
  );

  const queryNorm = normalizeSearch(deskQuery);
  const searchActive = queryNorm.length >= 2;

  const searchHits = useMemo(() => {
    if (!searchActive) return [];
    const hits = allIndicationItems.filter((item) => indicationMatchesQuery(item, queryNorm));
    hits.sort((a, b) => {
      const an = normalizeSearch(a.title);
      const bn = normalizeSearch(b.title);
      const aStarts = an.startsWith(queryNorm) ? 0 : 1;
      const bStarts = bn.startsWith(queryNorm) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return an.localeCompare(bn);
    });
    return hits.slice(0, 100);
  }, [allIndicationItems, queryNorm, searchActive]);

  const visibleIndicationItems = useMemo(
    () =>
      searchActive
        ? indicationItems.filter((item) => indicationMatchesQuery(item, queryNorm))
        : indicationItems,
    [indicationItems, searchActive, queryNorm],
  );

  const opening = useMemo(() => {
    const research = (notice?.research || []).filter((hit) => hit.kind !== "company");
    const hasDates = research.some((hit) => Boolean(hit.detectedAt));
    const windowed = hasDates
      ? research.filter((hit) => incorporatedWithinDays(hit.detectedAt, STARTUP_FORTNIGHT_DAYS))
      : research;
    const focusById = new Map<string, OpeningFocus>();
    const rows: SessionOpeningRow[] = [];
    const seen = new Set<string>();
    for (const hit of windowed) {
      const built = rowFromHit(hit, lang);
      if (seen.has(built.row.id)) continue;
      seen.add(built.row.id);
      if (hit.patentNumber) seen.add(`filing-${hit.patentNumber}`);
      rows.push(built.row);
      if (built.focus) focusById.set(built.row.id, built.focus);
    }
    for (const row of rowsFromRecentFilings(lang)) {
      if (seen.has(row.id)) continue;
      rows.push(row);
    }
    rows.sort((a, b) => String(b.when).localeCompare(String(a.when)));
    const visible = rows.filter(
      (row) => activityFilter === "all" || row.activity === activityFilter,
    );
    return { rows: visible, focusById };
  }, [notice, deskRevision, lang, activityFilter]);

  const visibleOpeningRows = useMemo(
    () =>
      searchActive
        ? opening.rows.filter((row) => openingMatchesQuery(row, queryNorm))
        : opening.rows,
    [opening.rows, searchActive, queryNorm],
  );

  return (
    <DeskPageScroll data-page="modalityPlatforms" className="bg-[rgb(var(--bg-deep))]">
      <PlatformsNewHitsModal
        open={newHitsOpen && Boolean(notice && (notice.research.length > 0 || notice.startupCount > 0))}
        hits={notice?.research || []}
        startupCount={notice?.startupCount || 0}
        it={it}
        onClose={() => {
          void dismissNewHits();
        }}
        onOpenDeepDive={() => {
          setNewHitsOpen(false);
          setDeskRevision((n) => n + 1);
        }}
      />
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 py-5 pb-12 sm:px-5">
        <header>
          <div className="flex items-start justify-between gap-3">
            <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
              {it ? "Brevetti" : "Patents"}
            </h1>
            {notice && (notice.research.length > 0 || notice.startupCount > 0) ? (
              <button
                type="button"
                className="mt-1 shrink-0 rounded-full border border-[rgb(var(--border))] px-3 py-1 text-[12px] font-semibold text-ink hover:bg-[rgb(var(--accent))]/10"
                onClick={() => setNewHitsOpen(true)}
              >
                {it
                  ? `Screening biweekly · ${notice.research.length}`
                  : `Biweekly screen · ${notice.research.length}`}
              </button>
            ) : null}
          </div>
          <p className="ui-subtitle-clamp mb-0 mt-1.5 max-w-[90ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Si apre con brevetti e paper delle ultime 2 settimane. Sotto, le indicazioni: clicca una fetta, poi modality o tecnologia."
              : "Opens on patents and papers from the last 2 weeks. Below, indications: click a slice, then a modality or a technology."}{" "}
            <span className="text-ink-muted/80">
              {it ? `Screening ${PLATFORM_PATENT_ASOF}.` : `Screened ${PLATFORM_PATENT_ASOF}.`}
            </span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Attività" : "Activity"}
            </span>
            {(
              [
                ...STARTUP_ACTIVITY_ORDER.map(
                  (id) => [id, STARTUP_ACTIVITY_LABEL[id][lang], activityCounts.counts[id]] as const,
                ),
                ["all", it ? "Tutte" : "All", activityCounts.total] as const,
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
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="patent-desk-search">
              {it ? "Cerca brevetto, paper o modality" : "Search patent, paper or modality"}
            </label>
            <input
              id="patent-desk-search"
              type="search"
              value={deskQuery}
              onChange={(e) => {
                setDeskQuery(e.target.value);
                setSearchOpenId(null);
              }}
              placeholder={
                it
                  ? "Cerca brevetto, paper, modality o istituto…"
                  : "Search patent, paper, modality or institute…"
              }
              className="min-w-[min(100%,320px)] flex-1 rounded-md border border-[rgb(var(--border))] bg-white px-3 py-2 text-[13px] text-ink outline-none ring-[rgb(var(--accent))]/30 placeholder:text-ink-muted focus:ring-2"
              autoComplete="off"
              spellCheck={false}
            />
            {deskQuery ? (
              <button
                type="button"
                className="rounded-md border border-black/10 px-2.5 py-2 text-[12px] text-ink-muted hover:bg-black/5"
                onClick={() => {
                  setDeskQuery("");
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
              ? `Ultime 2 settimane · ${visibleOpeningRows.length} brevetti / paper`
              : `Last 2 weeks · ${visibleOpeningRows.length} patents / papers`
          }
          blurb={
            it
              ? "Entrati nello screening degli ultimi 14 giorni, o depositati in quella finestra. Area o indicazione, se l'area è sul patent cliff, revenue LOE a rischio di quell'area, modality, paese, città o istituto. Il dollaro è il LOE dell'area. Un clic apre la torta delle indicazioni."
              : "Entered the screen in the last 14 days, or filed in that window. Area or indication, whether that area sits on the patent cliff, that area's LOE revenue at risk, modality, country, city or institute. The dollar figure is the area LOE. A click opens the indication pie."
          }
          rows={visibleOpeningRows}
          empty={
            searchActive
              ? it
                ? "Nessun brevetto o paper nelle ultime 2 settimane per questa ricerca."
                : "No patents or papers in the last 2 weeks for this search."
              : it
                ? "Nessun brevetto o paper nelle ultime 2 settimane."
                : "No patents or papers in the last 2 weeks."
          }
          onOpen={() => {
            requestAnimationFrame(() => {
              document.getElementById("indication-area-session")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }}
        />

        {searchActive ? (
          <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
            <div className="mb-2">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">
                {it ? "Ricerca brevetti / paper / modality (desk intero)" : "Patent / paper / modality search (full desk)"}
              </p>
              <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">
                {it
                  ? `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} risultati per «${deskQuery.trim()}» · titolo, numero, modality, tecnologia, istituto`
                  : `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} results for “${deskQuery.trim()}” · title, number, modality, technology, institute`}
              </p>
            </div>
            <ul className="m-0 max-h-[420px] list-none space-y-1.5 overflow-auto p-0">
              {searchHits.map((item) => {
                const chrome = ukItCountryChrome(item.country);
                const open = searchOpenId === item.id;
                const areaLabel = item.area
                  ? STARTUP_AREA_PIE_LABEL[item.area][lang]
                  : STARTUP_AREA_PIE_LABEL.uncategorized[lang];
                return (
                  <li key={`search-${item.id}`}>
                    <button
                      type="button"
                      className={`w-full rounded-md border px-2.5 py-2 text-left text-black ${chrome.card} ${
                        open ? chrome.headerOpen : chrome.header
                      }`}
                      onClick={() => setSearchOpenId(open ? null : item.id)}
                      aria-expanded={open}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold ${chrome.badge}`}>
                          {item.country.toUpperCase()}
                        </span>
                        <span className="rounded border border-black/15 bg-white/80 px-1 text-[10px] font-medium text-black/75">
                          {item.id.startsWith("paper:") ? "Paper" : "Patent"}
                        </span>
                        <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80">
                          {areaLabel}
                        </span>
                        {item.modalities.map((m) => (
                          <span
                            key={m}
                            className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                          >
                            {(STARTUP_MODALITY_ORDER as readonly string[]).includes(m)
                              ? STARTUP_MODALITY_LABEL[m as StartupModalityId][lang]
                              : m}
                          </span>
                        ))}
                        {item.technologies.map((t) => (
                          <span
                            key={t}
                            className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                          >
                            {(PLATFORM_FAMILY_ORDER as readonly string[]).includes(t)
                              ? PLATFORM_FAMILY_SHORT[t as PlatformFamilyId][lang]
                              : t}
                          </span>
                        ))}
                      </div>
                      <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                        {item.title}
                      </p>
                      <p className="mb-0 mt-0.5 text-[11px] text-black/65">
                        {[item.city, item.meta].filter(Boolean).join(" · ") || "—"}
                        {!item.id.startsWith("paper:") ? ` · ${item.id}` : ""}
                      </p>
                      {open ? (
                        <div className="session-opening-sheet mt-2 rounded-md border border-slate-200 px-3 py-2">
                          {item.id.startsWith("paper:") ? (
                            <article>
                              <h4 className="m-0 text-[13px] font-semibold leading-snug text-slate-900">
                                {item.title}
                              </h4>
                              <p className="mb-0 mt-1 text-[12px] text-slate-700">
                                {it
                                  ? "Paper in screening. La scheda prodotto resta sui brevetti numerati."
                                  : "Screened paper. The product card stays on numbered patents."}{" "}
                                {item.meta}
                              </p>
                            </article>
                          ) : (
                            (() => {
                              const patent = patentByNumber(item.id);
                              return patent ? (
                                <PatentCard patent={patent} it={it} lang={lang} />
                              ) : (
                                <p className="m-0 text-[12px] text-slate-700">{item.title}</p>
                              );
                            })()
                          )}
                        </div>
                      ) : null}
                    </button>
                  </li>
                );
              })}
              {!searchHits.length ? (
                <li className="px-1 py-3 text-[12.5px] text-ink-muted">
                  {it
                    ? "Nessun brevetto o paper sul desk. Prova un titolo, un numero o una modality (es. protein, oligo)."
                    : "No patent or paper on the desk. Try a title, a number, or a modality (e.g. protein, oligo)."}
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        <section
          className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--border))] sm:grid-cols-4"
          aria-label={it ? "Conteggi" : "Counts"}
        >
          {[
            [
              String(universitiesOf(filteredPeople).length),
              it ? "Università con hit" : "Universities with a hit",
            ],
            [String(researcherCount), it ? "Ricercatori sul desk" : "Researchers on desk"],
            [String(inWindowPatents.size), it ? "Brevetti ≤5 anni" : "Patents ≤5 years"],
            [String(paperCount.size), it ? "Paper ≤2 anni" : "Papers ≤2 years"],
          ].map(([n, countLabel]) => (
            <div key={countLabel} className="flex flex-col gap-0.5 bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3">
              <b className="font-mono text-[22px] font-medium tabular-nums text-ink">{n}</b>
              <span className="text-[12px] leading-snug text-ink-muted">{countLabel}</span>
            </div>
          ))}
        </section>

        <IndicationAreaSession
          key={`${activityFilter}-${searchActive ? queryNorm : "all"}`}
          it={it}
          lang={lang}
          title={
            it
              ? "Indicazioni · Top 5 LOE + Alzheimer, poi le altre aree"
              : "Indications · Top 5 LOE + Alzheimer, then the other areas"
          }
          blurb={
            it
              ? "Colori vivaci = Top 5 + Alzheimer, poi le altre aree. Platform technology è trasversale: la stessa piattaforma può valere per più indicazioni. Not yet enriched = né area né cue di piattaforma. Solo l’attività scelta in alto."
              : "Vivid colors = Top 5 + Alzheimer, then the other areas. Platform technology sits across indications: the same platform can apply to more than one area. Not yet enriched = neither a disease area nor a platform cue. Only the activity selected above."
          }
          items={visibleIndicationItems}
          noun={{
            singular: { en: "patent or paper", it: "brevetto o paper" },
            plural: { en: "patents or papers", it: "brevetti o paper" },
          }}
          renderDive={(item) => {
            if (item.id.startsWith("paper:")) {
              return (
                <article className="rounded-[8px] border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] px-3.5 py-3">
                  <h4 className="m-0 text-[13px] font-semibold leading-snug text-ink">{item.title}</h4>
                  <p className="mb-0 mt-1 text-[12px] text-ink-muted">
                    {it
                      ? "Paper in screening. La scheda prodotto resta sui brevetti numerati."
                      : "Screened paper. The product card stays on numbered patents."}{" "}
                    {item.meta}
                  </p>
                </article>
              );
            }
            const patent = patentByNumber(item.id);
            if (!patent) return null;
            return <PatentCard patent={patent} it={it} lang={lang} />;
          }}
        />

      </div>
    </DeskPageScroll>
  );
}

function UniversityCard({
  university,
  count,
  on,
  chrome,
  it,
  onSelect,
}: {
  university: PlatformUniversity;
  count: number;
  on: boolean;
  chrome: ReturnType<typeof ukItCountryChrome>;
  it: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`w-full rounded-md border px-2.5 py-2 text-left ${chrome.card} ${on ? chrome.headerOpen : chrome.header}`}
        onClick={onSelect}
        aria-pressed={on}
      >
        <span className="block text-[12px] font-semibold leading-snug text-ink">{university.name}</span>
        <span className="mt-0.5 block text-[10.5px] text-ink-muted">
          <span className={`mr-1 inline-block rounded px-1 py-0 text-[10px] font-semibold ${chrome.badge}`}>
            {university.country.toUpperCase()}
          </span>
          {university.place} · {count}{" "}
          {it ? (count === 1 ? "ricercatore" : "ricercatori") : count === 1 ? "researcher" : "researchers"}
        </span>
      </button>
    </li>
  );
}
