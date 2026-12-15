/**
 * Catalyst Rec column click — Catalyst desk BUY/SELL criteria + gate distance + diary.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AppModal } from "./AppModal";
import type { OperationalSuggestedAction } from "../sheet/operationalRecommendation";
import type { SoftBuyGateStrength } from "../sheet/softBuyGateStrength";
import type { SoftRecDecisionExplain } from "../sheet/softRecDecisionExplain";
import {
  getSoftRecDiaryNote,
  setSoftRecDiaryNote,
  subscribeSoftRecDiary,
} from "../sheet/softRecDiaryStore";
import type { InvestSimInputEntry, InvestSimInputs } from "../sheet/investSimStorage";
import { SoftBuyGateStrengthMarks } from "./SoftBuyGateStrengthMarks";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERSIST_DEBOUNCE_MS = 450;

export type SoftRecDetailPayload = {
  ticker: string;
  /** Winning CD / sim row key for book writes. */
  bookKey: string;
  action: OperationalSuggestedAction;
  hasPosition: boolean;
  label: string;
  /** Structured BUY/SELL criteria + gate distance. */
  decision: SoftRecDecisionExplain;
  gateStrength?: SoftBuyGateStrength | null;
  suggestedCapitalEur?: number | null;
  sellTag?: string | null;
};

function actionShell(action: OperationalSuggestedAction): {
  border: string;
  header: string;
  badge: string;
} {
  if (action === "buy") {
    return {
      border: "border-emerald-500/45",
      header: "bg-emerald-500/8 border-emerald-500/25",
      badge: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35",
    };
  }
  if (action === "sell") {
    return {
      border: "border-rose-500/45",
      header: "bg-rose-500/8 border-rose-500/25",
      badge: "bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35",
    };
  }
  if (action === "hold") {
    return {
      border: "border-sky-500/45",
      header: "bg-sky-500/8 border-sky-500/25",
      badge: "bg-sky-500/15 text-sky-900 dark:text-sky-100 border-sky-500/35",
    };
  }
  return {
    border: "border-amber-500/45",
    header: "bg-amber-500/8 border-amber-500/25",
    badge: "bg-amber-500/15 text-amber-900 dark:text-amber-100 border-amber-500/35",
  };
}

function entryDateIso(entry: InvestSimInputEntry | null | undefined): string {
  if (!entry) return "";
  const pd = entry.purchaseDate?.trim();
  if (pd && DATE_RE.test(pd)) return pd;
  const inv = entry.investedAt?.trim();
  if (inv && inv.length >= 10) return inv.slice(0, 10);
  return "";
}

export function SoftRecDetailModal({
  open,
  payload,
  it,
  inputs,
  onClose,
  onPatchBook,
}: {
  open: boolean;
  payload: SoftRecDetailPayload | null;
  it: boolean;
  inputs: InvestSimInputs;
  onClose: () => void;
  /** Apply capital + optional purchase date to the book key. */
  onPatchBook: (args: {
    key: string;
    capitalEur: number;
    purchaseDate: string | null;
  }) => { ok: true } | { ok: false; error: string };
}) {
  const [diaryText, setDiaryText] = useState("");
  const [savedFlash, setSavedFlash] = useState(false);
  const [bookFlash, setBookFlash] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [capitalDraft, setCapitalDraft] = useState("");
  const [dateDraft, setDateDraft] = useState("");
  const diaryTimer = useRef<number | null>(null);
  const diaryDraftRef = useRef("");
  const savedFlashTimer = useRef<number | null>(null);
  const bookFlashTimer = useRef<number | null>(null);

  const ticker = payload?.ticker?.trim().toUpperCase() ?? "";
  const bookKey = payload?.bookKey ?? "";
  const bookEntry = bookKey ? inputs[bookKey] ?? null : null;

  useEffect(() => {
    if (!open || !ticker) return;
    const note = getSoftRecDiaryNote(ticker);
    setDiaryText(note.text);
    diaryDraftRef.current = note.text;
    return subscribeSoftRecDiary(() => {
      const n = getSoftRecDiaryNote(ticker);
      setDiaryText((prev) => (prev === n.text ? prev : n.text));
      diaryDraftRef.current = n.text;
    });
  }, [open, ticker]);

  useEffect(() => {
    if (!open) return;
    const cap =
      bookEntry && bookEntry.capital > 0 && !bookEntry.ignoreSheet
        ? String(Math.round(bookEntry.capital))
        : payload?.suggestedCapitalEur != null && payload.suggestedCapitalEur > 0
          ? String(Math.round(payload.suggestedCapitalEur))
          : "";
    setCapitalDraft(cap);
    setDateDraft(entryDateIso(bookEntry));
    setBookError(null);
  }, [open, bookEntry, payload?.suggestedCapitalEur, bookKey]);

  useEffect(
    () => () => {
      if (diaryTimer.current != null) window.clearTimeout(diaryTimer.current);
      if (savedFlashTimer.current != null) window.clearTimeout(savedFlashTimer.current);
      if (bookFlashTimer.current != null) window.clearTimeout(bookFlashTimer.current);
      if (ticker) setSoftRecDiaryNote(ticker, diaryDraftRef.current);
    },
    [ticker],
  );

  const shell = useMemo(
    () => actionShell(payload?.action ?? "review"),
    [payload?.action],
  );

  const scheduleDiaryPersist = (value: string) => {
    diaryDraftRef.current = value;
    setDiaryText(value);
    if (diaryTimer.current != null) window.clearTimeout(diaryTimer.current);
    diaryTimer.current = window.setTimeout(() => {
      diaryTimer.current = null;
      if (!ticker) return;
      setSoftRecDiaryNote(ticker, diaryDraftRef.current);
      setSavedFlash(true);
      if (savedFlashTimer.current != null) window.clearTimeout(savedFlashTimer.current);
      savedFlashTimer.current = window.setTimeout(() => setSavedFlash(false), 900);
    }, PERSIST_DEBOUNCE_MS);
  };

  const commitDiary = () => {
    if (diaryTimer.current != null) {
      window.clearTimeout(diaryTimer.current);
      diaryTimer.current = null;
    }
    if (!ticker) return;
    diaryDraftRef.current = diaryText;
    setSoftRecDiaryNote(ticker, diaryText);
    setSavedFlash(true);
    if (savedFlashTimer.current != null) window.clearTimeout(savedFlashTimer.current);
    savedFlashTimer.current = window.setTimeout(() => setSavedFlash(false), 900);
  };

  const saveBook = () => {
    if (!bookKey) {
      setBookError(it ? "Chiave Simulation assente." : "Simulation key missing.");
      return;
    }
    const raw = capitalDraft.trim().replace(",", ".");
    const capitalEur = Math.round(Number(raw));
    if (!Number.isFinite(capitalEur) || capitalEur < 1) {
      setBookError(it ? "Inserisci un capitale € valido (≥ 1)." : "Enter a valid € capital (≥ 1).");
      return;
    }
    const purchaseDate = dateDraft.trim();
    if (purchaseDate && !DATE_RE.test(purchaseDate)) {
      setBookError(it ? "Data non valida (usa AAAA-MM-GG)." : "Invalid date (use YYYY-MM-DD).");
      return;
    }
    const res = onPatchBook({
      key: bookKey,
      capitalEur,
      purchaseDate: purchaseDate || null,
    });
    if (!res.ok) {
      setBookError(res.error);
      return;
    }
    setBookError(null);
    setBookFlash(true);
    if (bookFlashTimer.current != null) window.clearTimeout(bookFlashTimer.current);
    bookFlashTimer.current = window.setTimeout(() => setBookFlash(false), 1200);
  };

  if (!payload) return null;
  const d = payload.decision;

  return (
    <AppModal
      open={open}
      onClose={onClose}
      aria-label={it ? `Rec Soft · ${payload.ticker}` : `Soft Rec · ${payload.ticker}`}
      panelClassName={`w-full max-w-lg overflow-hidden rounded-2xl border ${shell.border} bg-[rgb(var(--surface))] shadow-2xl flex flex-col`}
    >
      <div className={`flex shrink-0 items-start gap-3 border-b px-4 py-3 ${shell.header}`}>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
            {it ? "Rec · criterio Catalyst desk" : "Rec · Catalyst desk criterion"}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-extrabold text-ink tabular-nums">
              {payload.ticker}
            </span>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-tight ${shell.badge}`}
            >
              {payload.label}
            </span>
            {payload.sellTag ? (
              <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                {payload.sellTag}
              </span>
            ) : null}
            {payload.gateStrength ? (
              <SoftBuyGateStrengthMarks strength={payload.gateStrength} dense />
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost shrink-0 text-[11px] px-2 py-1"
          onClick={onClose}
        >
          {it ? "Chiudi" : "Close"}
        </button>
      </div>

      <div className="px-4 py-3 space-y-3.5 overflow-y-auto max-h-[min(70vh,32rem)]">
        <section className="rounded-lg border border-[rgb(var(--border))]/50 bg-[rgb(var(--surface-2))]/30 px-3 py-2.5">
          <p className="text-[12px] font-semibold leading-snug text-ink">{d.verdict}</p>
          <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">{d.buyDistance}</p>
          <p className="mt-1 text-[11px] leading-snug text-ink-muted">{d.sellStatus}</p>
        </section>

        <section className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
            {it ? "Criterio BUY Catalyst" : "Catalyst BUY criterion"}
          </p>
          <p className="text-[11px] leading-snug text-ink">{d.buyCriterion}</p>
          {d.gates.length ? (
            <ul className="mt-1.5 space-y-1">
              {d.gates.map((g) => (
                <li
                  key={g.id}
                  className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-[11px] leading-snug ${
                    g.pass
                      ? "border-emerald-500/35 bg-emerald-500/8 text-emerald-900 dark:text-emerald-100"
                      : "border-[rgb(var(--border))]/40 bg-[rgb(var(--surface))]/40 text-ink-muted"
                  }`}
                >
                  <span className="shrink-0 font-bold tabular-nums w-4">
                    {g.pass ? "✓" : "✗"}
                  </span>
                  <span className="min-w-0">
                    <span className="font-semibold text-ink">{g.label}</span>
                    <span className="text-ink-muted"> — {g.hint}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-ink-muted">
              {it
                ? "Gate Catalyst non disponibili su questa riga."
                : "Catalyst gates unavailable on this row."}
            </p>
          )}
          <p className="text-[10px] tabular-nums text-ink-muted">
            {it ? "Distanza" : "Distance"}: {d.ticks}/{d.maxTicks}{" "}
            {it ? "gate verdi (BUY da 4/5 + Momentum)" : "gates green (BUY from 4/5 + Momentum)"}
          </p>
        </section>

        <section className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
            {it ? "Criterio SELL" : "SELL criterion"}
          </p>
          <p className="text-[11px] leading-snug text-ink">{d.sellCriterion}</p>
          <p className="text-[11px] leading-snug text-ink-muted">{d.sellStatus}</p>
        </section>

        {d.catalystHints.length ? (
          <section className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
              {it ? "Note" : "Notes"}
            </p>
            <ul className="space-y-0.5">
              {d.catalystHints.map((line, i) => (
                <li key={i} className="text-[10px] leading-snug text-ink-muted">
                  · {line}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="rounded-lg border border-[rgb(var(--border))]/50 bg-[rgb(var(--surface))] p-3 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wide font-bold text-ink">
                {it ? "Quanto e quando" : "How much & when"}
              </p>
              <p className="text-[10px] text-ink-muted leading-snug mt-0.5">
                {it
                  ? "Aggiorna il book reale (capitale + data acquisto)."
                  : "Updates the real book (capital + purchase date)."}
              </p>
            </div>
            {bookFlash ? (
              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {it ? "Book salvato" : "Book saved"}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-ink-muted">
                {it ? "Capitale €" : "Capital €"}
              </span>
              <input
                type="text"
                inputMode="decimal"
                className="w-full rounded-md border border-[rgb(var(--border))]/60 bg-[rgb(var(--surface-2))]/40 px-2.5 py-1.5 text-[12px] tabular-nums text-ink focus:outline-none focus:ring-1 focus:ring-[rgb(var(--accent))]/50"
                value={capitalDraft}
                onChange={(e) => setCapitalDraft(e.target.value)}
                placeholder="500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-ink-muted">
                {it ? "Data investimento" : "Invested on"}
              </span>
              <input
                type="date"
                className="w-full rounded-md border border-[rgb(var(--border))]/60 bg-[rgb(var(--surface-2))]/40 px-2.5 py-1.5 text-[12px] text-ink focus:outline-none focus:ring-1 focus:ring-[rgb(var(--accent))]/50"
                value={dateDraft}
                onChange={(e) => setDateDraft(e.target.value)}
              />
            </label>
          </div>
          {bookError ? (
            <p className="text-[11px] text-rose-600 dark:text-rose-300">{bookError}</p>
          ) : null}
          <button type="button" className="btn-primary text-[11px] px-3 py-1.5" onClick={saveBook}>
            {it ? "Salva nel book" : "Save to book"}
          </button>
        </section>

        <section className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
              {it ? "Diario" : "Diary"}
            </p>
            {savedFlash ? (
              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {it ? "Salvato" : "Saved"}
              </span>
            ) : null}
          </div>
          <p className="text-[10px] text-ink-muted leading-snug">
            {it
              ? "Note libere su questo ticker. Salvate in locale."
              : "Free notes on this name. Saved per ticker (local)."}
          </p>
          <textarea
            className="w-full min-h-[4.5rem] rounded-md border border-[rgb(var(--border))]/60 bg-[rgb(var(--surface-2))]/40 px-2.5 py-2 text-[12px] text-ink placeholder:text-ink-muted focus:outline-none focus:ring-1 focus:ring-[rgb(var(--accent))]/50"
            value={diaryText}
            onChange={(e) => scheduleDiaryPersist(e.target.value)}
            placeholder={
              it
                ? "Perché entri / esci, sizing, contesto…"
                : "Why you enter / exit, sizing, context…"
            }
          />
          <button type="button" className="btn-ghost text-[11px] px-2 py-1" onClick={commitDiary}>
            {it ? "Salva diario" : "Save diary"}
          </button>
        </section>
      </div>
    </AppModal>
  );
}
