/**
 * VC Dealflow tracker — Excel-style desk for deals of interest.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createVcDealflowRow,
  deleteVcDealflowRow,
  fetchVcDealflow,
  patchVcDealflowRow,
  type VcDealflowRow,
} from "../api/supernova";
import { DeskPageScroll } from "./DeskPageScroll";
import {
  DEALFLOW_COLUMN_LABEL,
  DEALFLOW_COLUMNS,
  DEALFLOW_STATUSES,
  draftToCreateBody,
  loadDealflowColumnOrder,
  moveDealflowColumn,
  saveDealflowColumnOrder,
  searchDealflowSources,
  type DealflowColumnId,
  type DealflowDraft,
  type DealflowSearchHit,
  type DealflowStatus,
} from "../sheet/vcDealflow";

function asStatus(raw: string | null | undefined): DealflowStatus {
  const s = String(raw || "open").trim().toLowerCase();
  if (s === "in_dd") return "in dd";
  return (DEALFLOW_STATUSES as readonly string[]).includes(s)
    ? (s as DealflowStatus)
    : "open";
}

function blankDraft(): DealflowDraft {
  return {
    df_name: "",
    founder: "",
    technology: "",
    modality: "",
    stage_of_dev: "",
    area: "",
    indication: "",
    email: "",
    contacted: null,
    status: "open",
    university: "",
  };
}

export function VcDealflowPage({ it }: { it: boolean }) {
  const lang = it ? "it" : "en";
  const [rows, setRows] = useState<VcDealflowRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [columns, setColumns] = useState<DealflowColumnId[]>(() => loadDealflowColumnOrder());
  const [dragCol, setDragCol] = useState<DealflowColumnId | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<DealflowSearchHit[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState<DealflowDraft>(() => blankDraft());
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchVcDealflow();
      if (!res.ok) {
        setError(res.error || (it ? "Caricamento fallito" : "Load failed"));
        setRows([]);
        return;
      }
      setRows(
        (res.rows || []).map((r) => ({
          ...r,
          contacted: Boolean(r.contacted),
          status: asStatus(r.status),
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [it]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    setHits(searchDealflowSources(q, lang));
  }, [query, lang]);

  const reorder = (from: DealflowColumnId, to: DealflowColumnId) => {
    setColumns((prev) => {
      const next = moveDealflowColumn(prev, from, to);
      saveDealflowColumnOrder(next);
      return next;
    });
  };

  const patchField = async (
    id: string,
    patch: Partial<VcDealflowRow> & Record<string, unknown>,
  ) => {
    try {
      const res = await patchVcDealflowRow(id, patch);
      if (!res.ok || !res.row) {
        setError(res.error || (it ? "Salvataggio fallito" : "Save failed"));
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...res.row!, contacted: Boolean(res.row!.contacted), status: asStatus(res.row!.status) }
            : r,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const addFromDraft = async (draft: DealflowDraft) => {
    setSaving(true);
    setError(null);
    try {
      const res = await createVcDealflowRow(draftToCreateBody(draft));
      if (!res.ok || !res.row) {
        setError(res.error || (it ? "Creazione fallita" : "Create failed"));
        return;
      }
      setQuery("");
      setHits([]);
      setManualOpen(false);
      setManual(blankDraft());
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const removeRow = async (id: string) => {
    if (
      !window.confirm(
        it ? "Eliminare questa riga Dealflow?" : "Delete this Dealflow row?",
      )
    ) {
      return;
    }
    try {
      await deleteVcDealflowRow(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const kindLabel = useMemo(
    () => ({
      person: it ? "PI / autore" : "PI / author",
      company: it ? "Company" : "Company",
      patent: it ? "Brevetto" : "Patent",
      paper: it ? "Paper" : "Paper",
      technology: it ? "Tecnologia" : "Technology",
    }),
    [it],
  );

  const cell = (row: VcDealflowRow, col: DealflowColumnId) => {
    if (col === "contacted") {
      return (
        <input
          type="checkbox"
          className="h-3.5 w-3.5 accent-emerald-700"
          checked={Boolean(row.contacted)}
          onChange={(e) => void patchField(row.id, { contacted: e.target.checked })}
          aria-label={it ? "Contacted?" : "Contacted?"}
        />
      );
    }
    if (col === "status") {
      return (
        <select
          className="max-w-[7.5rem] rounded border border-black/15 bg-white px-1 py-0.5 text-[11px]"
          value={asStatus(row.status)}
          onChange={(e) => void patchField(row.id, { status: asStatus(e.target.value) })}
        >
          {DEALFLOW_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      );
    }
    const key = col as keyof VcDealflowRow;
    const value = String(row[key] ?? "");
    return (
      <input
        className="w-full min-w-[6rem] rounded border border-transparent bg-transparent px-1 py-0.5 text-[11.5px] text-ink hover:border-black/10 focus:border-[rgb(var(--accent))]/40 focus:bg-white focus:outline-none"
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, [col]: next } : r)));
        }}
        onBlur={(e) => {
          const next = e.target.value;
          if (String(row[key] ?? "") === next) return;
          void patchField(row.id, { [col]: next });
        }}
      />
    );
  };

  return (
    <DeskPageScroll data-page="vcDealflow" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-4 py-5 pb-12 sm:px-5">
        <header>
          <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
            Dealflow
          </h1>
          <p className="ui-subtitle-clamp mb-0 mt-1.5 max-w-[90ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Tracker delle opportunità di interesse. Contacted? è l’unico campo tipicamente manuale; status = portfolio | closed | open | in dd. Migra da Deepdive Seed/Start-ups, oppure cerca un PI / autore IP / tecnologia."
              : "Tracker for deals of interest. Contacted? is the usual manual field; status = portfolio | closed | open | in dd. Migrate from Seed/Start-ups Deepdive, or search a PI / IP author / technology."}
          </p>
        </header>

        <section className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-3 py-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[16rem] flex-1">
              <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
                {it
                  ? "Aggiungi da PI / autore / tecnologia"
                  : "Add from PI / author / technology"}
              </label>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  it
                    ? "Cognome PI, first/last author, inventore, tech…"
                    : "PI surname, first/last author, inventor, tech…"
                }
                className="w-full rounded-md border border-black/15 bg-white px-2.5 py-1.5 text-[13px] text-ink"
              />
            </div>
            <button
              type="button"
              className="rounded-md border border-black/15 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink hover:bg-black/[0.03]"
              onClick={() => setManualOpen((v) => !v)}
            >
              {manualOpen
                ? it
                  ? "Chiudi form vuoto"
                  : "Close blank form"
                : it
                  ? "Riga vuota"
                  : "Blank row"}
            </button>
            <button
              type="button"
              className="rounded-md border border-black/15 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink hover:bg-black/[0.03]"
              onClick={() => void reload()}
            >
              {it ? "Ricarica" : "Reload"}
            </button>
          </div>

          {hits.length > 0 ? (
            <ul className="mb-0 mt-2 max-h-56 list-none space-y-1 overflow-auto p-0">
              {hits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void addFromDraft(hit.draft)}
                    className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-md border border-black/10 bg-white px-2.5 py-1.5 text-left hover:border-[rgb(var(--accent))]/35 hover:bg-[rgb(var(--accent))]/[0.04] disabled:opacity-60"
                  >
                    <span className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                      {kindLabel[hit.kind]}
                    </span>
                    <span className="text-[12.5px] font-semibold text-ink">{hit.label}</span>
                    {hit.detail ? (
                      <span className="text-[11.5px] text-ink-muted">{hit.detail}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : query.trim().length >= 2 ? (
            <p className="mb-0 mt-2 text-[12px] text-ink-muted">
              {it
                ? "Nessun match sul desk Seed/Start-ups. Usa «Riga vuota» o migra da Deepdive."
                : "No desk match. Use Blank row or migrate from Deepdive."}
            </p>
          ) : null}

          {manualOpen ? (
            <div className="mt-3 grid gap-2 border-t border-black/10 pt-3 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  "df_name",
                  "founder",
                  "technology",
                  "modality",
                  "stage_of_dev",
                  "area",
                  "indication",
                  "email",
                  "university",
                ] as const
              ).map((field) => (
                <label key={field} className="block text-[11px]">
                  <span className="mb-0.5 block font-semibold text-ink-muted">
                    {DEALFLOW_COLUMN_LABEL[field][lang]}
                  </span>
                  <input
                    className="w-full rounded border border-black/15 bg-white px-2 py-1 text-[12.5px]"
                    value={String(manual[field] || "")}
                    onChange={(e) =>
                      setManual((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                  />
                </label>
              ))}
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={saving}
                  className="rounded-md border border-emerald-700/30 bg-emerald-50 px-3 py-1.5 text-[12px] font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-60"
                  onClick={() => void addFromDraft({ ...manual, status: "open", contacted: null })}
                >
                  {saving
                    ? it
                      ? "Salvo…"
                      : "Saving…"
                    : it
                      ? "Aggiungi riga"
                      : "Add row"}
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {error ? (
          <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-[12.5px] text-red-900">
            {error}
          </div>
        ) : null}

        <div className="overflow-auto rounded-lg border border-[rgb(var(--border))] bg-white">
          <table className="min-w-full border-collapse text-left text-[12px]">
            <thead className="sticky top-0 z-[1] bg-slate-50 text-[10.5px] uppercase tracking-wide text-ink-muted">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col}
                    draggable
                    onDragStart={() => setDragCol(col)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragCol) reorder(dragCol, col);
                      setDragCol(null);
                    }}
                    onDragEnd={() => setDragCol(null)}
                    className={`cursor-grab select-none whitespace-nowrap border-b border-black/10 px-2 py-2 font-semibold active:cursor-grabbing ${
                      dragCol === col ? "bg-[rgb(var(--accent))]/10" : ""
                    }`}
                    title={it ? "Trascina per riordinare" : "Drag to reorder"}
                  >
                    {DEALFLOW_COLUMN_LABEL[col][lang]}
                  </th>
                ))}
                <th className="border-b border-black/10 px-2 py-2 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className="px-3 py-6 text-center text-ink-muted"
                  >
                    {it ? "Caricamento…" : "Loading…"}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className="px-3 py-6 text-center text-ink-muted"
                  >
                    {it
                      ? "Nessuna riga ancora. Migra da Deepdive o cerca un PI."
                      : "No rows yet. Migrate from Deepdive or search a PI."}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="border-b border-black/[0.06] hover:bg-slate-50/80">
                    {columns.map((col) => (
                      <td key={col} className="align-middle px-2 py-1.5">
                        {cell(row, col)}
                      </td>
                    ))}
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        className="text-[11px] font-semibold text-red-700/80 hover:underline"
                        onClick={() => void removeRow(row.id)}
                      >
                        {it ? "Elimina" : "Delete"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <p className="mb-0 text-[11px] text-ink-muted">
          {it
            ? `Colonne riordinabili (ordine salvato in localStorage). Colonne note: ${DEALFLOW_COLUMNS.length}. Righe: ${rows.length}.`
            : `Reorderable columns (order saved in localStorage). Known columns: ${DEALFLOW_COLUMNS.length}. Rows: ${rows.length}.`}
        </p>
      </div>
    </DeskPageScroll>
  );
}
