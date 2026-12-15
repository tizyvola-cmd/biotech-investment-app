/** Cross-tab handoff: Top 5 sunburst indication → UK & Italy institutes / researchers. */

export type UkItalyIndicationFocus = {
  /** Next Gen Scout lane id for the clicked Top-5 indication. */
  laneId: string;
  indicationName?: string;
};

const KEY = "supernova.ukItalyIndicationFocus";

export function stashUkItalyIndicationFocus(focus: UkItalyIndicationFocus): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(focus));
  } catch {
    /* ignore quota / private mode */
  }
}

/** Read and clear a pending indication focus (once). */
export function takeUkItalyIndicationFocus(): UkItalyIndicationFocus | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as UkItalyIndicationFocus;
    if (!parsed?.laneId || typeof parsed.laneId !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}
