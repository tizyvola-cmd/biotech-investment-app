/**
 * Expanded newco card body — registry pack always visible, then enriched sections.
 */
import type { ReactNode } from "react";
import type {
  PlatformCompany,
  PlatformCompanyInvestment,
  PlatformCompanyPerson,
  PlatformFamilyId,
} from "../sheet/modalityPlatformPatentScreen";
import {
  PLATFORM_FAMILY_LABEL,
  PLATFORM_FAMILY_SHORT,
} from "../sheet/modalityPlatformPatentScreen";
import {
  STARTUP_ACTIVITY_LABEL,
  STARTUP_AREA_LABEL,
  classifyStartupActivityKind,
  type StartupAreaId,
} from "../sheet/platformStartupVerticals";

function textOf(value: { en: string; it: string } | undefined, lang: "en" | "it"): string {
  if (!value) return "";
  return value[lang] || value.en || "";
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  if (children === null || children === undefined || children === false || children === "") {
    return null;
  }
  return (
    <div className="mb-2 last:mb-0">
      <p className="mb-0.5 mt-0 text-[10px] font-semibold uppercase tracking-wide text-black/55">
        {title}
      </p>
      <div className="text-[12px] leading-relaxed text-black">{children}</div>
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
  const investments = row.investments || [];
  const investors = row.investors || [];
  const indications = row.indications || [];
  const stageKey = String(row.developmentStage || "unknown");
  const stageLabel = STAGE_LABEL[stageKey]?.[lang] || STAGE_LABEL.unknown[lang];
  const taId = AREA_ID_ALIAS[String(row.therapeuticArea || row.vertical || "")] || area || null;
  const taLabel = taId ? STARTUP_AREA_LABEL[taId][lang] : "";
  const vp = textOf(row.valueProposition, lang);
  const tech = textOf(row.technology, lang);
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
    Boolean(row.totalRaised) ||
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

      {row.website ? (
        <p className="mb-2 mt-0">
          <a
            href={row.website}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[rgb(var(--accent))] hover:underline"
          >
            {row.website.replace(/^https?:\/\//, "")}
          </a>
        </p>
      ) : null}

      {row.webSnippet ? (
        <Section title={it ? "Snippet sito" : "Website snippet"}>
          <p className="mb-0 mt-0 text-[11.5px] text-black/85">{row.webSnippet}</p>
        </Section>
      ) : null}

      {!hasDeep ? (
        <p className="mb-2 mt-0 text-[11.5px] text-black/70">
          {checked
            ? it
              ? [
                  webDone
                    ? row.website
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
                    ? row.website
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

      <Section title={it ? "Value proposition" : "Value proposition"}>
        {vp ? <p className="mb-0 mt-0">{vp}</p> : null}
      </Section>

      <Section title={it ? "Technology" : "Technology"}>
        {tech ? <p className="mb-0 mt-0">{tech}</p> : null}
      </Section>

      <Section title={it ? "Stadio di sviluppo" : "Development stage"}>
        {stageKey !== "unknown" ? <p className="mb-0 mt-0">{stageLabel}</p> : null}
      </Section>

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

      <Section title={it ? "Investments" : "Investments"}>
        {row.totalRaised ? (
          <p className="mb-1 mt-0">
            <span className="font-semibold">{it ? "Raccolto: " : "Raised: "}</span>
            {row.totalRaised}
          </p>
        ) : null}
        {investments.length ? (
          <ul className="mb-0 mt-0 list-none space-y-0.5 p-0">
            {investments.map((inv, idx) => (
              <li key={`${inv.amount || ""}-${idx}`}>{investmentLine(inv, it)}</li>
            ))}
          </ul>
        ) : null}
        {!investments.length && investors.length ? (
          <p className="mb-0 mt-0">
            <span className="font-semibold">{it ? "Investitori: " : "Investors: "}</span>
            {investors.join(", ")}
          </p>
        ) : investors.length && investments.length ? (
          <p className="mb-0 mt-1 text-black/80">
            <span className="font-semibold">{it ? "Investitori: " : "Investors: "}</span>
            {investors.join(", ")}
          </p>
        ) : null}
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
    </div>
  );
}
