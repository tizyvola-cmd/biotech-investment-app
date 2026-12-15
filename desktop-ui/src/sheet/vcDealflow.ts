/**
 * VC Dealflow — types, column prefs, Deepdive → row mapping, desk search.
 * Persist rows via `/api/vc/dealflow` (SQLite). Column order in localStorage.
 */
import {
  deskCompanies,
  deskPeopleForFamily,
  modalitiesOfPatent,
  PLATFORM_FAMILY_SHORT,
  PLATFORM_MODALITY_SHORT,
  profileForInventor,
  type PlatformCompany,
  type PlatformInventorRow,
  type PlatformPaper,
  type PlatformPatent,
} from "./modalityPlatformPatentScreen";
import {
  STARTUP_AREA_LABEL,
  STARTUP_MODALITY_LABEL,
  normalizeStartupModalityId,
  type StartupAreaId,
} from "./platformStartupVerticals";
import {
  DEFAULT_TABLE_VIEW_PREFS,
  loadTableViewPrefs,
  saveTableViewPrefs,
  type TableViewPrefs,
} from "./tableViewPrefs";

export const DEALFLOW_STATUSES = ["portfolio", "closed", "open", "in dd"] as const;
export type DealflowStatus = (typeof DEALFLOW_STATUSES)[number];

export type DealflowRow = {
  id: string;
  df_name: string;
  founder: string;
  technology: string;
  modality: string;
  stage_of_dev: string;
  area: string;
  indication: string;
  email: string;
  contacted: boolean;
  status: DealflowStatus;
  university: string;
  source_kind?: string;
  source_id?: string;
  created_at?: string;
  updated_at?: string;
};

/** Payload for create / migrate (contacted omitted → false/empty for user). */
export type DealflowDraft = {
  df_name?: string;
  founder?: string;
  technology?: string;
  modality?: string;
  stage_of_dev?: string;
  area?: string;
  indication?: string;
  email?: string;
  contacted?: boolean | null;
  status?: DealflowStatus;
  university?: string;
  source_kind?: string;
  source_id?: string;
};

export const DEALFLOW_COLUMNS = [
  "df_name",
  "founder",
  "technology",
  "modality",
  "stage_of_dev",
  "area",
  "indication",
  "email",
  "university",
  "contacted",
  "status",
] as const;

export type DealflowColumnId = (typeof DEALFLOW_COLUMNS)[number];

export const DEALFLOW_COLUMN_LABEL: Record<
  DealflowColumnId,
  { en: string; it: string }
> = {
  df_name: { en: "DF Name", it: "DF Name" },
  founder: { en: "Founder", it: "Founder" },
  technology: { en: "Technology", it: "Technology" },
  modality: { en: "Modality", it: "Modality" },
  stage_of_dev: { en: "Stage of dev", it: "Stage of dev" },
  area: { en: "Area", it: "Area" },
  indication: { en: "Indication", it: "Indication" },
  email: { en: "E-mail", it: "E-mail" },
  university: { en: "Origin university", it: "Università di origine" },
  contacted: { en: "Contacted?", it: "Contacted?" },
  status: { en: "Status", it: "Status" },
};

const SHEET_ID = "vc_dealflow";

export function loadDealflowColumnOrder(): DealflowColumnId[] {
  const prefs = loadTableViewPrefs(SHEET_ID);
  const allowed = new Set<string>(DEALFLOW_COLUMNS);
  const order: DealflowColumnId[] = [];
  for (const col of prefs.columnOrder) {
    if (allowed.has(col) && !order.includes(col as DealflowColumnId)) {
      order.push(col as DealflowColumnId);
    }
  }
  for (const col of DEALFLOW_COLUMNS) {
    if (!order.includes(col)) order.push(col);
  }
  return order;
}

export function saveDealflowColumnOrder(order: DealflowColumnId[]): void {
  const prefs: TableViewPrefs = {
    ...DEFAULT_TABLE_VIEW_PREFS,
    ...loadTableViewPrefs(SHEET_ID),
    columnOrder: [...order],
  };
  saveTableViewPrefs(SHEET_ID, prefs);
}

export function moveDealflowColumn(
  order: DealflowColumnId[],
  fromId: DealflowColumnId,
  toId: DealflowColumnId,
): DealflowColumnId[] {
  if (fromId === toId) return order;
  const next = [...order];
  const from = next.indexOf(fromId);
  const to = next.indexOf(toId);
  if (from < 0 || to < 0) return order;
  next.splice(from, 1);
  next.splice(to, 0, fromId);
  return next;
}

function textOf(
  value: { en?: string; it?: string } | string | null | undefined,
  lang: "en" | "it",
): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  return String((lang === "it" ? value.it || value.en : value.en || value.it) || "").trim();
}

function joinUnique(parts: Array<string | null | undefined>, sep = " · "): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const t = String(part || "").trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.join(sep);
}

function areaLabel(raw: string | null | undefined, lang: "en" | "it"): string {
  const id = String(raw || "").trim();
  if (!id) return "";
  const known = STARTUP_AREA_LABEL[id as StartupAreaId];
  if (known) return known[lang] || known.en;
  if (id === "platform") return lang === "it" ? "Platform" : "Platform";
  return id;
}

function modalityLabels(
  ids: Array<string | null | undefined> | null | undefined,
  lang: "en" | "it",
): string {
  if (!ids?.length) return "";
  const labels: string[] = [];
  for (const raw of ids) {
    const id = String(raw || "").trim();
    if (!id) continue;
    const startupId = normalizeStartupModalityId(id);
    if (startupId && STARTUP_MODALITY_LABEL[startupId]) {
      labels.push(STARTUP_MODALITY_LABEL[startupId][lang] || STARTUP_MODALITY_LABEL[startupId].en);
      continue;
    }
    const short = PLATFORM_MODALITY_SHORT[id as keyof typeof PLATFORM_MODALITY_SHORT];
    if (short) {
      labels.push(short[lang] || short.en);
      continue;
    }
    labels.push(id);
  }
  return joinUnique(labels);
}

function familyLabels(
  ids: Array<string | null | undefined> | null | undefined,
  lang: "en" | "it",
): string {
  if (!ids?.length) return "";
  return joinUnique(
    ids.map((id) => {
      const key = String(id || "").trim();
      const short = PLATFORM_FAMILY_SHORT[key as keyof typeof PLATFORM_FAMILY_SHORT];
      return short ? short[lang] || short.en : key;
    }),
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
};

function stageLabel(raw: string | null | undefined, lang: "en" | "it"): string {
  const key = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!key || key === "unknown") return "";
  return STAGE_LABEL[key]?.[lang] || STAGE_LABEL[key]?.en || String(raw || "").trim();
}

function emptyDraft(partial: DealflowDraft): DealflowDraft {
  const { contacted: contactedIn, status: statusIn, ...rest } = partial;
  return {
    df_name: "",
    founder: "",
    technology: "",
    modality: "",
    stage_of_dev: "",
    area: "",
    indication: "",
    email: "",
    university: "",
    ...rest,
    // contacted stays empty for the user unless explicitly set true
    contacted: contactedIn === true ? true : null,
    status: statusIn && DEALFLOW_STATUSES.includes(statusIn) ? statusIn : "open",
  };
}

export function draftFromCompany(
  row: PlatformCompany,
  lang: "en" | "it" = "en",
): DealflowDraft {
  const founders = (row.founders || [])
    .map((p) => String(p?.name || "").trim())
    .filter(Boolean);
  const tech =
    textOf(row.technology, lang) ||
    familyLabels(row.families || row.techHints || [], lang);
  const indication =
    textOf(row.indication, lang) ||
    joinUnique(row.indications || []);
  return emptyDraft({
    df_name: String(row.name || "").trim(),
    founder: joinUnique(founders),
    technology: tech,
    modality: modalityLabels(row.modalities || [], lang),
    stage_of_dev: stageLabel(row.developmentStage, lang),
    area: areaLabel(row.therapeuticArea || row.vertical, lang),
    indication,
    email: "",
    university: String(row.universityName || "").trim(),
    source_kind: "company",
    source_id: String(row.id || "").trim(),
  });
}

export function draftFromPatent(
  patent: PlatformPatent,
  opts?: {
    lang?: "en" | "it";
    universityName?: string;
    founder?: string;
  },
): DealflowDraft {
  const lang = opts?.lang || "en";
  const spinName = "";
  const tech =
    textOf(patent.technology, lang) || familyLabels(patent.families || [], lang);
  const mods = modalitiesOfPatent(patent);
  return emptyDraft({
    df_name: textOf(patent.short, lang) || String(patent.title || "").trim() || spinName,
    founder: String(opts?.founder || "").trim(),
    technology: tech,
    modality: modalityLabels(mods, lang),
    stage_of_dev: "",
    area: "",
    indication: textOf(patent.indication, lang),
    email: "",
    university: String(opts?.universityName || "").trim(),
    source_kind: "patent",
    source_id: String(patent.number || "").trim(),
  });
}

export function draftFromPaper(
  paper: PlatformPaper,
  opts?: {
    lang?: "en" | "it";
    universityName?: string;
    indication?: string;
    technology?: string;
    modality?: string;
    area?: string;
  },
): DealflowDraft {
  const lang = opts?.lang || "en";
  const founder =
    String(paper.correspondingAuthor || "").trim() ||
    String(paper.firstAuthor || "").trim();
  return emptyDraft({
    df_name: String(paper.title || "").trim(),
    founder,
    technology: String(opts?.technology || "").trim(),
    modality: String(opts?.modality || "").trim(),
    stage_of_dev: "",
    area: String(opts?.area || "").trim(),
    indication: String(opts?.indication || "").trim() || textOf(paper.note, lang),
    email: "",
    university: String(opts?.universityName || "").trim(),
    source_kind: "paper",
    source_id: String(paper.href || paper.title || "").trim(),
  });
}

export function draftFromPerson(
  person: PlatformInventorRow,
  lang: "en" | "it" = "en",
): DealflowDraft {
  const profile = profileForInventor(person.id);
  const startups = profile?.startups || [];
  const founderStartup = startups.find((s) => s.founder);
  const patent = person.patents[0];
  const paper = person.papers[0];
  const base = patent
    ? draftFromPatent(patent, {
        lang,
        universityName: person.university.name,
        founder: person.name,
      })
    : paper
      ? draftFromPaper(paper, { lang, universityName: person.university.name })
      : emptyDraft({
          founder: person.name,
          university: person.university.name,
        });
  return emptyDraft({
    ...base,
    df_name:
      founderStartup?.name ||
      startups[0]?.name ||
      base.df_name ||
      "",
    founder: person.name,
    email: profile?.email || "",
    university: person.university.name,
    source_kind: "person",
    source_id: person.id,
  });
}

export type DealflowSearchHit = {
  id: string;
  kind: "person" | "company" | "patent" | "paper" | "technology";
  label: string;
  detail: string;
  draft: DealflowDraft;
};

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchesQuery(hay: string, q: string): boolean {
  if (!q) return false;
  const h = norm(hay);
  const parts = q.split(/\s+/).filter(Boolean);
  return parts.every((p) => h.includes(p));
}

/** Search desk people / IP authors / companies / technology names for Add entry. */
export function searchDealflowSources(
  query: string,
  lang: "en" | "it" = "en",
  limit = 24,
): DealflowSearchHit[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const hits: DealflowSearchHit[] = [];
  const seen = new Set<string>();

  const push = (hit: DealflowSearchHit) => {
    if (hits.length >= limit) return;
    if (seen.has(hit.id)) return;
    seen.add(hit.id);
    hits.push(hit);
  };

  for (const person of deskPeopleForFamily("all")) {
    if (hits.length >= limit) break;
    const blob = [
      person.name,
      person.university.name,
      ...person.patents.map((p) => p.title),
      ...person.papers.map((p) => p.title),
    ].join(" ");
    if (!matchesQuery(blob, q) && !matchesQuery(person.name, q)) continue;
    push({
      id: `person:${person.id}`,
      kind: "person",
      label: person.name,
      detail: person.university.name,
      draft: draftFromPerson(person, lang),
    });
  }

  for (const company of deskCompanies()) {
    if (hits.length >= limit) break;
    const founders = (company.founders || []).map((p) => p.name).join(" ");
    const blob = [company.name, founders, textOf(company.technology, lang), company.universityName].join(
      " ",
    );
    if (!matchesQuery(blob, q)) continue;
    push({
      id: `company:${company.id}`,
      kind: "company",
      label: company.name,
      detail: joinUnique([company.universityName, founders]),
      draft: draftFromCompany(company, lang),
    });
  }

  for (const person of deskPeopleForFamily("all")) {
    if (hits.length >= limit) break;
    for (const patent of person.patents) {
      if (hits.length >= limit) break;
      const tech = textOf(patent.technology, lang);
      const blob = [patent.title, patent.number, tech, ...(patent.inventors || [])].join(" ");
      if (!matchesQuery(blob, q)) continue;
      push({
        id: `patent:${patent.number}`,
        kind: "patent",
        label: patent.title,
        detail: joinUnique([patent.number, person.university.name, tech]),
        draft: draftFromPatent(patent, {
          lang,
          universityName: person.university.name,
          founder: person.name,
        }),
      });
      if (tech && matchesQuery(tech, q)) {
        push({
          id: `tech:${patent.number}`,
          kind: "technology",
          label: tech.slice(0, 120),
          detail: joinUnique([patent.title, person.university.name]),
          draft: draftFromPatent(patent, {
            lang,
            universityName: person.university.name,
            founder: person.name,
          }),
        });
      }
    }
    for (const paper of person.papers) {
      if (hits.length >= limit) break;
      const authors = [
        paper.firstAuthor,
        paper.correspondingAuthor,
        paper.authors,
      ]
        .filter(Boolean)
        .join(" ");
      const blob = [paper.title, authors, person.university.name].join(" ");
      if (!matchesQuery(blob, q)) continue;
      push({
        id: `paper:${paper.href || paper.title}`,
        kind: "paper",
        label: paper.title,
        detail: joinUnique([authors, person.university.name]),
        draft: draftFromPaper(paper, {
          lang,
          universityName: person.university.name,
        }),
      });
    }
  }

  return hits;
}

export function draftToCreateBody(draft: DealflowDraft): Record<string, unknown> {
  return {
    df_name: draft.df_name || "",
    founder: draft.founder || "",
    technology: draft.technology || "",
    modality: draft.modality || "",
    stage_of_dev: draft.stage_of_dev || "",
    area: draft.area || "",
    indication: draft.indication || "",
    email: draft.email || "",
    // contacted left unset / false — user fills on Dealflow tab
    contacted: false,
    status: draft.status && DEALFLOW_STATUSES.includes(draft.status) ? draft.status : "open",
    university: draft.university || "",
    source_kind: draft.source_kind || "",
    source_id: draft.source_id || "",
  };
}
