import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchJobSearchBrief,
  fetchJobSearchMatches,
  fetchJobSearchStatus,
  jobSearchBuildBrief,
  jobSearchBuildProfile,
  jobSearchGenerate,
  jobSearchPatchMatch,
  jobSearchRun,
  jobSearchUploadCv,
  type JobSearchBrief,
  type JobSearchMatch,
  type JobSearchStatus,
} from "../api/supernova";

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const i = result.indexOf(",");
      resolve(i >= 0 ? result.slice(i + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function milanTone(v: string | null | undefined): string {
  const s = String(v || "").toLowerCase();
  if (s === "yes" || s === "hybrid") return "text-positive";
  if (s === "partial") return "text-[rgb(var(--warn))]";
  if (s === "no") return "text-negative";
  return "text-ink-muted";
}

function cleanLocation(loc: string | null | undefined): string {
  if (!loc) return "";
  return loc
    .replace(/\d+\s*(minute|hour|day|week|month)s?\s+ago.*$/i, "")
    .replace(/\bActively\b.*$/i, "")
    .replace(/\bBe an\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[·,]\s*$/, "");
}

function workplaceLabel(
  workplace: string | null | undefined,
  milanCompat: string | null | undefined,
  officeDays: string | null | undefined,
  it: boolean
): string {
  const w = String(workplace || "").toLowerCase();
  const m = String(milanCompat || "").toLowerCase();
  let base = "";
  if (w.includes("hybrid") || m === "hybrid" || m === "partial") {
    base = it ? "Ibrido" : "Hybrid";
  } else if (w.includes("remote") || m === "yes") {
    base = it ? "Remoto" : "Remote";
  } else if (w.includes("onsite") || w.includes("on-site") || w.includes("office")) {
    base = it ? "In sede" : "On-site";
  } else if (m === "no") {
    base = it ? "In sede" : "On-site";
  } else {
    base = it ? "Modalità non chiara" : "Work mode unclear";
  }
  const days = (officeDays || "").trim();
  if (days && (base === "Hybrid" || base === "Ibrido")) {
    return `${base} (${days})`;
  }
  return base;
}

function romeYmd(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function isPostedTodayRome(postedAt: string | null | undefined): boolean {
  if (!postedAt) return false;
  const d = new Date(postedAt);
  if (Number.isNaN(d.getTime())) return false;
  return romeYmd(d) === romeYmd();
}

function formatRomeDayLabel(it: boolean): string {
  try {
    return new Intl.DateTimeFormat(it ? "it-IT" : "en-GB", {
      timeZone: "Europe/Rome",
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(new Date());
  } catch {
    return romeYmd();
  }
}

const DISMISSED_SESSION_KEY = "supernova.jobsearch.dismissedIds";

function isEliminatedStatus(status: string | null | undefined): boolean {
  const s = String(status || "").toLowerCase();
  return s === "dismissed" || s === "delisted";
}

function readSessionDismissedIds(): Set<number> {
  try {
    const raw = sessionStorage.getItem(DISMISSED_SESSION_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .map((x) => Number(x))
        .filter((n) => Number.isFinite(n) && n > 0)
    );
  } catch {
    return new Set();
  }
}

function writeSessionDismissedIds(ids: Set<number>) {
  try {
    sessionStorage.setItem(DISMISSED_SESSION_KEY, JSON.stringify([...ids]));
  } catch {
    /* private mode / quota — SQLite dismiss still persists */
  }
}

function rememberSessionDismiss(id: number) {
  const next = readSessionDismissedIds();
  next.add(id);
  writeSessionDismissedIds(next);
}

/** Drop eliminated rows; default main list is non-dismissed only. */
function filterActiveMatches(
  rows: JobSearchMatch[],
  sessionDismissed: Set<number>
): JobSearchMatch[] {
  return rows.filter((r) => {
    if (sessionDismissed.has(r.id)) return false;
    if (isEliminatedStatus(r.status)) return false;
    return true;
  });
}

export function JobSearchPage({ it = false }: { it?: boolean }) {
  const [status, setStatus] = useState<JobSearchStatus | null>(null);
  const [matches, setMatches] = useState<JobSearchMatch[]>([]);
  const [brief, setBrief] = useState<JobSearchBrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(21);
  const [indeed, setIndeed] = useState(true);
  const [linkedin, setLinkedin] = useState(true);
  const [geminiWeb, setGeminiWeb] = useState(true);
  const [webDiscovery, setWebDiscovery] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [factsPreview, setFactsPreview] = useState<Record<string, unknown>[]>([]);
  const [kwModal, setKwModal] = useState<JobSearchMatch | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sessionDismissed = readSessionDismissedIds();
      const [st, m, b] = await Promise.all([
        fetchJobSearchStatus(),
        fetchJobSearchMatches({ limit: 200 }),
        fetchJobSearchBrief().catch(() => ({ ok: false, brief: null })),
      ]);
      setStatus(st);
      // Backend omits dismissed/excluded; session set covers same-tab Reload races.
      setMatches(filterActiveMatches(m.matches ?? [], sessionDismissed));
      setBrief(b.brief ?? null);
      if (!st.ok && st.error) setError(st.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onFiles = useCallback(
    async (files: FileList | File[] | null) => {
      const file = files?.[0];
      if (!file) return;
      const lower = file.name.toLowerCase();
      if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
        setError(it ? "Solo PDF o DOCX." : "PDF or DOCX only.");
        return;
      }
      setBusy("upload");
      setError(null);
      try {
        const b64 = await fileToBase64(file);
        await jobSearchUploadCv({ filename: file.name, file_base64: b64 });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(null);
      }
    },
    [it, refresh]
  );

  const buildProfile = useCallback(async () => {
    setBusy("profile");
    setError(null);
    try {
      const res = await jobSearchBuildProfile();
      setFactsPreview((res.facts_preview as Record<string, unknown>[]) ?? []);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [refresh]);

  const buildBrief = useCallback(async () => {
    setBusy("brief");
    setError(null);
    try {
      const res = await jobSearchBuildBrief();
      setBrief(res.brief ?? null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [refresh]);

  const runSearch = useCallback(async () => {
    setBusy("run");
    setError(null);
    try {
      if (!brief) {
        try {
          const res = await jobSearchBuildBrief();
          setBrief(res.brief ?? null);
        } catch {
          /* pipeline can still fall back to heuristic */
        }
      }
      const res = await jobSearchRun({
        days,
        indeed,
        linkedin,
        gemini_web: geminiWeb,
        web_discovery: webDiscovery,
      });
      if (res.brief) setBrief(res.brief);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(
        /timeout|abort|524|took too long/i.test(msg)
          ? it
            ? "Ricerca interrotta dal timeout di rete — ricarico le offerte già in database."
            : "Search hit a network timeout — reloading vacancies already in the database."
          : msg
      );
    } finally {
      setBusy(null);
      // Always reload matches so vacancies stay visible even if run timed out.
      try {
        await refresh();
      } catch {
        /* keep prior rows */
      }
    }
  }, [brief, days, indeed, it, linkedin, geminiWeb, webDiscovery, refresh]);

  const generateTop = useCallback(async () => {
    setBusy("generate");
    setError(null);
    try {
      const ids = [...selected];
      if (ids.length === 1) {
        await jobSearchGenerate({ job_id: ids[0], skip_pagecheck: true });
      } else {
        await jobSearchGenerate({ top: Math.min(10, Math.max(ids.length, 5)), skip_pagecheck: true });
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [refresh, selected]);

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setStatusFor = async (id: number, nextStatus: string) => {
    try {
      if (isEliminatedStatus(nextStatus)) {
        rememberSessionDismiss(id);
        await jobSearchPatchMatch(id, {
          dismiss: true,
          excluded: true,
          status: "dismissed",
        });
        setMatches((rows) => rows.filter((r) => r.id !== id));
        setSelected((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        return;
      }
      await jobSearchPatchMatch(id, { status: nextStatus });
      setMatches((rows) =>
        rows.map((r) => (r.id === id ? { ...r, status: nextStatus } : r))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const dismissMatch = async (id: number) => {
    // Hide immediately for this session, then persist to SQLite.
    rememberSessionDismiss(id);
    setMatches((rows) => rows.filter((r) => r.id !== id));
    setSelected((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    try {
      await jobSearchPatchMatch(id, {
        dismiss: true,
        excluded: true,
        status: "dismissed",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      // Keep hidden in-session even if the PATCH fails; Reload still uses session set.
    }
  };

  const cvLabel = status?.cv?.present
    ? status.cv.name ?? "CV"
    : it
      ? "Nessun CV"
      : "No CV yet";

  const sorted = useMemo(() => {
    const sessionDismissed = readSessionDismissedIds();
    return filterActiveMatches(matches, sessionDismissed).sort(
      (a, b) => (b.score ?? 0) - (a.score ?? 0)
    );
  }, [matches]);

  const todayMatches = useMemo(
    () => sorted.filter((m) => isPostedTodayRome(m.posted_at)),
    [sorted]
  );

  const olderMatches = useMemo(
    () => sorted.filter((m) => !isPostedTodayRome(m.posted_at)),
    [sorted]
  );

  const roles = useMemo(() => {
    const list = [...(brief?.roles ?? [])];
    list.sort(
      (a, b) =>
        (a.fit_rank ?? 99) - (b.fit_rank ?? 99) ||
        (b.fit_score ?? 0) - (a.fit_score ?? 0)
    );
    return list;
  }, [brief]);

  const renderVacancyCard = (row: JobSearchMatch, idx: number) => {
    const loc = cleanLocation(row.location);
    const mode = workplaceLabel(
      row.workplace,
      row.milan_compat,
      row.office_days,
      it
    );
    return (
      <li
        key={row.id}
        className="relative rounded-md border border-[rgb(var(--border))]/40 bg-[rgb(var(--bg-deep))]/40 px-3 py-2.5 pr-9"
      >
        <button
          type="button"
          className="absolute top-1.5 right-1.5 w-6 h-6 flex items-center justify-center text-ink-muted hover:text-negative hover:bg-surface/80 rounded"
          title={it ? "Delista (poco interesse)" : "Delist (low interest)"}
          aria-label={it ? "Delista offerta" : "Delist opportunity"}
          onClick={() => void dismissMatch(row.id)}
        >
          ×
        </button>
        <div className="flex flex-wrap items-start gap-2 justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="checkbox"
                checked={selected.has(row.id)}
                onChange={() => toggleSelect(row.id)}
              />
              <span className="text-[10px] text-ink-muted tabular-nums">
                #{idx + 1}
              </span>
              <span className="text-xs font-semibold tabular-nums">
                {Number(row.score ?? 0).toFixed(1)}
              </span>
              {row.life_sciences ? (
                <span
                  className="inline-flex items-center text-[rgb(var(--positive))]"
                  title="Biotech / pharma / life sciences"
                  aria-label="Life sciences"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden
                  >
                    <path
                      d="M5 19c8-1 12-7 14-14-7 2-13 6-14 14Z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M8.5 15.5c2.2-2.4 4.8-4.2 8-5.5"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              ) : null}
              <span className="text-sm font-medium">{row.title}</span>
              <span className="text-[10px] text-ink-muted">{row.source || ""}</span>
            </div>
            <p className="text-[11px] text-ink-muted mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
              {row.company ? (
                <span>
                  <span className="opacity-70">
                    {it ? "Società" : "Company"}:{" "}
                  </span>
                  {row.company}
                </span>
              ) : null}
              {loc ? (
                <span>
                  <span className="opacity-70">
                    {it ? "Sede" : "Location"}:{" "}
                  </span>
                  {loc}
                </span>
              ) : null}
              <span className={milanTone(row.milan_compat)}>
                <span className="opacity-70 text-ink-muted">
                  {it ? "Impegno" : "Work"}:{" "}
                </span>
                {mode}
              </span>
            </p>
            <p className="text-[11px] mt-1.5 leading-snug">
              <span className="text-ink-muted font-medium">
                {it ? "Ruolo" : "Role"}:{" "}
              </span>
              {row.role_summary ||
                (it
                  ? "Summary non ancora disponibile — rilancia la ricerca."
                  : "Summary not available yet — re-run search.")}
            </p>
            <p className="text-[11px] mt-1 leading-snug">
              <span className="text-ink-muted font-medium">
                {it ? "Profilo candidato" : "Candidate profile"}:{" "}
              </span>
              {row.candidate_profile_summary ||
                row.profile_fit_summary ||
                (it
                  ? "Profilo non descritto nello snippet pubblico."
                  : "Profile not stated in the public snippet.")}
            </p>
            {row.main_gap &&
            !["none obvious", "none"].includes(
              String(row.main_gap).toLowerCase()
            ) ? (
              <p className="text-[10px] text-ink-muted mt-1">
                {it ? "Gap" : "Gap"}: {row.main_gap}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <button
              type="button"
              className="btn-ghost text-[11px] py-0.5 px-2"
              onClick={() => setKwModal(row)}
            >
              Keyword
            </button>
            <select
              className="input text-[11px] py-0.5"
              value={row.status || "new"}
              onChange={(e) => void setStatusFor(row.id, e.target.value)}
            >
              <option value="new">new</option>
              <option value="shortlisted">shortlisted</option>
              <option value="applied">applied</option>
              <option value="interview">interview</option>
              <option value="rejected">rejected</option>
            </select>
            {row.url ? (
              <a
                href={row.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent underline text-xs"
              >
                open
              </a>
            ) : null}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col w-full overflow-hidden bg-[rgb(var(--bg-deep))]">
      <header className="shrink-0 border-b border-[rgb(var(--border))]/50 px-5 py-4">
        <h1 className="text-xl font-semibold tracking-tight">JobSearch</h1>
        <p className="text-sm text-ink-muted mt-0.5 max-w-3xl">
          {it
            ? "Prima i ruoli più in linea col CV e le keyword ATS, poi ricerca su board ATS + Indeed (+ LinkedIn se attivi). Gemini valuta il fit: non è una bacheca annunci."
            : "First: strongest CV-fit roles + ATS keywords. Then search ATS boards + Indeed (+ LinkedIn if enabled). Gemini scores fit — it is not a job board."}
        </p>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start gap-3">
          <section
            className={`w-[17.5rem] shrink-0 rounded-lg border border-dashed px-3 py-2.5 text-left transition ${
              dragOver
                ? "border-accent bg-accent/10"
                : "border-[rgb(var(--border))] bg-surface/40"
            }`}
            onDragEnter={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void onFiles(e.dataTransfer.files);
            }}
          >
            <p className="text-xs font-medium leading-tight">
              {it ? "Trascina il CV" : "Drop CV"}
            </p>
            <p className="text-[10px] text-ink-muted mt-0.5 truncate" title={cvLabel}>
              PDF · DOCX · {cvLabel}
            </p>
            {status?.cv?.mtime && (
              <p className="text-[10px] text-ink-muted truncate">{status.cv.mtime}</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                className="btn-ghost text-[11px] px-2 py-0.5"
                disabled={busy !== null}
                onClick={() => inputRef.current?.click()}
              >
                {it ? "Scegli" : "Choose"}
              </button>
              <button
                type="button"
                className="btn-ghost text-[11px] px-2 py-0.5"
                disabled={busy !== null || !status?.cv?.present}
                onClick={() => void buildProfile()}
              >
                {busy === "profile" ? "…" : "Ledger"}
              </button>
              <button
                type="button"
                className="btn-ghost text-[11px] px-2 py-0.5"
                disabled={busy !== null || !status?.cv?.present}
                onClick={() => void buildBrief()}
              >
                {busy === "brief"
                  ? "…"
                  : it
                    ? "Ruoli CV"
                    : "CV roles"}
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => {
                  void onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
            {status?.profile?.facts_count != null && (
              <p className="text-[10px] text-ink-muted mt-1.5">
                {status.profile.facts_count} {it ? "fatti" : "facts"}
                {status.brief?.roles_count != null
                  ? ` · ${status.brief.roles_count} ${it ? "ruoli target" : "target roles"}`
                  : ""}
              </p>
            )}
          </section>

          <section className="flex flex-wrap items-end gap-2 pt-0.5 min-w-0 flex-1">
            <label className="text-xs flex flex-col gap-1">
              <span className="text-ink-muted">{it ? "Giorni" : "Days"}</span>
              <input
                type="number"
                min={1}
                max={90}
                className="input w-16 text-sm py-1"
                value={days}
                onChange={(e) => setDays(Number(e.target.value) || 21)}
              />
            </label>
            <label className="text-xs flex items-center gap-1.5 pb-1.5">
              <input
                type="checkbox"
                checked={indeed}
                onChange={(e) => setIndeed(e.target.checked)}
              />
              Indeed
            </label>
            <label className="text-xs flex items-center gap-1.5 pb-1.5">
              <input
                type="checkbox"
                checked={linkedin}
                onChange={(e) => setLinkedin(e.target.checked)}
              />
              LinkedIn
            </label>
            <label className="text-xs flex items-center gap-1.5 pb-1.5">
              <input
                type="checkbox"
                checked={webDiscovery}
                onChange={(e) => setWebDiscovery(e.target.checked)}
              />
              Web/LinkedIn
            </label>
            <label className="text-xs flex items-center gap-1.5 pb-1.5">
              <input
                type="checkbox"
                checked={geminiWeb}
                onChange={(e) => setGeminiWeb(e.target.checked)}
              />
              Gemini web
            </label>
            <button
              type="button"
              className="btn-ghost text-xs bg-accent text-white disabled:opacity-50"
              disabled={busy !== null || !status?.ok}
              onClick={() => void runSearch()}
            >
              {busy === "run"
                ? it
                  ? "Ricerca…"
                  : "Searching…"
                : it
                  ? "Cerca"
                  : "Search"}
            </button>
            <button
              type="button"
              className="btn-ghost text-xs"
              disabled={busy !== null || sorted.length === 0}
              onClick={() => void generateTop()}
            >
              {busy === "generate"
                ? it
                  ? "Generazione…"
                  : "Generating…"
                : it
                  ? "Genera CV + lettera"
                  : "Generate CV + letter"}
            </button>
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => {
                setBusy(null);
                void refresh();
              }}
            >
              {it ? "Ricarica" : "Reload"}
            </button>
          </section>
        </div>

        {error && (
          <p className="text-sm text-negative whitespace-pre-wrap break-words">{error}</p>
        )}
        {busy === "run" && (
          <p className="text-sm text-ink-muted">
            {it
              ? "Ricerca in corso (max ~90s). Le offerte già trovate restano visibili sotto."
              : "Search running (max ~90s). Existing vacancies stay visible below."}
          </p>
        )}
        {busy === "upload" && (
          <p className="text-sm text-ink-muted">{it ? "Upload CV…" : "Uploading CV…"}</p>
        )}

        {/* Today — calendar day Europe/Rome; rolls over automatically */}
        <section className="rounded-lg border border-[rgb(var(--accent))]/35 bg-[rgb(var(--accent))]/[0.06] p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-2 justify-between">
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-semibold">
                {it ? "Pubblicate oggi" : "Posted today"}
              </h2>
              <span className="text-xs text-ink-muted">{todayMatches.length}</span>
            </div>
            <span className="text-[10px] text-ink-muted">
              {formatRomeDayLabel(it)} · Europe/Rome
            </span>
          </div>
          <p className="text-[10px] text-ink-muted -mt-1">
            {it
              ? "Solo annunci con data di pubblicazione di oggi. Domani lasciano il posto alle nuove."
              : "Only listings dated today. Tomorrow they make room for new ones."}
          </p>
          {todayMatches.length === 0 ? (
            <p className="text-sm text-ink-muted py-3 text-center">
              {it
                ? "Nessuna opportunità pubblicata oggi. Il refresh delle 09:00 aggiorna questa finestra."
                : "No opportunities posted today. The 09:00 refresh updates this window."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {todayMatches.map((row, idx) => renderVacancyCard(row, idx))}
            </ul>
          )}
        </section>

        {/* Full vacancy list (excluding today to avoid duplicate) */}
        <section className="rounded-lg border border-[rgb(var(--border))]/50 bg-surface/30 p-3 flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">
              {it ? "Offerte trovate" : "Open vacancies"}
            </h2>
            <span className="text-xs text-ink-muted">{olderMatches.length}</span>
            {todayMatches.length > 0 ? (
              <span className="text-[10px] text-ink-muted">
                {it
                  ? `(+ ${todayMatches.length} in «oggi»)`
                  : `(+ ${todayMatches.length} in “today”)`}
              </span>
            ) : null}
          </div>
          {olderMatches.length === 0 && sorted.length === 0 ? (
            <p className="text-sm text-ink-muted py-4 text-center">
              {it
                ? "Nessuna offerta in lista. Premi Cerca (Indeed + Gemini web)."
                : "No vacancies listed yet. Press Search (Indeed + Gemini web)."}
            </p>
          ) : olderMatches.length === 0 ? (
            <p className="text-sm text-ink-muted py-3 text-center">
              {it
                ? "Le altre offerte sono tutte nella finestra «oggi»."
                : "All other listings are in the “today” window."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {olderMatches.map((row, idx) => renderVacancyCard(row, idx))}
            </ul>
          )}
          <p className="text-[10px] text-ink-muted">
            {it
              ? "Aggiornamento automatico ogni mattina alle 09:00 (Europe/Rome)."
              : "Auto-refresh every morning at 09:00 (Europe/Rome)."}
            {status?.last_morning_refresh?.finished_at
              ? ` · last: ${status.last_morning_refresh.finished_at}${
                  status.last_morning_refresh.jobs_scored != null
                    ? ` (${status.last_morning_refresh.jobs_scored} jobs)`
                    : ""
                }`
              : ""}
            {" · "}
            {status?.sources_note ||
              "ATS + LinkedIn guest + Indeed"}
            {" · root: "}
            {status?.root ?? "—"}
          </p>
        </section>

        {/* Recruiter brief */}
        <section className="rounded-lg border border-[rgb(var(--border))]/50 bg-surface/30 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {it ? "Ruoli più in linea (recruiter)" : "Best-fit roles (recruiter)"}
            </h2>
            <span className="text-[10px] text-ink-muted">
              {brief?.source
                ? `${brief.source}${brief.built_at ? ` · ${brief.built_at}` : ""}`
                : it
                  ? "Premi «Ruoli CV» dopo il ledger"
                  : "Run «CV roles» after the ledger"}
            </span>
          </div>
          {brief?.summary && (
            <p className="text-xs text-ink-muted mt-1.5 max-w-4xl">{brief.summary}</p>
          )}
          {roles.length === 0 ? (
            <p className="text-sm text-ink-muted py-4 text-center">
              {it
                ? "Nessun brief ancora. Costruisci il ledger, poi «Ruoli CV»."
                : "No brief yet. Build the ledger, then «CV roles»."}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="text-left text-ink-muted">
                  <tr>
                    <th className="px-2 py-1 w-10">#</th>
                    <th className="px-2 py-1 w-16">Fit</th>
                    <th className="px-2 py-1">{it ? "Ruolo" : "Role"}</th>
                    <th className="px-2 py-1">{it ? "Perché" : "Why"}</th>
                    <th className="px-2 py-1">{it ? "Keyword ATS" : "ATS keywords"}</th>
                  </tr>
                </thead>
                <tbody>
                  {roles.map((role, idx) => (
                    <tr
                      key={`${role.title}-${idx}`}
                      className="border-t border-[rgb(var(--border))]/30 align-top"
                    >
                      <td className="px-2 py-1.5 tabular-nums text-ink-muted">
                        {role.fit_rank ?? idx + 1}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums font-medium">
                        {role.fit_score != null ? `${role.fit_score}` : "—"}
                      </td>
                      <td className="px-2 py-1.5 font-medium max-w-[14rem]">
                        {role.title}
                        {role.family ? (
                          <span className="block text-[10px] text-ink-muted font-normal">
                            {role.family}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-2 py-1.5 text-ink-muted max-w-[16rem]">
                        {role.why_fit || "—"}
                      </td>
                      <td className="px-2 py-1.5 max-w-[22rem]">
                        <span className="text-[11px] leading-snug">
                          {(role.ats_keywords ?? []).slice(0, 14).join(" · ") || "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {factsPreview.length > 0 && (
          <details className="text-xs border border-[rgb(var(--border))]/40 rounded-lg p-3">
            <summary className="cursor-pointer font-medium">
              {it ? "Anteprima ledger (primi fatti)" : "Ledger preview (first facts)"}
            </summary>
            <ul className="mt-2 space-y-1 text-ink-muted max-h-40 overflow-auto">
              {factsPreview.map((f, i) => (
                <li key={i}>
                  <span className="text-ink">{String(f.type ?? "fact")}</span>
                  {" — "}
                  {String(f.text ?? "").slice(0, 160)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {kwModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kw-modal-title"
          onClick={() => setKwModal(null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setKwModal(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] shadow-lg p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id="kw-modal-title" className="text-sm font-semibold">
                  {it ? "Keyword screening" : "Screening keywords"}
                </h3>
                <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                  {kwModal.title}
                  {kwModal.company ? ` · ${kwModal.company}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost text-xs shrink-0"
                onClick={() => setKwModal(null)}
              >
                {it ? "Chiudi" : "Close"}
              </button>
            </div>
            <p className="text-[11px] text-ink-muted mt-2 leading-snug">
              {it
                ? "Le keyword che i recruiter usano nello screening iniziale — usale per adattare CV e cover letter."
                : "Keywords recruiters use in first-pass screening — use them to tailor your CV and cover letter."}
            </p>
            {kwModal.matched_role ? (
              <p className="text-[11px] mt-2">
                <span className="text-ink-muted">
                  {it ? "Ruolo target" : "Target role"}:{" "}
                </span>
                {kwModal.matched_role}
              </p>
            ) : null}
            <div className="mt-3 grid gap-3">
              <div>
                <p className="text-[11px] font-medium mb-1.5">
                  {it ? "Cover letter" : "Cover letter"}
                </p>
                {(kwModal.cover_keywords?.length ?? 0) > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {kwModal.cover_keywords!.map((k) => (
                      <li
                        key={`c-${k}`}
                        className="text-[11px] px-2 py-0.5 rounded border border-[rgb(var(--border))]/50 bg-surface/40"
                      >
                        {k}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-ink-muted">—</p>
                )}
              </div>
              <div>
                <p className="text-[11px] font-medium mb-1.5">CV</p>
                {(kwModal.cv_keywords?.length ?? 0) > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {kwModal.cv_keywords!.map((k) => (
                      <li
                        key={`v-${k}`}
                        className="text-[11px] px-2 py-0.5 rounded border border-[rgb(var(--border))]/50 bg-surface/40"
                      >
                        {k}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-ink-muted">—</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
