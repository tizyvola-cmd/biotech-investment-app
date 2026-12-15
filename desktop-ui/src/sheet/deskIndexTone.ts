/**
 * Dashboard catalyst-index colors: green = positive, red = negative, yellow = neutral.
 * Last open-market / weekend carry prints keep the same red/green (never gray).
 * Gray only for true empties (—, n/a, loading …). Display only — not Soft BUY/SELL.
 */

export type DeskIndexTone = "pos" | "neg" | "neu" | "empty" | "stale";

export function toDeskIndexTone(
  tone: "up" | "down" | "flat" | "none" | "warn" | "stale" | string | null | undefined,
): DeskIndexTone {
  if (tone === "up") return "pos";
  if (tone === "down") return "neg";
  if (tone === "flat" || tone === "warn") return "neu";
  // Legacy "stale" cell tone → treat as empty placeholder, not a gray value.
  if (tone === "stale") return "empty";
  return "empty";
}

export function recToDeskIndexTone(
  rec: "buy" | "sell" | "hold" | "review" | "none" | string,
): DeskIndexTone {
  if (rec === "buy") return "pos";
  if (rec === "sell") return "neg";
  if (rec === "hold" || rec === "review") return "neu";
  return "empty";
}

/**
 * Signed % → always green/red (never gray).
 * `opts.stale` is ignored for color — last open-market print keeps polarity.
 */
export function deskSignedLiveTone(
  pct: number | null | undefined,
  opts?: { stale?: boolean },
): DeskIndexTone {
  void opts?.stale;
  if (pct == null || !Number.isFinite(pct)) return "empty";
  return pct >= 0 ? "pos" : "neg";
}

/**
 * Map a cell tone. Weekend / market-closed carry does NOT force gray —
 * use the value polarity (or signedPct) so last open-market reading stays colored.
 */
export function deskLiveOrStaleTone(
  tone: "up" | "down" | "flat" | "warn" | "none" | "stale" | string | null | undefined,
  opts?: { stale?: boolean; signedPct?: number | null },
): DeskIndexTone {
  void opts?.stale;
  if (tone === "none" || tone == null) return "empty";
  if (tone === "stale") {
    const p = opts?.signedPct;
    if (p != null && Number.isFinite(p)) return p >= 0 ? "pos" : "neg";
    return "empty";
  }
  if (tone === "flat" || tone === "warn") {
    const p = opts?.signedPct;
    if (p != null && Number.isFinite(p)) return p >= 0 ? "pos" : "neg";
    // Conceptual neutral (e.g. diverge label without a %) stays yellow — not gray.
    return "neu";
  }
  return toDeskIndexTone(tone);
}

/** Plain text / number color — no background boxes. Palette tokens on SuperNova. */
export function deskIndexTextClass(tone: DeskIndexTone): string {
  if (tone === "pos") {
    return "text-[rgb(var(--positive))]";
  }
  if (tone === "neg") {
    return "text-[rgb(var(--negative))]";
  }
  if (tone === "neu") {
    return "text-[rgb(var(--signal-neutral))]";
  }
  // empty / legacy stale: placeholders only (—, …, n/a) — not signed market prints.
  return "text-ink-muted";
}

/** @deprecated Prefer deskIndexTextClass for Excel-style cells. */
export function deskIndexChipClass(tone: DeskIndexTone): string {
  if (tone === "pos") {
    return `bg-transparent border-transparent ${deskIndexTextClass(tone)}`;
  }
  if (tone === "neg") {
    return `bg-transparent border-transparent ${deskIndexTextClass(tone)}`;
  }
  if (tone === "neu") {
    return `bg-transparent border-transparent ${deskIndexTextClass(tone)}`;
  }
  return "bg-transparent text-ink-muted border-transparent";
}
