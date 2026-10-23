import { useState } from "react";
import { AppModal, AppModalCloseButton } from "./AppModal";

const DEFAULT_PREVIEW = 320;

/** French / DE / ES / IT patent prose scraped instead of the English abstract. */
export function looksNonEnglishPatentProse(text: string | null | undefined): boolean {
  return /\b(l['’]invention|la pr[eé]sente invention|biomarqueurs?|polyarthrite|proc[eé]d[eé]|die vorliegende erfindung|la presente invención|la presente invenzione)\b/i.test(
    String(text ?? ""),
  );
}

/** Prefer a longer source abstract that continues the truncated visible phrase. */
export function resolveFullerProse(
  visible: string,
  candidates: Array<string | null | undefined>,
): string {
  const text = String(visible ?? "").trim();
  if (!text) return "";
  const stem = text.replace(/(?:…|\.\.\.)$/, "").trim();
  const prefix = stem.slice(0, Math.min(96, stem.length)).toLowerCase();
  let best = text;
  for (const raw of candidates) {
    const c = String(raw ?? "").trim();
    if (c.length <= best.length) continue;
    const cl = c.toLowerCase();
    if (
      (prefix.length >= 24 && cl.startsWith(prefix)) ||
      (stem.length >= 24 && cl.includes(stem.slice(0, 120).toLowerCase()))
    ) {
      best = c;
    }
  }
  return best;
}

/**
 * Long prose: short preview + link that opens the full paragraph in a modal.
 * Optional `sourceHref` (e.g. Google Patents /en) for the original document.
 */
export function ExpandableText({
  text,
  full,
  it = false,
  className = "",
  previewChars = DEFAULT_PREVIEW,
  sourceHref,
  title,
}: {
  text: string;
  full?: string | null;
  it?: boolean;
  className?: string;
  previewChars?: number;
  sourceHref?: string | null;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const complete = String(full || text || "").trim();
  if (!complete) return null;

  const nonEnglish = looksNonEnglishPatentProse(complete);
  const needsOpen = complete.length > previewChars || nonEnglish;
  if (!needsOpen) {
    return <div className={className}>{complete}</div>;
  }

  const preview =
    complete.length > previewChars
      ? `${complete.slice(0, previewChars).replace(/\s+\S*$/, "").trim()}…`
      : complete;
  const heading =
    title ||
    (it ? "Testo completo" : "Full text");
  const openLabel = it ? "Apri testo completo" : "Open full text";

  return (
    <div className={className}>
      {nonEnglish ? (
        <p className="text-[11px] text-ink-muted m-0 mb-1 italic">
          {it
            ? "Testo non inglese dal dossier — apri l’abstract EN su Google Patents."
            : "Non-English text in the dossier — open the EN abstract on Google Patents."}
        </p>
      ) : null}
      <div>{preview}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          className="text-[11px] font-semibold text-[rgb(var(--accent))] hover:underline bg-transparent border-0 p-0 cursor-pointer"
          onClick={() => setOpen(true)}
        >
          {openLabel}
        </button>
        {sourceHref ? (
          <a
            href={sourceHref}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-semibold text-[rgb(var(--accent))] hover:underline"
          >
            {it ? "Google Patents (EN)" : "Google Patents (EN)"}
          </a>
        ) : null}
      </div>

      <AppModal
        open={open}
        onClose={() => setOpen(false)}
        aria-label={heading}
        panelClassName="w-[min(42rem,94vw)] rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] shadow-2xl flex flex-col max-h-[88vh]"
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2 border-b border-[rgb(var(--border))]/50">
          <h3 className="text-[13px] font-semibold text-ink m-0 leading-snug pr-2">
            {heading}
          </h3>
          <AppModalCloseButton onClose={() => setOpen(false)} />
        </div>
        <div className="px-4 py-3 overflow-y-auto min-h-0 text-[13px] leading-relaxed text-ink whitespace-pre-wrap">
          {complete}
        </div>
        {sourceHref ? (
          <div className="px-4 py-2.5 border-t border-[rgb(var(--border))]/50">
            <a
              href={sourceHref}
              target="_blank"
              rel="noreferrer"
              className="text-[12px] font-semibold text-[rgb(var(--accent))] hover:underline"
            >
              {it ? "Apri su Google Patents (EN)" : "Open on Google Patents (EN)"}
            </a>
          </div>
        ) : null}
      </AppModal>
    </div>
  );
}
