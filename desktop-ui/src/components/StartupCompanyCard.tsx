/**
 * Expanded newco card body — registry pack always visible, then enriched sections.
 */
import { useEffect, useState, type ReactNode } from "react";
import {
  fetchPlatformsCompanyClinical,
  fetchPlatformsCompanyProfile,
  type PlatformsCompanyClinicalStudy,
} from "../api/supernova";
import type {
  PlatformCompany,
  PlatformCompanyClinicalTrial,
  PlatformCompanyInvestment,
  PlatformCompanyPerson,
  PlatformFamilyId,
} from "../sheet/modalityPlatformPatentScreen";
import {
  PLATFORM_FAMILY_LABEL,
  PLATFORM_FAMILY_SHORT,
  companyLastFundingSeries,
  companyStageBucket,
  companyStageBucketLabel,
  companyTotalRaisedLabel,
  developmentStageForCompany,
} from "../sheet/modalityPlatformPatentScreen";
import {
  STARTUP_ACTIVITY_LABEL,
  STARTUP_AREA_LABEL,
  STARTUP_MODALITY_LABEL,
  classifyStartupActivityKind,
  normalizeStartupModalityId,
  startupWebsiteBrand,
  startupWebsiteBrandMismatch,
  type StartupAreaId,
  type StartupModalityId,
} from "../sheet/platformStartupVerticals";
import { DealflowMigrateButton } from "./DealflowMigrateButton";
import { draftFromCompany } from "../sheet/vcDealflow";

function textOf(value: { en: string; it: string } | undefined, lang: "en" | "it"): string {
  if (!value) return "";
  return value[lang] || value.en || "";
}

/** Homepage chrome / wrong-brand dump — never show as Technology / Purpose. */
function isNarrativeScrap(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length < 12) return true;
  return /skip to content|salta al contenuto|leaders in\b|our approach\s+our pipeline|bringing treatments for autoimmune|seleziona una pagina|all rights reserved|home\s+about(?:\s+leadership)?(?:\s+board)?|home\s+about.{0,24}contact/i.test(
    t,
  );
}

const STAGE_LABEL: Record<string, { en: string; it: string }> = {
  discovery: { en: "Discovery", it: "Discovery" },
  preclinical: { en: "Preclinical", it: "Preclinico" },
  clinical: { en: "Clinical", it: "Clinico" },
  phase1: { en: "Phase I", it: "Fase I" },
  phase2: { en: "Phase II", it: "Fase II" },
  phase3: { en: "Phase III", it: "Fase III" },
  approved: { en: "Approved / marketed", it: "Approvato / in commercio" },
  unknown: { en: "Stage not stated", it: "Stadio non dichiarato" },
};

const ENRICH_LABEL: Record<string, { en: string; it: string }> = {
  pending: { en: "Enrich pending", it: "Enrich in attesa" },
  partial: { en: "Partially enriched", it: "Parzialmente arricchita" },
  enriched: { en: "Enriched", it: "Arricchita" },
};

/** Human labels for common UK SIC / IT ATECO codes on this desk. */
const ACTIVITY_LABEL: Record<string, { en: string; it: string }> = {
  "72110": {
    en: "R&D on biotechnology",
    it: "R&S biotecnologie",
  },
  "72190": {
    en: "Other natural-sciences / engineering R&D",
    it: "Altra R&S scienze naturali / ingegneria",
  },
  "721010": {
    en: "R&D in biotechnology (ATECO 2025)",
    it: "R&S in biotecnologie (ATECO 2025)",
  },
  "21100": {
    en: "Manufacture of basic pharmaceutical products",
    it: "Fabbricazione di prodotti farmaceutici di base",
  },
  "21200": {
    en: "Manufacture of pharmaceutical preparations",
    it: "Fabbricazione di preparati farmaceutici",
  },
  "26511": {
    en: "Electronic measuring / testing instruments",
    it: "Strumenti elettronici di misura / prova",
  },
  "32500": {
    en: "Medical / dental instruments & supplies",
    it: "Strumenti e forniture medico-dentali",
  },
  "26600": {
    en: "Electromedical / irradiation equipment",
    it: "Apparecchi elettromedicali",
  },
  "86900": {
    en: "Other human health activities",
    it: "Altre attività di assistenza sanitaria",
  },
  "74909": {
    en: "Other professional / scientific activities",
    it: "Altre attività professionali / scientifiche",
  },
  "70229": {
    en: "Business / management consultancy",
    it: "Consulenza gestionale",
  },
  "62012": {
    en: "Business and domestic software development",
    it: "Sviluppo software",
  },
};

const AREA_ID_ALIAS: Record<string, StartupAreaId> = {
  oncology: "oncology",
  cardio_renal: "cardio_renal",
  immuno_derm: "immuno_derm",
  diabetes_obesity: "diabetes_obesity",
  neuroscience: "neuroscience",
  alzheimer: "alzheimer",
};

const FAMILY_IDS = new Set<string>([
  "conjugate",
  "linker",
  "payload",
  "carrier",
  "barrier",
  "half_life",
]);

function Section({
  title,
  children,
  always = false,
}: {
  title: string;
  children: ReactNode;
  /** Keep the section visible even when empty (show em dash). */
  always?: boolean;
}) {
  const empty =
    children === null || children === undefined || children === false || children === "";
  if (empty && !always) return null;
  return (
    <div className="mb-2 last:mb-0">
      <p className="mb-0.5 mt-0 text-[10px] font-semibold uppercase tracking-wide text-black/55">
        {title}
      </p>
      <div className="text-[12px] leading-relaxed text-black">
        {empty ? <p className="mb-0 mt-0 text-black/55">—</p> : children}
      </div>
    </div>
  );
}

function personLine(p: PlatformCompanyPerson): string {
  const role = (p.role || "").trim();
  return role ? `${p.name} · ${role}` : p.name;
}

function investmentLine(inv: PlatformCompanyInvestment, it: boolean): string {
  const bits = [inv.round, inv.amount, inv.date].filter(Boolean);
  const investors = (inv.investors || []).filter(Boolean);
  const head = bits.join(" · ") || (it ? "Round" : "Round");
  return investors.length ? `${head} — ${investors.join(", ")}` : head;
}

function activityLines(codes: string[], lang: "en" | "it"): string[] {
  return codes.map((code) => {
    const digits = String(code).replace(/\D/g, "");
    const key = digits.startsWith("3250")
      ? "32500"
      : digits.startsWith("2660")
        ? "26600"
        : digits === "721010" || digits.startsWith("72101")
          ? "721010"
          : digits;
    const label = ACTIVITY_LABEL[code]?.[lang] || ACTIVITY_LABEL[key]?.[lang];
    return label ? `${code} — ${label}` : code;
  });
}

function familyLines(ids: string[], lang: "en" | "it"): string[] {
  const out: string[] = [];
  for (const id of ids) {
    if (!FAMILY_IDS.has(id)) continue;
    const fid = id as PlatformFamilyId;
    const short = PLATFORM_FAMILY_SHORT[fid][lang];
    const long = PLATFORM_FAMILY_LABEL[fid][lang];
    out.push(`${short}: ${long}`);
  }
  return out;
}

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

function ClinicalStudiesBlock({
  it,
  studies,
  loading,
  error,
}: {
  it: boolean;
  studies: Array<PlatformCompanyClinicalTrial | PlatformsCompanyClinicalStudy>;
  loading: boolean;
  error: string | null;
}) {
  if (loading) {
    return (
      <p className="mb-0 mt-0 text-[11.5px] text-black/65">
        {it ? "Carico studi CT.gov…" : "Loading CT.gov studies…"}
      </p>
    );
  }
  if (error) {
    return <p className="mb-0 mt-0 text-[11.5px] text-black/65">{error}</p>;
  }
  if (!studies.length) {
    return (
      <p className="mb-0 mt-0 text-[11.5px] text-black/65">
        {it
          ? "Nessuno studio CT.gov trovato come sponsor/lead per questa società."
          : "No CT.gov studies found with this company as sponsor/lead."}
      </p>
    );
  }
  return (
    <ul className="mb-0 mt-0 list-none space-y-2.5 p-0">
      {studies.map((study) => {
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
          <li
            key={study.nctId}
            className="rounded-md border border-slate-200/90 bg-slate-50/80 px-2.5 py-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {study.phase ? (
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-900">
                  {study.phase}
                </span>
              ) : null}
              {study.status ? (
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200">
                  {study.status.replace(/_/g, " ")}
                </span>
              ) : null}
              {study.hasResults ? (
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-900">
                  {it ? "Dati" : "Data"}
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
            <p className="mb-0 mt-1 text-[12.5px] font-semibold leading-snug text-slate-900">
              {study.briefTitle || study.nctId}
            </p>
            <div className="mt-1.5 grid gap-1 text-[11.5px] leading-snug text-slate-800 sm:grid-cols-2">
              <p className="mb-0 mt-0">
                <span className="font-semibold text-black/55">
                  {it ? "Indicazione: " : "Indication: "}
                </span>
                {study.indication || (study.conditions || []).slice(0, 3).join(" · ") || "—"}
              </p>
              <p className="mb-0 mt-0">
                <span className="font-semibold text-black/55">
                  {it ? "Completion date: " : "Completion date: "}
                </span>
                {fmtClinicalDate(cd)}
                {study.primaryCompletion && study.completion && study.primaryCompletion !== study.completion
                  ? ` · study ${fmtClinicalDate(study.completion)}`
                  : ""}
              </p>
              <p className="mb-0 mt-0">
                <span className="font-semibold text-black/55">
                  {it ? "Size (soggetti): " : "Size (subjects): "}
                </span>
                {study.enrollmentCount != null
                  ? `${study.enrollmentCount}${
                      study.enrollmentType
                        ? ` · ${String(study.enrollmentType).toLowerCase()}`
                        : ""
                    }`
                  : "—"}
              </p>
              <p className="mb-0 mt-0">
                <span className="font-semibold text-black/55">
                  {it ? "Lunghezza studio: " : "Study length: "}
                </span>
                {study.studyLength ||
                  (study.startDate
                    ? `${fmtClinicalDate(study.startDate)} → ${fmtClinicalDate(cd)}`
                    : "—")}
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
          </li>
        );
      })}
    </ul>
  );
}

export function StartupCompanyCardBody({
  row,
  lang,
  area,
}: {
  row: PlatformCompany;
  lang: "en" | "it";
  area?: StartupAreaId | null;
}) {
  const it = lang === "it";
  const patents = row.patentNumbers || [];
  const founders = (row.founders || []).filter((p) => p?.name);
  const team = (row.team || []).filter((p) => p?.name && !founders.some((f) => f.name === p.name));
  const indications = row.indications || [];
  const taId = AREA_ID_ALIAS[String(row.therapeuticArea || row.vertical || "")] || area || null;
  const taLabel = taId ? STARTUP_AREA_LABEL[taId]?.[lang] || "" : "";
  const ipText = textOf(row.ipSummary, lang);
  const indicationText = textOf(row.indication, lang);
  const sic = (row.sicCodes || []).filter(Boolean);
  const enrichKey = String(row.enrichStatus || "pending");
  const enrichLabel = ENRICH_LABEL[enrichKey]?.[lang] || ENRICH_LABEL.pending[lang];
  const activityLabel = STARTUP_ACTIVITY_LABEL[classifyStartupActivityKind(row)][lang];
  const country = String(row.country || "").toUpperCase() || "—";
  const place = [row.city || row.mapCity, row.province].filter(Boolean).join(", ");
  const address = [row.addressLine, row.postalCode, place].filter(Boolean).join(", ");
  const families = familyLines(
    [...(row.families || []), ...(row.techHints || [])].filter(Boolean),
    lang,
  );
  const webDone = Boolean(row.webCheckedAt);
  const opsDone = Boolean(row.opsCheckedAt);
  const checked = webDone || opsDone;

  const seeded = (row.clinicalTrials || []).filter((s) => s?.nctId);
  const [studies, setStudies] = useState<PlatformsCompanyClinicalStudy[]>(seeded);
  const [clinicalLoading, setClinicalLoading] = useState(!seeded.length);
  const [clinicalError, setClinicalError] = useState<string | null>(null);

  const [vp, setVp] = useState(textOf(row.valueProposition, lang));
  const [tech, setTech] = useState(textOf(row.technology, lang));
  const [pipeline, setPipeline] = useState(textOf(row.pipeline, lang));
  const [leadCandidate, setLeadCandidate] = useState(String(row.leadCandidate || "").trim());
  const [stageKey, setStageKey] = useState(String(row.developmentStage || "unknown"));
  const [molecularTarget, setMolecularTarget] = useState(
    String(row.molecularTarget || "").trim(),
  );
  const [moa, setMoa] = useState(textOf(row.mechanismOfAction, lang));
  const [leadInvestors, setLeadInvestors] = useState<string[]>(
    (row.leadInvestors || row.investors || []).filter(Boolean),
  );
  const hasCachedProfile = Boolean(row.profileGeminiAt);
  const [profileLoading, setProfileLoading] = useState(
    !hasCachedProfile &&
      !(textOf(row.valueProposition, "en") || textOf(row.pipeline, "en") || row.leadCandidate),
  );
  const [profileError, setProfileError] = useState<string | null>(null);
  const shownStage = developmentStageForCompany(stageKey, studies);
  const stageLabel = STAGE_LABEL[shownStage]?.[lang] || STAGE_LABEL.unknown[lang];
  const investors = leadInvestors.length ? leadInvestors : row.investors || [];

  useEffect(() => {
    let cancelled = false;
    const needsEnrollmentRefresh = seeded.some(
      (s) => s.enrollmentCount == null && s.studyLength == null,
    );
    if (seeded.length && !needsEnrollmentRefresh) {
      setStudies(seeded);
      setClinicalLoading(false);
      setClinicalError(null);
      return () => {
        cancelled = true;
      };
    }
    setClinicalLoading(true);
    setClinicalError(null);
    (async () => {
      try {
        const pack = await fetchPlatformsCompanyClinical({
          name: row.name,
          companyId: row.id,
          persist: true,
          force: needsEnrollmentRefresh,
        });
        if (cancelled) return;
        if (pack.error && !(pack.studies || []).length) {
          setClinicalError(pack.error);
          setStudies([]);
        } else {
          setStudies(pack.studies || []);
        }
      } catch {
        if (!cancelled) {
          setClinicalError(
            it ? "CT.gov non raggiungibile al momento." : "CT.gov unreachable right now.",
          );
          setStudies([]);
        }
      } finally {
        if (!cancelled) setClinicalLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id, row.name]);

  const [modalityIds, setModalityIds] = useState<string[]>(row.modalities || []);
  const [investments, setInvestments] = useState<PlatformCompanyInvestment[]>(row.investments || []);
  const [totalRaised, setTotalRaised] = useState<string | null>(row.totalRaised || null);
  const [website, setWebsite] = useState<string | null>(row.website || null);
  const [rejectedWebsite, setRejectedWebsite] = useState<string | null>(
    row.rejectedWebsite || null,
  );
  const [rejectedWebsiteHq, setRejectedWebsiteHq] = useState<string | null>(
    row.rejectedWebsiteHq || null,
  );

  useEffect(() => {
    setModalityIds(row.modalities || []);
    setInvestments(row.investments || []);
    setTotalRaised(row.totalRaised || null);
    setWebsite(row.website || null);
    setRejectedWebsite(row.rejectedWebsite || null);
    setRejectedWebsiteHq(row.rejectedWebsiteHq || null);
  }, [
    row.id,
    row.modalities,
    row.investments,
    row.totalRaised,
    row.website,
    row.rejectedWebsite,
    row.rejectedWebsiteHq,
  ]);

  useEffect(() => {
    let cancelled = false;
    // Desk-persisted Gemini stamp = hard cache — never re-query on open.
    if (row.profileGeminiAt) {
      setVp(textOf(row.valueProposition, lang));
      setTech(textOf(row.technology, lang));
      setPipeline(textOf(row.pipeline, lang));
      setLeadCandidate(String(row.leadCandidate || "").trim());
      setStageKey(String(row.developmentStage || "unknown"));
      setMolecularTarget(String(row.molecularTarget || "").trim());
      setMoa(textOf(row.mechanismOfAction, lang));
      setLeadInvestors((row.leadInvestors || row.investors || []).filter(Boolean));
      setModalityIds(row.modalities || []);
      setInvestments(row.investments || []);
      setTotalRaised(row.totalRaised || null);
      setWebsite(row.website || null);
      setRejectedWebsite(row.rejectedWebsite || null);
      setRejectedWebsiteHq(row.rejectedWebsiteHq || null);
      setProfileLoading(false);
      setProfileError(null);
      // Cached Gemini profile — still probe once for a missing website.
      if (!row.website) {
        void (async () => {
          try {
            const pack = await fetchPlatformsCompanyProfile({
              name: row.name,
              companyId: row.id,
              persist: true,
              force: false,
            });
            if (cancelled) return;
            const p = pack.profile || {};
            if (p.website) setWebsite(String(p.website));
            if (p.rejectedWebsite) setRejectedWebsite(String(p.rejectedWebsite));
            if (p.rejectedWebsiteHq) setRejectedWebsiteHq(String(p.rejectedWebsiteHq));
          } catch {
            /* ignore — card already usable */
          }
        })();
      }
      return () => {
        cancelled = true;
      };
    }
    setProfileLoading(true);
    setProfileError(null);
    (async () => {
      try {
        const pack = await fetchPlatformsCompanyProfile({
          name: row.name,
          companyId: row.id,
          persist: true,
          force: false,
        });
        if (cancelled) return;
        if (!pack.ok) {
          setProfileError(
            pack.error === "no_ai_key"
              ? it
                ? "Gemini/AI non configurata — lead investors e pipeline restano da arricchire."
                : "Gemini/AI not configured — lead investors and pipeline stay thin."
              : pack.error || (it ? "Profilo Gemini non disponibile." : "Gemini profile unavailable."),
          );
          return;
        }
        const p = pack.profile || {};
        const nextVp = textOf(
          (p.valueProposition as { en?: string; it?: string } | undefined) || row.valueProposition,
          lang,
        );
        const nextTech = textOf(
          (p.technology as { en?: string; it?: string } | undefined) || row.technology,
          lang,
        );
        const nextPipe = textOf(
          (p.pipeline as { en?: string; it?: string } | undefined) || row.pipeline,
          lang,
        );
        const nextMoa = textOf(
          (p.mechanismOfAction as { en?: string; it?: string } | undefined) ||
            row.mechanismOfAction,
          lang,
        );
        if (nextVp) setVp(nextVp);
        if (nextTech) setTech(nextTech);
        if (nextPipe) setPipeline(nextPipe);
        if (nextMoa) setMoa(nextMoa);
        if (p.leadCandidate) setLeadCandidate(String(p.leadCandidate));
        if (p.developmentStage) setStageKey(String(p.developmentStage));
        if (p.molecularTarget) setMolecularTarget(String(p.molecularTarget).trim());
        if ((p.leadInvestors || []).length) setLeadInvestors(p.leadInvestors || []);
        if (Array.isArray(p.modalities) && p.modalities.length) {
          setModalityIds(p.modalities.map(String));
        }
        if (Array.isArray(p.investments) && p.investments.length) {
          setInvestments(
            p.investments.map((inv) => ({
              round: inv.round ?? null,
              amount: inv.amount || undefined,
              date: inv.date || undefined,
              investors: inv.investors || [],
            })),
          );
        }
        if (p.totalRaised) setTotalRaised(String(p.totalRaised));
        if (p.website) setWebsite(String(p.website));
        if (p.rejectedWebsite) setRejectedWebsite(String(p.rejectedWebsite));
        if (p.rejectedWebsiteHq) setRejectedWebsiteHq(String(p.rejectedWebsiteHq));
      } catch {
        if (!cancelled) {
          setProfileError(
            it ? "Arricchimento profilo non riuscito." : "Profile enrichment failed.",
          );
        }
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id, row.name, lang, row.profileGeminiAt]);

  const fundingRow: PlatformCompany = {
    ...row,
    investments,
    totalRaised,
    leadInvestors: leadInvestors.length ? leadInvestors : row.leadInvestors,
  };

  const hasDeep =
    Boolean(vp) ||
    Boolean(tech) ||
    Boolean(taLabel) ||
    indications.length > 0 ||
    Boolean(indicationText) ||
    founders.length > 0 ||
    team.length > 0 ||
    investments.length > 0 ||
    investors.length > 0 ||
    Boolean(totalRaised) ||
    Boolean(ipText) ||
    patents.length > 0 ||
    stageKey !== "unknown" ||
    Boolean(row.webSnippet);

  const verticalNote =
    String(row.vertical || "") === "platform" && !taLabel
      ? it
        ? "Classificata come platform technology (cue nel nome / family) — non è ancora un’area LOE disease."
        : "Tagged as platform technology (name / family cue) — not a LOE disease area yet."
      : "";

  return (
    <div
      className="session-opening-sheet mt-2 rounded-md border border-slate-200 px-3 py-2"
      onClick={(e) => e.stopPropagation()}
    >
      <Section title={it ? "Registry" : "Registry"}>
        <p className="mb-0 mt-0">
          <span className="font-semibold">{country}</span>
          {row.incorporatedOn ? ` · ${row.incorporatedOn}` : ""}
          {row.status ? ` · ${row.status}` : ""}
          {row.nasdaqTicker ? (
            <>
              {" · "}
              <span
                className="inline-flex items-center gap-0.5 rounded-full border border-indigo-300/80 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-800 align-middle"
                title={
                  row.listedName
                    ? `${row.listedExchange || "NASDAQ"} · ${row.listedName}`
                    : it
                      ? `Quotata Nasdaq · ${row.nasdaqTicker}`
                      : `Nasdaq-listed · ${row.nasdaqTicker}`
                }
              >
                IPO{" "}
                <span className="font-mono font-semibold normal-case tracking-normal">
                  {String(row.nasdaqTicker).toUpperCase()}
                </span>
              </span>
            </>
          ) : null}
        </p>
        {address ? <p className="mb-0 mt-0.5 text-[11px] text-black/75">{address}</p> : null}
        {row.companyNumber ? (
          <p className="mb-0 mt-0.5 font-mono text-[11px] text-black/75">
            {it ? "ID: " : "ID: "}
            {row.href ? (
              <a
                href={row.href}
                target="_blank"
                rel="noreferrer"
                className="text-[rgb(var(--accent))] hover:underline"
              >
                {row.companyNumber}
              </a>
            ) : (
              row.companyNumber
            )}
            {row.href ? (
              <span className="text-black/55">
                {" "}
                ·{" "}
                <a
                  href={row.href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[rgb(var(--accent))] hover:underline"
                >
                  {it ? "Apri registro" : "Open registry"}
                </a>
              </span>
            ) : null}
          </p>
        ) : null}
        {sic.length ? (
          <ul className="mb-0 mt-1 list-none space-y-0.5 p-0 text-[11px] text-black/80">
            {activityLines(sic, lang).map((line) => (
              <li key={line}>
                <span className="font-semibold">{country === "IT" ? "ATECO · " : "SIC · "}</span>
                {line}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mb-0 mt-1 text-[11px] text-black/60">
          <span className="font-semibold text-black/75">{activityLabel}</span>
          {" · "}
          {enrichLabel}
        </p>
      </Section>

      {families.length ? (
        <Section title={it ? "Cue platform (dal nome)" : "Platform cue (from name)"}>
          <ul className="mb-0 mt-0 list-none space-y-0.5 p-0 text-[11.5px]">
            {families.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {verticalNote ? <p className="mb-0 mt-1 text-[11px] text-black/65">{verticalNote}</p> : null}
        </Section>
      ) : verticalNote ? (
        <Section title={it ? "Classificazione" : "Classification"}>
          <p className="mb-0 mt-0 text-[11.5px]">{verticalNote}</p>
        </Section>
      ) : null}

      <div className="mb-2 mt-0 space-y-1">
        {website && startupWebsiteBrandMismatch({ ...row, website }) ? (
          <p className="mb-0 rounded border border-amber-300/80 bg-amber-50 px-2 py-1 text-[11.5px] text-amber-950">
            {it
              ? `Attenzione: il sito collegato parla di «${startupWebsiteBrand({ ...row, website }) || "un brand diverso"}», non della ragione sociale del registro. Purpose / Technology dal sito sono nascosti — match probabilmente sbagliato.`
              : `Warning: the linked site is about “${startupWebsiteBrand({ ...row, website }) || "a different brand"}”, not this registry legal name. Purpose / Technology from that site are hidden — likely a bad match.`}
          </p>
        ) : null}
        <p className="mb-0">
          <span className="text-[10px] font-bold uppercase tracking-wide text-black/45">
            {it ? "Sito web · " : "Website · "}
          </span>
          {website ? (
            <>
              <a
                href={website.startsWith("http") ? website : `https://${website}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[rgb(var(--accent))] hover:underline"
              >
                {website.replace(/^https?:\/\//, "")}
              </a>
              {startupWebsiteBrand({ ...row, website }) ? (
                <span className="ml-1 text-[11.5px] text-black/70">
                  ({it ? "brand pagina" : "page brand"}:{" "}
                  {startupWebsiteBrand({ ...row, website })})
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-black/65">—</span>
          )}
        </p>
        {!website && rejectedWebsite ? (
          <p className="mb-0 text-[11px] text-amber-900">
            {it
              ? `Candidato scartato${rejectedWebsiteHq ? ` (HQ ${String(rejectedWebsiteHq).toUpperCase()})` : ""}: `
              : `Rejected candidate${rejectedWebsiteHq ? ` (HQ ${String(rejectedWebsiteHq).toUpperCase()})` : ""}: `}
            <a
              href={
                rejectedWebsite.startsWith("http")
                  ? rejectedWebsite
                  : `https://${rejectedWebsite}`
              }
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {rejectedWebsite.replace(/^https?:\/\//, "")}
            </a>
            {it
              ? " — non collegato come sito ufficiale (HQ fuori desk UK/IT)."
              : " — not linked as official site (HQ outside UK/IT desk)."}
          </p>
        ) : null}
      </div>

      {profileLoading ? (
        <p className="mb-2 mt-0 text-[11.5px] text-black/65">
          {it
            ? "Gemini: cerco la società e estraggo target, modality, MoA, pipeline…"
            : "Gemini: searching the company and extracting target, modality, MoA, pipeline…"}
        </p>
      ) : null}
      {profileError ? (
        <p className="mb-2 mt-0 text-[11.5px] text-amber-800">{profileError}</p>
      ) : null}

      {(() => {
        const rowWithSite = { ...row, website: website || row.website };
        const brandMismatch = startupWebsiteBrandMismatch(rowWithSite);
        // Wrong-site dumps (e.g. CARTESIAN S.R.L. ← cartesiantherapeutics.com) stay hidden.
        const safeVp = !brandMismatch && vp && !isNarrativeScrap(vp) ? vp : "";
        const safeTech = !brandMismatch && tech && !isNarrativeScrap(tech) ? tech : "";
        const safeMoa = !brandMismatch && moa && !isNarrativeScrap(moa) ? moa : "";
        const safePipe =
          !brandMismatch && pipeline && !isNarrativeScrap(pipeline) ? pipeline : "";
        const safeLead = !brandMismatch ? leadCandidate : "";
        const modalityLabels = modalityIds
          .map((id) => normalizeStartupModalityId(id))
          .filter((id): id is StartupModalityId => Boolean(id))
          .map((id) => STARTUP_MODALITY_LABEL[id]?.[lang] || id);
        const hasFacts =
          Boolean(molecularTarget) ||
          Boolean(safeMoa) ||
          modalityLabels.length > 0 ||
          shownStage !== "unknown";
        if (!hasFacts && !safeVp && !safePipe && !safeTech && !safeLead) return null;
        return (
          <Section title={it ? "Scheda prodotto (Gemini)" : "Product card (Gemini)"} always>
            {hasFacts ? (
              <dl className="mb-2 mt-0 grid gap-1.5 text-[12px] leading-snug sm:grid-cols-2">
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                    Target
                  </dt>
                  <dd className="mb-0 mt-0.5 font-medium text-ink">
                    {molecularTarget || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                    Modality
                  </dt>
                  <dd className="mb-0 mt-0.5 font-medium text-ink">
                    {modalityLabels.length ? modalityLabels.join(" · ") : "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                    MoA
                  </dt>
                  <dd className="mb-0 mt-0.5 font-medium text-ink">{safeMoa || "—"}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                    {it ? "Stadio" : "Stage"}
                  </dt>
                  <dd className="mb-0 mt-0.5 flex flex-wrap items-center gap-1.5">
                    {shownStage === "discovery" || shownStage === "preclinical" ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-950">
                        {stageLabel}
                      </span>
                    ) : shownStage === "unknown" ? (
                      <span className="text-black/65">{stageLabel}</span>
                    ) : (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-rose-950">
                        {stageLabel}
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-700">
                      {companyStageBucketLabel(companyStageBucket(row), lang)}
                    </span>
                  </dd>
                </div>
              </dl>
            ) : null}
            {safeVp ? (
              <p className="mb-0 mt-0">
                <span className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                  {it ? "Scopo · " : "Purpose · "}
                </span>
                {safeVp}
              </p>
            ) : null}
            {safePipe || safeLead ? (
              <div className={`mb-0 ${safeVp ? "mt-1.5" : "mt-0"}`}>
                <p className="mb-0 text-[10px] font-bold uppercase tracking-wide text-black/45">
                  {it ? "Pipeline" : "Pipeline"}
                </p>
                {safePipe ? <p className="mb-0 mt-0.5">{safePipe}</p> : null}
                {safeLead ? (
                  <p className={`mb-0 ${safePipe ? "mt-0.5" : "mt-0.5"}`}>
                    <span className="font-semibold">{it ? "Lead: " : "Lead: "}</span>
                    {safeLead}
                  </p>
                ) : null}
              </div>
            ) : null}
            {safeTech ? (
              <p className={`mb-0 ${safeVp || safePipe || safeLead ? "mt-1.5" : "mt-0"}`}>
                <span className="text-[10px] font-bold uppercase tracking-wide text-black/45">
                  {it ? "Tecnologia · " : "Technology · "}
                </span>
                {safeTech}
              </p>
            ) : null}
          </Section>
        );
      })()}

      {/* Raw homepage scrape only when no safe purpose and site brand matches. */}
      {row.webSnippet &&
      !startupWebsiteBrandMismatch({ ...row, website: website || row.website }) &&
      !(vp && !isNarrativeScrap(vp)) ? (
        <Section title={it ? "Snippet sito (grezzo)" : "Website snippet (raw)"}>
          <p className="mb-0 mt-0 text-[11.5px] text-black/70">{row.webSnippet}</p>
        </Section>
      ) : null}

      {!hasDeep && !profileLoading ? (
        <p className="mb-2 mt-0 text-[11.5px] text-black/70">
          {checked
            ? it
              ? [
                  webDone
                    ? website
                      ? "Sito controllato: poco testo utile per disease/pipeline."
                      : "Sito non trovato (guess dominio / search)."
                    : null,
                  opsDone
                    ? Number(row.opsHitTotal || 0) > 0
                      ? `OPS: ${row.opsHitTotal} hit.`
                      : "OPS: nessun filing a nome company."
                    : null,
                ]
                  .filter(Boolean)
                  .join(" ")
              : [
                  webDone
                    ? website
                      ? "Website checked: little disease/pipeline text."
                      : "No website found (domain guess / search)."
                    : null,
                  opsDone
                    ? Number(row.opsHitTotal || 0) > 0
                      ? `OPS: ${row.opsHitTotal} hit(s).`
                      : "OPS: no filing under the company name."
                    : null,
                ]
                  .filter(Boolean)
                  .join(" ")
            : it
              ? "Profilo approfondito ancora in coda (sito / OPS). I dati registry sopra sono già utilizzabili."
              : "Deep profile still queued (website / OPS). Registry fields above are already usable."}
        </p>
      ) : null}

      <Section title={it ? "Area terapeutica" : "Therapeutic area"}>
        {taLabel ? <p className="mb-0 mt-0">{taLabel}</p> : null}
      </Section>

      <Section title={it ? "Indications" : "Indications"}>
        {indications.length ? (
          <p className="mb-0 mt-0">{indications.join(" · ")}</p>
        ) : indicationText ? (
          <p className="mb-0 mt-0">{indicationText}</p>
        ) : null}
      </Section>

      <Section title={it ? "Studio clinico (CT.gov)" : "Clinical study (CT.gov)"} always>
        {(() => {
          const primary = studies[0] || row.clinicalPrimary || null;
          const phase = String(primary?.phase || "").trim() || "na";
          const completion =
            primary?.primaryCompletion || primary?.completion || null;
          return (
            <p className="mb-2 mt-0 grid gap-1 text-[12px] leading-snug text-slate-800 sm:grid-cols-2">
              <span>
                <span className="font-semibold text-black/55">
                  {it ? "Phase (CT.gov): " : "Phase (CT.gov): "}
                </span>
                {phase}
              </span>
              <span>
                <span className="font-semibold text-black/55">
                  {it ? "Completion date: " : "Completion date: "}
                </span>
                {completion ? fmtClinicalDate(completion) : "na"}
              </span>
            </p>
          );
        })()}
        {!clinicalLoading && !clinicalError && !studies.length ? (
          <p className="mb-0 mt-0 text-[11.5px] text-black/70">
            {it
              ? "Nessuno studio CT.gov come sponsor/lead per questa società — niente tag Phase/Clinical rosa senza NCT."
              : "No CT.gov study with this company as sponsor/lead — no rose Phase/Clinical tag without an NCT."}
          </p>
        ) : (
          <ClinicalStudiesBlock
            it={it}
            studies={studies}
            loading={clinicalLoading}
            error={clinicalError}
          />
        )}
      </Section>

      <Section title={it ? "Lead investors" : "Lead investors"} always>
        {investors.length ? (
          <p className="mb-0 mt-0">{investors.join(" · ")}</p>
        ) : null}
      </Section>

      <Section title={it ? "Founders / officers" : "Founders / officers"}>
        {founders.length ? (
          <ul className="mb-0 mt-0 list-none space-y-0.5 p-0">
            {founders.map((p) => (
              <li key={p.name}>{personLine(p)}</li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title={it ? "Team" : "Team"}>
        {team.length ? (
          <ul className="mb-0 mt-0 list-none space-y-0.5 p-0">
            {team.map((p) => (
              <li key={p.name}>{personLine(p)}</li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title={it ? "Investments" : "Investments"} always>
        <p className="mb-1 mt-0 grid gap-1 text-[12px] leading-snug text-slate-800 sm:grid-cols-2">
          <span>
            <span className="font-semibold text-black/55">
              {it ? "Ultima series: " : "Last series: "}
            </span>
            {companyLastFundingSeries(fundingRow)}
          </span>
          <span>
            <span className="font-semibold text-black/55">
              {it ? "Capitale raccolto: " : "Total raised: "}
            </span>
            {totalRaised?.trim() || companyTotalRaisedLabel(fundingRow)}
          </span>
        </p>
        {investments.length ? (
          <ul className="mb-0 mt-0 list-none space-y-0.5 p-0">
            {investments.map((inv, idx) => (
              <li key={`${inv.amount || ""}-${idx}`}>{investmentLine(inv, it)}</li>
            ))}
          </ul>
        ) : (
          <p className="mb-0 mt-0 text-[11.5px] text-black/65">
            {it ? "Nessun round dettagliato (na)." : "No detailed rounds (na)."}
          </p>
        )}
      </Section>

      <Section title="IP">
        {ipText ? <p className="mb-1.5 mt-0">{ipText}</p> : null}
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
        ) : !ipText ? (
          <p className="mb-0 mt-0 text-[11.5px] text-black/70">
            {row.opsCheckedAt
              ? it
                ? "Nessun filing OPS a nome company."
                : "No OPS filing under the company name yet."
              : it
                ? "Bridge OPS non ancora eseguito."
                : "OPS bridge not run yet."}
          </p>
        ) : null}
      </Section>

      <DealflowMigrateButton
        it={it}
        draft={draftFromCompany(
          {
            ...row,
            technology: tech
              ? { en: tech, it: tech }
              : row.technology,
            modalities: modalityIds.length ? modalityIds : row.modalities,
            developmentStage: shownStage || row.developmentStage,
            valueProposition: vp ? { en: vp, it: vp } : row.valueProposition,
          },
          lang,
        )}
      />
    </div>
  );
}
