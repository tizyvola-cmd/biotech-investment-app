import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchJobSearchMatches,
  fetchJobSearchStatus,
  jobSearchBuildProfile,
  jobSearchGenerate,
  jobSearchPatchMatch,
  jobSearchRun,
  jobSearchUploadCv,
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
  if (s === "yes") return "text-positive";
  if (s === "partial") return "text-[rgb(var(--warn))]";
  if (s === "no") return "text-negative";
  return "text-ink-muted";
}

export function JobSearchPage({ it = false }: { it?: boolean }) {
  const [status, setStatus] = useState<JobSearchStatus | null>(null);
  const [matches, setMatches] = useState<JobSearchMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(21);
  const [indeed, setIndeed] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [factsPreview, setFactsPreview] = useState<Record<string, unknown>[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [st, m] = await Promise.all([
        fetchJobSearchStatus(),
        fetchJobSearchMatches({ limit: 200 }),
      ]);
      setStatus(st);
      setMatches(m.matches ?? []);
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

  const runSearch = useCallback(async () => {
    setBusy("run");
    setError(null);
    try {
      await jobSearchRun({ days, indeed });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [days, indeed, refresh]);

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
      await jobSearchPatchMatch(id, { status: nextStatus });
      setMatches((rows) =>
        rows.map((r) => (r.id === id ? { ...r, status: nextStatus } : r))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const cvLabel = status?.cv?.present
    ? status.cv.name ?? "CV"
    : it
      ? "Nessun CV"
      : "No CV yet";

  const sorted = useMemo(
    () => [...matches].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    [matches]
  );

  return (
    <div className="flex flex-1 min-h-0 flex-col w-full overflow-hidden bg-[rgb(var(--bg-deep))]">
      <header className="shrink-0 border-b border-[rgb(var(--border))]/50 px-5 py-4">
        <h1 className="text-xl font-semibold tracking-tight">
          {it ? "JobSearch" : "JobSearch"}
        </h1>
        <p className="text-sm text-ink-muted mt-0.5 max-w-2xl">
          {it
            ? "Carica il CV, cerca posizioni VC / biotech / pharma BD, valuta il fit e genera CV e lettera su misura."
            : "Upload your CV, find VC / biotech / pharma BD roles, score the fit, and generate a tailored CV and cover letter."}
        </p>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-5">
        {/* Dropzone */}
        <section
          className={`rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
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
          <p className="text-base font-medium">
            {it ? "Trascina qui il CV" : "Drop your CV here"}
          </p>
          <p className="text-xs text-ink-muted mt-1">
            PDF · DOCX · {cvLabel}
            {status?.cv?.mtime ? ` · ${status.cv.mtime}` : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2 justify-center">
            <button
              type="button"
              className="btn-ghost text-xs"
              disabled={busy !== null}
              onClick={() => inputRef.current?.click()}
            >
              {it ? "Scegli file" : "Choose file"}
            </button>
            <button
              type="button"
              className="btn-ghost text-xs"
              disabled={busy !== null || !status?.cv?.present}
              onClick={() => void buildProfile()}
            >
              {busy === "profile"
                ? it
                  ? "Ledger…"
                  : "Building ledger…"
                : it
                  ? "Costruisci facts ledger"
                  : "Build facts ledger"}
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
            <p className="text-xs text-ink-muted mt-3">
              {it ? "Fatti in ledger" : "Facts in ledger"}: {status.profile.facts_count}
              {status.profile.built_at ? ` · ${status.profile.built_at}` : ""}
            </p>
          )}
        </section>

        {/* Controls */}
        <section className="flex flex-wrap items-end gap-3">
          <label className="text-xs flex flex-col gap-1">
            <span className="text-ink-muted">{it ? "Finestra (giorni)" : "Window (days)"}</span>
            <input
              type="number"
              min={1}
              max={90}
              className="input w-24 text-sm"
              value={days}
              onChange={(e) => setDays(Number(e.target.value) || 21)}
            />
          </label>
          <label className="text-xs flex items-center gap-2 pb-2">
            <input
              type="checkbox"
              checked={indeed}
              onChange={(e) => setIndeed(e.target.checked)}
            />
            Indeed
          </label>
          <button
            type="button"
            className="btn-ghost text-xs bg-accent text-white disabled:opacity-50"
            disabled={busy !== null || !status?.ok}
            onClick={() => void runSearch()}
          >
            {busy === "run"
              ? it
                ? "Ricerca in corso…"
                : "Searching…"
              : it
                ? "Cerca posizioni"
                : "Search roles"}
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
                ? "Genera CV + lettera (top / selezione)"
                : "Generate CV + letter (top / selection)"}
          </button>
          <button type="button" className="btn-ghost text-xs ml-auto" onClick={() => void refresh()}>
            {it ? "Ricarica" : "Reload"}
          </button>
        </section>

        {error && (
          <p className="text-sm text-negative whitespace-pre-wrap break-words">{error}</p>
        )}
        {loading && <p className="text-sm text-ink-muted">{it ? "Caricamento…" : "Loading…"}</p>}
        {busy === "upload" && (
          <p className="text-sm text-ink-muted">{it ? "Upload CV…" : "Uploading CV…"}</p>
        )}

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

        {/* Matches */}
        <section className="flex flex-col min-h-0 gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">
              {it ? "Posizioni possibili" : "Matched roles"}
            </h2>
            <span className="text-xs text-ink-muted">{sorted.length}</span>
          </div>
          {sorted.length === 0 ? (
            <p className="text-sm text-ink-muted py-6 text-center">
              {it
                ? "Nessun match ancora. Carica il CV, costruisci il ledger e avvia la ricerca ATS."
                : "No matches yet. Upload a CV, build the ledger, then run the ATS search."}
            </p>
          ) : (
            <div className="overflow-auto rounded-lg border border-[rgb(var(--border))]/50">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-surface-elevated text-left">
                  <tr>
                    <th className="px-2 py-1.5 w-8" />
                    <th className="px-2 py-1.5">#</th>
                    <th className="px-2 py-1.5">{it ? "Punteggio" : "Score"}</th>
                    <th className="px-2 py-1.5">{it ? "Ruolo" : "Role"}</th>
                    <th className="px-2 py-1.5">{it ? "Azienda" : "Company"}</th>
                    <th className="px-2 py-1.5">Milan</th>
                    <th className="px-2 py-1.5">{it ? "Perché forte" : "Why strong"}</th>
                    <th className="px-2 py-1.5">{it ? "Gap" : "Gap"}</th>
                    <th className="px-2 py-1.5">Status</th>
                    <th className="px-2 py-1.5">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="border-t border-[rgb(var(--border))]/30 hover:bg-surface/60"
                    >
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={selected.has(row.id)}
                          onChange={() => toggleSelect(row.id)}
                        />
                      </td>
                      <td className="px-2 py-1.5 tabular-nums text-ink-muted">{idx + 1}</td>
                      <td className="px-2 py-1.5 tabular-nums font-medium">
                        {Number(row.score ?? 0).toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 max-w-[12rem] truncate" title={row.title}>
                        {row.title}
                      </td>
                      <td className="px-2 py-1.5 max-w-[10rem] truncate" title={row.company}>
                        {row.company}
                      </td>
                      <td className={`px-2 py-1.5 ${milanTone(row.milan_compat)}`}>
                        {row.milan_compat}
                      </td>
                      <td className="px-2 py-1.5 max-w-[14rem] truncate" title={row.why_strong}>
                        {row.why_strong}
                      </td>
                      <td className="px-2 py-1.5 max-w-[12rem] truncate" title={row.main_gap}>
                        {row.main_gap}
                      </td>
                      <td className="px-2 py-1.5">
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
                      </td>
                      <td className="px-2 py-1.5">
                        {row.url ? (
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-accent underline"
                          >
                            open
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[10px] text-ink-muted">
            LinkedIn off by default · ATS Greenhouse/Lever/… · root:{" "}
            {status?.root ?? "—"}
          </p>
        </section>
      </div>
    </div>
  );
}
