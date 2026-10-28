/**
 * VC desk — technology platforms and composition of matter for new products
 * at UK and Italian institutes (numbered patent and/or keyword paper ≤2y).
 * Two sessions on one page: Platforms (delivery families) then Modalities
 * (composition of matter). Each has its own pie + IT/UK maps, then
 * university → researchers → deep dive.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { DeskPageScroll } from "./DeskPageScroll";
import { TargetCoverageCountryMap } from "./IndicationLoeDesk";
import { PlatformsNewHitsModal } from "./PlatformsNewHitsModal";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import {
  ackPlatformsNewHits,
  fetchPlatformsDesk,
  type PlatformsNewHit,
} from "../api/supernova";
import {
  clearModalityPlatformFocus,
  peekModalityPlatformFocus,
} from "../sheet/modalityPlatformFocus";
import {
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_LABEL,
  PLATFORM_FAMILY_ORDER,
  PLATFORM_FAMILY_SHORT,
  PLATFORM_MODALITY_COLOR,
  PLATFORM_MODALITY_LABEL,
  PLATFORM_MODALITY_ORDER,
  PLATFORM_MODALITY_SHORT,
  PLATFORM_PATENT_ASOF,
  PLATFORM_UNIVERSITIES,
  PLATFORM_PROFILE_ASOF,
  applyPlatformsDeskOverlay,
  deskCompanies,
  deskPeopleForFamily,
  deskPeopleForModality,
  deskUniversitiesForFamily,
  deskUniversitiesForModality,
  modalitiesOfPatent,
  patentByNumber,
  patentInWindow,
  profileForInventor,
  spinoffsForPatent,
  type PlatformCompany,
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

function NewBiotechCompaniesPanel({
  companies,
  it,
  lang,
}: {
  companies: PlatformCompany[];
  it: boolean;
  lang: "en" | "it";
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "hinted" | "patents">("hinted");
  const rows = companies.filter((row) => {
    if (filter === "hinted") return (row.techHints || []).length > 0 || (row.patentNumbers || []).length > 0;
    if (filter === "patents") return (row.patentNumbers || []).length > 0;
    return true;
  });
  return (
    <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-ink">
            {it ? "3 · Nuove biotech UK (Companies House)" : "3 · New UK biotech cos (Companies House)"}
          </h2>
          <p className="mb-0 mt-1 max-w-[90ch] text-[12.5px] leading-relaxed text-ink-muted">
            {it
              ? "Incorporation recenti filtrate per SIC biotech / nome terapeutico. I brevetti arrivano dal bridge OPS (pa= company) quando esistono — molte newco non hanno ancora filing a proprio nome."
              : "Recent incorporations filtered by biotech SIC / therapeutic name. Patents come from the OPS bridge (pa= company) when they exist — many newcos do not yet file under their own name."}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["hinted", it ? "Con segnale" : "Signalled"],
              ["patents", it ? "Con brevetti" : "With patents"],
              ["all", it ? "Tutte" : "All"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-md border px-2 py-1 text-[11.5px] font-medium ${
                filter === id
                  ? "border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/10 text-[rgb(var(--accent))]"
                  : "border-[rgb(var(--border))] text-ink-muted hover:bg-[rgb(var(--bg-deep))]/40"
              }`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-0 mt-2 text-[11.5px] text-ink-muted">
        {it ? `Mostra ${rows.length} di ${companies.length}` : `Showing ${rows.length} of ${companies.length}`}
      </p>
      <div className="mt-2 max-h-[420px] overflow-auto rounded-md border border-[rgb(var(--border))]/70">
        <table className="w-full border-collapse text-left text-[12.5px]">
          <thead className="sticky top-0 bg-[rgb(var(--panel-lab-card-bg))] text-[10.5px] uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-2.5 py-2 font-semibold">{it ? "Data" : "Date"}</th>
              <th className="px-2.5 py-2 font-semibold">{it ? "Società" : "Company"}</th>
              <th className="px-2.5 py-2 font-semibold">SIC</th>
              <th className="px-2.5 py-2 font-semibold">{it ? "Segnali" : "Hints"}</th>
              <th className="px-2.5 py-2 font-semibold text-right">{it ? "Brevetti" : "Patents"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = openId === row.id;
              const patents = row.patentNumbers || [];
              return (
                <Fragment key={row.id}>
                  <tr
                    className="cursor-pointer border-t border-[rgb(var(--border))]/50 hover:bg-[rgb(var(--bg-deep))]/35"
                    onClick={() => setOpenId(open ? null : row.id)}
                  >
                    <td className="px-2.5 py-2 font-mono text-[11.5px] text-ink-muted">
                      {row.incorporatedOn || "—"}
                    </td>
                    <td className="px-2.5 py-2">
                      {row.href ? (
                        <a
                          href={row.href}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-[rgb(var(--accent))] hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {row.name}
                        </a>
                      ) : (
                        <span className="font-medium text-ink">{row.name}</span>
                      )}
                      <div className="font-mono text-[10.5px] text-ink-muted">{row.companyNumber}</div>
                    </td>
                    <td className="px-2.5 py-2 font-mono text-[11px] text-ink-muted">
                      {(row.sicCodes || []).slice(0, 3).join(", ") || "—"}
                    </td>
                    <td className="px-2.5 py-2 text-ink-muted">
                      {(row.techHints || []).join(", ") || (row.families || []).join(", ") || "—"}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-ink">
                      {patents.length}
                    </td>
                  </tr>
                  {open ? (
                    <tr className="border-t border-[rgb(var(--border))]/40 bg-[rgb(var(--bg-deep))]/25">
                      <td colSpan={5} className="px-3 py-2.5 text-[12px] leading-relaxed text-ink">
                        {textOf(row.indication, lang) ? (
                          <p className="mb-1.5 mt-0">
                            <span className="font-semibold">{it ? "Indicazione / filing. " : "Indication / filing. "}</span>
                            {textOf(row.indication, lang)}
                          </p>
                        ) : null}
                        {patents.length ? (
                          <p className="mb-0 mt-0">
                            <span className="font-semibold">{it ? "Brevetti OPS. " : "OPS patents. "}</span>
                            {patents.map((num, idx) => (
                              <span key={num}>
                                {idx > 0 ? " · " : null}
                                <a
                                  href={`https://patents.google.com/patent/${num}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono text-[rgb(var(--accent))] hover:underline"
                                >
                                  {num}
                                </a>
                              </span>
                            ))}
                          </p>
                        ) : (
                          <p className="mb-0 mt-0 text-ink-muted">
                            {row.opsCheckedAt
                              ? it
                                ? "Nessun filing OPS a nome company (ancora tipico per newco / IP universitaria)."
                                : "No OPS filing under the company name yet (typical for newcos / university-held IP)."
                              : it
                                ? "Bridge OPS non ancora eseguito su questa società."
                                : "OPS bridge not run on this company yet."}
                          </p>
                        )}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            {!rows.length ? (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-ink-muted">
                  {it ? "Nessuna società in questo filtro." : "No companies in this filter."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ModalityPlatformPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [deskRevision, setDeskRevision] = useState(0);
  const [newHits, setNewHits] = useState<PlatformsNewHit[]>([]);
  const [newHitsOpen, setNewHitsOpen] = useState(false);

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
        const hits = desk.newHits || [];
        setNewHits(hits);
        if (hits.length) setNewHitsOpen(true);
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
      /* ignore */
    }
    setNewHits([]);
  };

  const deskAll = deskPeopleForFamily("all");
  const researcherCount = deskAll.length;
  const inWindowPatents = new Set(
    PLATFORM_UNIVERSITIES.flatMap((university) =>
      university.inventors.flatMap((inventor) => inventor.patentNumbers),
    )
      .map((number) => patentByNumber(number))
      .filter((patent): patent is PlatformPatent => Boolean(patent && patentInWindow(patent)))
      .map((patent) => patent.number),
  );
  const paperCount = new Set(deskAll.flatMap((row) => row.papers.map((paper) => paper.href)));

  const familyPeople = useMemo(
    () => (id: PlatformFamilyId) => deskPeopleForFamily(id),
    [deskRevision],
  );
  const familyUnis = useMemo(
    () => (id: PlatformFamilyId) => deskUniversitiesForFamily(id),
    [deskRevision],
  );
  const modalityPeople = useMemo(
    () => (id: PlatformModalityId) => deskPeopleForModality(id),
    [deskRevision],
  );
  const modalityUnis = useMemo(
    () => (id: PlatformModalityId) => deskUniversitiesForModality(id),
    [deskRevision],
  );
  const companies = useMemo(() => deskCompanies(), [deskRevision]);

  return (
    <DeskPageScroll data-page="modalityPlatforms" className="bg-[rgb(var(--bg-deep))]">
      <PlatformsNewHitsModal
        open={newHitsOpen && newHits.length > 0}
        hits={newHits}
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
          <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
            {it ? "Brevetti" : "Patents"}
          </h1>
          <p className="mb-0 mt-1.5 max-w-[82ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Qui identifichiamo piattaforme tecnologiche e composition of matter di nuovi prodotti negli istituti italiani e del Regno Unito. Due sessioni: sopra le famiglie di delivery (piattaforme), sotto le modality di composition of matter. In ciascuna: torta → mappa IT/UK → università → ricercatori → deep dive (schede prodotto dai brevetti ≤5 anni; paper ≤2 anni sul ricercatore, senza scheda prodotto). Schede verdi Italia, azzurre Regno Unito. Screening automatico ogni 2 settimane: i nuovi hit appaiono in popup."
              : "Here we identify technology platforms and composition of matter for new products at Italian and UK institutes. Two sessions: delivery families (platforms) above, composition-of-matter modalities below. In each: pie → IT/UK map → universities → researchers → deep dive (product cards from patents ≤5 years; papers ≤2 years on the researcher, no product card). Green cards are Italy, azure cards are the United Kingdom. Automatic screen every 2 weeks: new hits open in a popup."}{" "}
            <span className="text-ink-muted/80">
              {it ? `Screening ${PLATFORM_PATENT_ASOF}.` : `Screened ${PLATFORM_PATENT_ASOF}.`}
            </span>
          </p>
        </header>

        <section
          className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--border))] sm:grid-cols-4"
          aria-label={it ? "Conteggi" : "Counts"}
        >
          {[
            [
              String(deskUniversitiesForFamily("all").length),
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

        <CoverageAxisSection
          it={it}
          lang={lang}
          axisKind="family"
          axisWord={{ en: "family", it: "famiglia" }}
          title={{
            en: "1 · Platforms · coverage by delivery family",
            it: "1 · Piattaforme · copertura per famiglia di delivery",
          }}
          blurb={{
            en: "Technology platforms · IT/UK: family → map → universities → researchers → deep dive (patents ≤5y, papers ≤2y).",
            it: "Piattaforme tecnologiche · IT/UK: famiglia → mappa → università → ricercatori → deep dive (brevetti ≤5y, paper ≤2y).",
          }}
          order={PLATFORM_FAMILY_ORDER}
          label={PLATFORM_FAMILY_LABEL}
          short={PLATFORM_FAMILY_SHORT}
          color={PLATFORM_FAMILY_COLOR}
          defaultId="carrier"
          deskRevision={deskRevision}
          peopleFor={familyPeople}
          universitiesFor={familyUnis}
        />

        <CoverageAxisSection
          it={it}
          lang={lang}
          axisKind="modality"
          axisWord={{ en: "modality", it: "modality" }}
          title={{
            en: "2 · Modalities · coverage by composition of matter",
            it: "2 · Modalities · copertura per composition of matter",
          }}
          blurb={{
            en: "Composition of matter · IT/UK: modality → map → universities → researchers → deep dive (patents ≤5y, papers ≤2y).",
            it: "Composition of matter · IT/UK: modality → mappa → università → ricercatori → deep dive (brevetti ≤5y, paper ≤2y).",
          }}
          order={PLATFORM_MODALITY_ORDER}
          label={PLATFORM_MODALITY_LABEL}
          short={PLATFORM_MODALITY_SHORT}
          color={PLATFORM_MODALITY_COLOR}
          defaultId="protein"
          deskRevision={deskRevision}
          peopleFor={modalityPeople}
          universitiesFor={modalityUnis}
        />

        {companies.length ? (
          <NewBiotechCompaniesPanel companies={companies} it={it} lang={lang} />
        ) : null}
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
