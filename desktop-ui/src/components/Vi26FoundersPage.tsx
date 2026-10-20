/**
 * Vi26 Founders desk — embedded under UK & Italy map.
 * University / Founders: strengths + TTO, then top 20 KOLs vs strengths.
 */
import { useMemo, useState, type ReactNode } from "react";
import raw from "../sheet/vi26FoundersDataset.json";
import ukItRaw from "../sheet/vi26UkItalyDataset.json";
import { DeskPageScroll } from "./DeskPageScroll";

type Country = "uk" | "it";

type Excellence = {
  area: string;
  science: number;
  companies: number;
  strength: string;
};

type RecentPub = {
  year: number;
  title: string;
  venue: string;
  note?: string;
  href?: string;
};

type PatentItem = {
  title: string;
  year?: number | null;
  number?: string;
  href?: string;
  note?: string;
};

type StartupItem = {
  name: string;
  role: string;
  href?: string;
  note?: string;
};

type Expert = {
  id: string;
  name: string;
  title: string;
  focus?: string;
  areas: string[];
  hIndex: number | null;
  publications: number | null;
  patents: number | null;
  startups: Array<string | StartupItem>;
  achievements: string[];
  recentPublications: RecentPub[];
  patentList?: PatentItem[];
  profileHref?: string;
  pubmedHref?: string;
};

type Institute = {
  id: string;
  name: string;
  country: Country;
  city: string;
  excellence: Excellence[];
  experts: Expert[];
};

type FoundersDataset = {
  asof: string;
  title: { en: string; it: string };
  lead: { en: string; it: string };
  disclaimer: { en: string; it: string };
  areas: string[];
  areaShort: Record<string, string>;
  institutes: Institute[];
};

const D = raw as FoundersDataset;

type UkItRow = {
  country: string;
  name: string;
  science: number;
  companies: number;
  strength: string;
  tto: string;
  ttoHref: string;
  contact: string;
  role: string;
};

type UkItSection = { k: string; sub: string; rows: UkItRow[] };

const UKIT = ukItRaw as { sections: UkItSection[] };

/** Institute name → rows across patent-cliff areas (strength + TTO). */
const UKIT_BY_NAME: Record<string, { area: string; sub: string; row: UkItRow }[]> =
  (() => {
    const map: Record<string, { area: string; sub: string; row: UkItRow }[]> = {};
    for (const s of UKIT.sections || []) {
      for (const row of s.rows || []) {
        (map[row.name] ??= []).push({ area: s.k, sub: s.sub, row });
      }
    }
    return map;
  })();

const AREA_COLOR: Record<string, string> = {
  "Oncology & haem-onc": "#2a78d6",
  "Cardiovascular & renal": "#eb6834",
  "Immunology & dermatology": "#1baf7a",
  "Diabetes & obesity": "#eda100",
  "Neuroscience & psychiatry": "#4a3aa7",
  "Alzheimer & neurodegeneration": "#0e7490",
};

const TOP_N = 10;

/** Names cited in parentheses in strength blurbs, e.g. (O'Rahilly, Farooqi). */
function namesFromStrength(text: string): string[] {
  const out: string[] = [];
  const re = /\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    for (const part of m[1].split(/[,;&/]| and /i)) {
      const t = part.replace(/\bthe\b/gi, "").replace(/\bschool\b/gi, "").trim();
      if (t.length >= 3 && /[A-Za-zÀ-ÿ]/.test(t) && !/^\d/.test(t)) out.push(t);
    }
  }
  return out;
}

function expertMatchesMention(expert: Expert, mention: string): boolean {
  const m = mention.toLowerCase();
  const name = expert.name.toLowerCase();
  if (name.includes(m) || m.includes(name.split(" ").pop() || "")) return true;
  // surname match
  const parts = expert.name.replace(/^Sir\s+/i, "").split(/\s+/);
  const last = parts[parts.length - 1]?.toLowerCase() ?? "";
  return last.length >= 3 && (m.includes(last) || last.includes(m.replace(/\./g, "")));
}

function kolFitNote(
  expert: Expert,
  strengthText: string,
  mentions: string[],
  areaShort: string,
  it: boolean,
): string {
  const hit = mentions.find((n) => expertMatchesMention(expert, n));
  if (hit) {
    return it
      ? `Ancora di questa strength (citato nella mappa Vi26: ${hit}).`
      : `Anchor of this strength (named in the Vi26 map: ${hit}).`;
  }
  const focus = (expert.focus || "").trim();
  if (focus) {
    return it
      ? `Posizionamento: ${focus} — contribuisce alla strength ${areaShort}.`
      : `Positioning: ${focus} — contributes to the ${areaShort} strength.`;
  }
  const hay = `${expert.title} ${strengthText}`.toLowerCase();
  if (hay.length > 20) {
    return it
      ? `KOL di punta in ${areaShort} per questo istituto.`
      : `Leading KOL in ${areaShort} at this institute.`;
  }
  return it
    ? `Top KOL in ${areaShort}.`
    : `Top KOL in ${areaShort}.`;
}

function lookLikeEmail(s: string): string | null {
  const m = s.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m ? m[0] : null;
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: string | number | null | undefined;
}) {
  return (
    <div className="rounded-md border border-[rgb(var(--border))]/60 bg-[rgb(var(--bg-deep))]/35 px-2.5 py-1.5 min-w-[72px]">
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className="font-mono text-[14px] font-semibold text-ink tabular-nums">
        {value == null || value === "" ? "–" : value}
      </div>
    </div>
  );
}

function AreaChip({ area, science }: { area: string; science?: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
      style={{ background: AREA_COLOR[area] ?? "#64748b" }}
      title={science != null ? `${area} · science ${science}/3` : area}
    >
      {D.areaShort[area] ?? area}
      {science != null ? <span className="opacity-90">· {science}/3</span> : null}
    </span>
  );
}

function ExtLink({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[rgb(var(--accent))] hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </a>
  );
}

function normalizeStartups(raw: Expert["startups"]): StartupItem[] {
  return (raw || []).map((s) => {
    if (typeof s === "string") {
      const low = s.toLowerCase();
      const role = low.includes("co-founder") || low.includes("cofounder")
        ? "co-founder"
        : low.includes("founder")
          ? "founder"
          : "advisor";
      return { name: s, role };
    }
    return {
      name: s.name,
      role: s.role || "advisor",
      href: s.href,
      note: s.note,
    };
  });
}

function isFounderRole(role: string) {
  const r = role.toLowerCase();
  return r === "founder" || r === "co-founder" || r === "cofounder";
}

function rankExperts(experts: Expert[]): Expert[] {
  return [...experts].sort((a, b) => {
    const ha = a.hIndex ?? -1;
    const hb = b.hIndex ?? -1;
    if (hb !== ha) return hb - ha;
    const pa = a.publications ?? -1;
    const pb = b.publications ?? -1;
    return pb - pa;
  });
}

function expertsForArea(inst: Institute, areaName: string): Expert[] {
  const tagged = inst.experts.filter((e) => e.areas.includes(areaName));
  return rankExperts(tagged).slice(0, TOP_N);
}

function ExpertPanel({
  expert,
  it,
  open,
  onToggle,
  rank,
  fitNote,
}: {
  expert: Expert;
  it: boolean;
  open: boolean;
  onToggle: () => void;
  rank: number;
  fitNote?: string;
}) {
  const startups = normalizeStartups(expert.startups);
  const founders = startups.filter((s) => isFounderRole(s.role));
  const otherSu = startups.filter((s) => !isFounderRole(s.role));
  const patents = expert.patentList || [];

  return (
    <div className="rounded-lg border border-[rgb(var(--border))]/70 overflow-hidden bg-[rgb(var(--panel-lab-card-bg))]">
      <button
        type="button"
        className="w-full text-left px-3.5 py-3 hover:bg-[rgb(var(--accent))]/8 transition-colors"
        onClick={onToggle}
        aria-expanded={open}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex gap-2.5">
            <span className="shrink-0 mt-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[rgb(var(--bg-deep))] border border-[rgb(var(--border))]/70 font-mono text-[11px] font-semibold text-ink-muted">
              {rank}
            </span>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-ink">{expert.name}</div>
              <div className="text-[12px] text-ink-muted mt-0.5">{expert.title}</div>
              {expert.focus ? (
                <div className="text-[11.5px] text-ink-muted/90 mt-1">{expert.focus}</div>
              ) : null}
              {fitNote ? (
                <div className="mt-1.5 text-[11.5px] leading-snug text-[rgb(var(--accent))]">
                  {fitNote}
                </div>
              ) : null}
              {founders.length ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {founders.map((s) => (
                    <span
                      key={s.name}
                      className="inline-flex items-center rounded-full border border-emerald-600/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800"
                    >
                      {s.role}: {s.name}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Metric label="H-index" value={expert.hIndex} />
            <Metric label={it ? "Pubblicazioni" : "Pubs"} value={expert.publications} />
            <Metric label={it ? "Brevetti" : "Patents"} value={expert.patents} />
            <Metric label="Start-ups" value={startups.length} />
          </div>
        </div>
        <div className="mt-2 text-[11px] text-[rgb(var(--accent))] pl-8">
          {open
            ? it
              ? "Nascondi scheda (pubblicazioni, brevetti, start-up)"
              : "Hide card (publications, patents, start-ups)"
            : it
              ? "Apri scheda: pubblicazioni, brevetti, start-up, achievement"
              : "Open card: publications, patents, start-ups, achievements"}
        </div>
      </button>

      {open ? (
        <div className="px-3.5 pb-3.5 pt-1 border-t border-[rgb(var(--border))]/50 flex flex-col gap-3">
          <div className="flex flex-wrap gap-3 text-[11.5px]">
            {expert.profileHref ? (
              <ExtLink href={expert.profileHref}>
                {it ? "Google Scholar →" : "Google Scholar →"}
              </ExtLink>
            ) : null}
            {expert.pubmedHref ? (
              <ExtLink href={expert.pubmedHref}>PubMed →</ExtLink>
            ) : null}
          </div>

          {founders.length || otherSu.length ? (
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1">
                Start-ups
              </h4>
              <ul className="m-0 p-0 list-none space-y-1.5">
                {[...founders, ...otherSu].map((s) => (
                  <li key={`${s.role}-${s.name}`} className="text-[12.5px] text-ink leading-snug">
                    <span
                      className={`inline-block mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        isFounderRole(s.role)
                          ? "bg-emerald-500/15 text-emerald-800"
                          : "bg-[rgb(var(--bg-deep))] text-ink-muted"
                      }`}
                    >
                      {s.role}
                    </span>
                    <ExtLink href={s.href}>{s.name}</ExtLink>
                    {s.note && s.note !== s.name ? (
                      <span className="text-ink-muted"> — {s.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1">
              Achievements
            </h4>
            <ul className="m-0 p-0 list-none space-y-1">
              {(expert.achievements || []).map((a) => (
                <li key={a} className="text-[12.5px] text-ink leading-snug">
                  · {a}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1">
              {it ? "Pubblicazioni recenti (con link)" : "Recent publications (linked)"}
            </h4>
            <ul className="m-0 p-0 list-none divide-y divide-[rgb(var(--border))]/30">
              {(expert.recentPublications || []).map((p) => (
                <li key={`${p.year}-${p.title}`} className="py-2">
                  <div className="text-[12.5px] text-ink font-medium leading-snug">
                    <span className="font-mono text-ink-muted mr-1.5">{p.year}</span>
                    <ExtLink href={p.href}>{p.title}</ExtLink>
                  </div>
                  <div className="text-[11.5px] text-ink-muted mt-0.5">
                    {p.venue}
                    {p.note ? ` · ${p.note}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1">
              {it ? "Brevetti (con link)" : "Patents (linked)"}
            </h4>
            <ul className="m-0 p-0 list-none space-y-1.5">
              {patents.map((p) => (
                <li key={`${p.title}-${p.number || ""}`} className="text-[12.5px] text-ink leading-snug">
                  {p.year ? (
                    <span className="font-mono text-ink-muted mr-1.5">{p.year}</span>
                  ) : null}
                  <ExtLink href={p.href}>{p.title}</ExtLink>
                  {p.number ? (
                    <span className="text-ink-muted"> · {p.number}</span>
                  ) : null}
                  {p.note ? (
                    <div className="text-[11px] text-ink-muted mt-0.5">{p.note}</div>
                  ) : null}
                </li>
              ))}
              {patents.length === 0 ? (
                <li className="text-[12px] text-ink-muted">
                  {it ? "Nessun brevetto mappato." : "No patents mapped."}
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Embedded under UK & Italy map — Università / Founders for a selected institute. */
export function FoundersDetailPanel({
  instituteName,
  it = false,
}: {
  instituteName: string | null;
  it?: boolean;
}) {
  const [openExpertId, setOpenExpertId] = useState<string | null>(null);

  const selected = useMemo(
    () =>
      instituteName
        ? D.institutes.find((i) => i.name === instituteName) ?? null
        : null,
    [instituteName],
  );

  const ukItRows = useMemo(
    () => (instituteName ? UKIT_BY_NAME[instituteName] ?? [] : []),
    [instituteName],
  );

  /** Prefer a single TTO block (first non-empty across area rows). */
  const ttoBlock = useMemo(() => {
    for (const x of ukItRows) {
      if (x.row.tto || x.row.ttoHref || x.row.contact) return x.row;
    }
    return null;
  }, [ukItRows]);

  if (!instituteName) {
    return (
      <section className="rounded-[10px] border border-dashed border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-5 py-10 text-center">
        <h2 className="text-[16px] font-semibold m-0 text-ink">
          {it ? "Università / Founders" : "University / Founders"}
        </h2>
        <p className="text-[13px] text-ink-muted mt-2 mb-0 max-w-[56ch] mx-auto leading-relaxed">
          {it
              ? "Clicca il nome di un'università/istituto sopra: qui si aprono strengths approfondite, TTO/contatto e i top 20 KOL rispetto a quelle strengths."
              : "Click a university/institute name above: strengths in depth, TTO/contact, and the top 20 KOLs positioned against those strengths."}
        </p>
      </section>
    );
  }

  if (!selected) {
    return (
      <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-5 py-8 text-center text-[13px] text-ink-muted">
        {it
          ? `Nessun profilo Founders mappato per «${instituteName}».`
          : `No Founders profiles mapped for “${instituteName}”.`}
      </section>
    );
  }

  const contactEmail = ttoBlock?.contact ? lookLikeEmail(ttoBlock.contact) : null;

  return (
    <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] p-4 flex flex-col gap-4">
      <div>
        <p className="text-[11px] uppercase tracking-wide text-ink-muted m-0 mb-1">
          {it ? "Università / Founders" : "University / Founders"}
        </p>
        <h2 className="text-[18px] font-semibold m-0 text-ink">{selected.name}</h2>
        <p className="text-[12px] text-ink-muted mt-1 mb-0">
          {selected.country.toUpperCase()}
          {selected.city ? ` · ${selected.city}` : ""} ·{" "}
          {selected.excellence.length}{" "}
          {it ? "aree di leadership" : "leadership areas"}
        </p>
      </div>

      {ttoBlock ? (
        <aside className="rounded-lg border border-[rgb(var(--border))]/70 bg-[rgb(var(--bg-deep))]/25 px-3.5 py-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1.5">
            TTO / contact
          </h3>
          <div className="text-[13px] text-ink leading-snug">
            {ttoBlock.ttoHref ? (
              <a
                href={ttoBlock.ttoHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[rgb(var(--accent))] hover:underline font-semibold"
              >
                {ttoBlock.tto || ttoBlock.ttoHref}
              </a>
            ) : (
              <span className="font-semibold">{ttoBlock.tto || "—"}</span>
            )}
          </div>
          {ttoBlock.contact ? (
            <div className="mt-1 text-[12.5px] text-ink">
              {contactEmail ? (
                <a
                  href={`mailto:${contactEmail}`}
                  className="text-[rgb(var(--accent))] hover:underline"
                >
                  {ttoBlock.contact}
                </a>
              ) : (
                ttoBlock.contact
              )}
            </div>
          ) : null}
          {ttoBlock.role ? (
            <div className="text-[11.5px] text-ink-muted mt-0.5">{ttoBlock.role}</div>
          ) : null}
        </aside>
      ) : null}

      {selected.excellence.map((exc) => {
        const uk = ukItRows.find((x) => x.area === exc.area);
        const strengthText = uk?.row.strength || exc.strength;
        const science = uk?.row.science ?? exc.science;
        const companies = uk?.row.companies ?? exc.companies;
        const areaSub = uk?.sub || "";
        const mentions = namesFromStrength(strengthText);
        const kols = expertsForArea(selected, exc.area);
        const short = D.areaShort[exc.area] ?? exc.area;

        // Groups of interest: mentions + top focus themes from KOLs tagged to area
        const groupHints = [
          ...mentions.map((n) =>
            it ? `Gruppo / scuola: ${n}` : `Group / school: ${n}`,
          ),
          ...kols
            .filter((e) => mentions.some((n) => expertMatchesMention(e, n)))
            .slice(0, 4)
            .map((e) =>
              it
                ? `${e.name} — ${e.focus || e.title}`
                : `${e.name} — ${e.focus || e.title}`,
            ),
        ];
        const uniqueGroups = [...new Set(groupHints)].slice(0, 6);

        return (
          <div
            key={exc.area}
            className="rounded-lg border border-[rgb(var(--border))]/60"
          >
            <div className="px-3.5 py-3 bg-[rgb(var(--bg-deep))]/35 border-b border-[rgb(var(--border))]/50">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {it ? "1. Strength" : "1. Strength"}
                </span>
                <AreaChip area={exc.area} science={science} />
                <span className="text-[11px] text-ink-muted">
                  science {science}/3 · companies {companies}/3
                </span>
              </div>
              {areaSub ? (
                <p className="text-[11.5px] text-ink-muted mt-1 mb-0">{areaSub}</p>
              ) : null}
              <p className="text-[13px] text-ink mt-2 mb-0 leading-relaxed">
                {strengthText}
              </p>
              {uniqueGroups.length ? (
                <div className="mt-2.5">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0 mb-1">
                    {it
                      ? "Gruppi / ricercatori di maggior interesse"
                      : "Groups / researchers of highest interest"}
                  </h4>
                  <ul className="m-0 p-0 list-none space-y-1">
                    {uniqueGroups.map((g) => (
                      <li key={g} className="text-[12.5px] text-ink leading-snug">
                        · {g}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            <div className="px-3.5 pt-3 pb-1">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted m-0">
                {it ? "2. Top" : "2. Top"} {kols.length}{" "}
                {it
                  ? "ricercatori — come si posizionano rispetto alla strength"
                  : "researchers — how they sit vs this strength"}
              </h4>
            </div>

            <div className="p-2.5 flex flex-col gap-2">
              {kols.map((ex, idx) => (
                <ExpertPanel
                  key={`${exc.area}-${ex.id}`}
                  expert={ex}
                  it={it}
                  rank={idx + 1}
                  fitNote={kolFitNote(ex, strengthText, mentions, short, it)}
                  open={openExpertId === `${exc.area}:${ex.id}`}
                  onToggle={() =>
                    setOpenExpertId((cur) =>
                      cur === `${exc.area}:${ex.id}` ? null : `${exc.area}:${ex.id}`,
                    )
                  }
                />
              ))}
            </div>
          </div>
        );
      })}

      <p className="text-[11px] text-ink-muted/80 m-0 leading-relaxed max-w-[90ch]">
        {D.disclaimer[it ? "it" : "en"]}
      </p>
    </section>
  );
}

/** @deprecated Standalone tab removed — use FoundersDetailPanel under UK & Italy. */
export function Vi26FoundersPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [area, setArea] = useState<string>("");
  const [country, setCountry] = useState<"all" | Country>("all");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openExpertId, setOpenExpertId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return D.institutes.filter((inst) => {
      if (country !== "all" && inst.country !== country) return false;
      if (area && !inst.excellence.some((e) => e.area === area)) return false;
      if (qq) {
        const hay = `${inst.name} ${inst.city} ${inst.experts.map((e) => e.name).join(" ")}`.toLowerCase();
        if (!hay.includes(qq)) return false;
      }
      return true;
    });
  }, [area, country, q]);

  const selected = useMemo(
    () => D.institutes.find((i) => i.id === selectedId) ?? null,
    [selectedId],
  );

  const leadershipAreas = useMemo(() => {
    if (!selected) return [];
    if (!area) return selected.excellence;
    return selected.excellence.filter((e) => e.area === area);
  }, [selected, area]);

  return (
    <DeskPageScroll data-page="vi26Founders" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-5 py-5 pb-12 flex flex-col gap-5">
        <header>
          <h1 className="text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight m-0 text-ink">
            {D.title[lang]}
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] text-ink-muted max-w-[80ch] leading-relaxed">
            {D.lead[lang]}{" "}
            <span className="text-ink-muted/80">
              {it ? `Aggiornato ${D.asof}.` : `As of ${D.asof}.`}
            </span>
          </p>
        </header>

        <div
          className="sticky top-0 z-[5] -mx-1 px-1 py-2 flex flex-wrap gap-2 items-end border-b border-[rgb(var(--border))]/50 bg-[rgb(var(--bg-deep))]"
          role="search"
        >
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Area di leadership" : "Leadership area"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[180px]"
              value={area}
              onChange={(e) => {
                setArea(e.target.value);
                setSelectedId(null);
                setOpenExpertId(null);
              }}
            >
              <option value="">{it ? "Tutte" : "All"}</option>
              {D.areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted">
            {it ? "Paese" : "Country"}
            <select
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5 min-w-[120px]"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value as "all" | Country);
                setSelectedId(null);
                setOpenExpertId(null);
              }}
            >
              <option value="all">{it ? "Tutti" : "All"}</option>
              <option value="uk">UK</option>
              <option value="it">Italia</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] uppercase tracking-wide text-ink-muted flex-1 min-w-[160px]">
            {it ? "Cerca" : "Search"}
            <input
              className="text-[13px] text-ink bg-[rgb(var(--panel-lab-card-bg))] border border-[rgb(var(--border))] rounded-md px-2 py-1.5"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={it ? "Istituto o professore…" : "Institute or professor…"}
            />
          </label>
          <div className="text-[12px] text-ink-muted pb-1.5">
            {filtered.length} {it ? "istituti" : "institutes"}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-4 items-start">
          <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] overflow-hidden">
            <div className="px-4 py-3 border-b border-[rgb(var(--border))]/60">
              <h2 className="text-[14px] font-semibold m-0 text-ink">
                {it ? "1. Istituto" : "1. Institute"}
              </h2>
              <p className="text-[12px] text-ink-muted mt-0.5 mb-0">
                {it
                  ? "Aree di leadership come in UK & Italy — poi i top 20 KOL per area."
                  : "Leadership areas as in UK & Italy — then top 20 KOLs per area."}
              </p>
            </div>
            <ul className="m-0 p-0 list-none divide-y divide-[rgb(var(--border))]/30">
              {filtered.map((inst) => {
                const on = selectedId === inst.id;
                const excel = area
                  ? inst.excellence.filter((e) => e.area === area)
                  : inst.excellence;
                const kolCount = excel.reduce(
                  (acc, e) => acc + expertsForArea(inst, e.area).length,
                  0,
                );
                return (
                  <li key={inst.id}>
                    <button
                      type="button"
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        on
                          ? "bg-[rgb(var(--accent))]/12"
                          : "hover:bg-[rgb(var(--accent))]/8"
                      }`}
                      onClick={() => {
                        setSelectedId(inst.id);
                        setOpenExpertId(null);
                      }}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-semibold text-ink">{inst.name}</span>
                        <span className="text-[10px] font-bold uppercase tracking-wide text-ink-muted shrink-0">
                          {inst.country.toUpperCase()}
                          {inst.city ? ` · ${inst.city}` : ""}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {excel.map((e) => (
                          <AreaChip key={e.area} area={e.area} science={e.science} />
                        ))}
                      </div>
                      <p className="text-[11.5px] text-ink-muted mt-1.5 mb-0 line-clamp-2 leading-snug">
                        {excel.map((e) => e.strength).join(" · ")}
                      </p>
                      <div className="text-[11px] text-ink-muted mt-1">
                        {excel.length}{" "}
                        {it
                          ? excel.length === 1
                            ? "area di leadership"
                            : "aree di leadership"
                          : excel.length === 1
                            ? "leadership area"
                            : "leadership areas"}
                        {" · "}
                        {kolCount} {it ? "top KOL" : "top KOLs"}
                      </div>
                    </button>
                  </li>
                );
              })}
              {filtered.length === 0 ? (
                <li className="px-4 py-8 text-center text-ink-muted text-[13px]">
                  {it ? "Nessun istituto per questo filtro." : "No institutes for this filter."}
                </li>
              ) : null}
            </ul>
          </section>

          <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] min-h-[320px]">
            {!selected ? (
              <div className="px-5 py-16 text-center text-ink-muted text-[13px]">
                {it
                  ? "Seleziona un istituto a sinistra: vedrai le aree di leadership e i 10 top names per ciascuna."
                  : "Select an institute on the left: you will see leadership areas and the top 20 names in each."}
              </div>
            ) : (
              <div className="flex flex-col gap-4 p-4">
                <div>
                  <h2 className="text-[16px] font-semibold m-0 text-ink">{selected.name}</h2>
                  <p className="text-[12px] text-ink-muted mt-1 mb-0">
                    {selected.country.toUpperCase()}
                    {selected.city ? ` · ${selected.city}` : ""} ·{" "}
                    {leadershipAreas.length}{" "}
                    {it ? "aree di leadership" : "leadership areas"}
                  </p>
                </div>

                {leadershipAreas.map((exc) => {
                  const kols = expertsForArea(selected, exc.area);
                  return (
                    <div
                      key={exc.area}
                      className="rounded-lg border border-[rgb(var(--border))]/60"
                    >
                      <div className="px-3.5 py-3 bg-[rgb(var(--bg-deep))]/35 border-b border-[rgb(var(--border))]/50">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            {it ? "2. Area" : "2. Area"}
                          </span>
                          <AreaChip area={exc.area} science={exc.science} />
                          <span className="text-[11px] text-ink-muted">
                            science {exc.science}/3 · companies {exc.companies}/3
                          </span>
                        </div>
                        <p className="text-[12px] text-ink-muted mt-1.5 mb-0 leading-relaxed">
                          {exc.strength}
                        </p>
                        <div className="text-[11px] text-ink-muted mt-1.5">
                          {it ? "3. Top" : "3. Top"} {kols.length}{" "}
                          {it ? "KOL dell'istituto in quest'area" : "institute KOLs in this area"}
                        </div>
                      </div>

                      <div className="p-2.5 flex flex-col gap-2">
                        {kols.map((ex, idx) => (
                          <ExpertPanel
                            key={`${exc.area}-${ex.id}`}
                            expert={ex}
                            it={it}
                            rank={idx + 1}
                            open={openExpertId === `${exc.area}:${ex.id}`}
                            onToggle={() =>
                              setOpenExpertId((cur) =>
                                cur === `${exc.area}:${ex.id}` ? null : `${exc.area}:${ex.id}`,
                              )
                            }
                          />
                        ))}
                        {kols.length === 0 ? (
                          <p className="text-[13px] text-ink-muted m-0 py-4 text-center">
                            {it
                              ? "Nessun KOL mappato per quest'area."
                              : "No KOLs mapped for this area."}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <p className="text-[11px] text-ink-muted/80 m-0 leading-relaxed max-w-[90ch]">
          {D.disclaimer[lang]}
        </p>
      </div>
    </DeskPageScroll>
  );
}
