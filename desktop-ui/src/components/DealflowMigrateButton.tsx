/**
 * Deepdive → Dealflow migrate control. Posts mapped fields only; contacted stays empty.
 */
import { useState } from "react";
import { createVcDealflowRow } from "../api/supernova";
import {
  draftToCreateBody,
  type DealflowDraft,
} from "../sheet/vcDealflow";

export function DealflowMigrateButton({
  draft,
  it,
  className,
}: {
  draft: DealflowDraft;
  it: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const onMigrate = async () => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await createVcDealflowRow(draftToCreateBody(draft));
      if (!res.ok || !res.row) {
        setErr(res.error || (it ? "Migrazione non riuscita" : "Migrate failed"));
        return;
      }
      setMsg(
        it
          ? "Aggiunto a Dealflow (status: open). Compila Contacted? sul tab."
          : "Added to Dealflow (status: open). Fill Contacted? on the tab.",
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={
        className ||
        "mt-3 rounded-md border border-emerald-200/90 bg-emerald-50/70 px-2.5 py-2"
      }
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onMigrate()}
          className="rounded-md border border-emerald-700/30 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-emerald-950 hover:bg-emerald-100/80 disabled:opacity-60"
        >
          {busy
            ? it
              ? "Migrazione…"
              : "Migrating…"
            : it
              ? "Migra in Dealflow"
              : "Migrate to Dealflow"}
        </button>
        <span className="text-[11px] text-emerald-900/75">
          {it
            ? "Campi 1–8 + università da questa scheda · Contacted? vuoto · status open"
            : "Fields 1–8 + university from this sheet · Contacted? empty · status open"}
        </span>
      </div>
      {msg ? <p className="mb-0 mt-1.5 text-[11.5px] text-emerald-900">{msg}</p> : null}
      {err ? <p className="mb-0 mt-1.5 text-[11.5px] text-red-700">{err}</p> : null}
    </div>
  );
}
