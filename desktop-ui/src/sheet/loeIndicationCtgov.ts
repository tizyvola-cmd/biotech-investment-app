/**
 * Helpers to merge curated LOE competition rows with CT.gov disease trials.
 */
import type { LoeIndicationTrial } from "../api/supernova";

export function normAssetKey(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Earliest LOE year from cliff-style expiry strings (e.g. "2028", "US 2028 / EU 2031"). */
export function earliestLoeYear(expiryStrings: Array<string | null | undefined>): number | null {
  let min: number | null = null;
  for (const raw of expiryStrings) {
    const years = String(raw ?? "").match(/20\d{2}/g);
    if (!years) continue;
    for (const y of years) {
      const n = Number(y);
      if (n >= 2020 && n <= 2045 && (min == null || n < min)) min = n;
    }
  }
  return min;
}

export function completionYear(isoOrPartial: string | null | undefined): number | null {
  const s = String(isoOrPartial ?? "").trim();
  const m = /^(\d{4})/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 2000 && y <= 2045 ? y : null;
}

export function completionBeforeLoe(
  completion: string | null | undefined,
  loeYear: number | null,
): boolean {
  if (loeYear == null) return false;
  const cy = completionYear(completion);
  return cy != null && cy < loeYear;
}

/** Best CT.gov trial for an asset name (fuzzy intervention / title match). */
export function bestTrialForAsset(
  assetName: string,
  company: string,
  trials: LoeIndicationTrial[],
): LoeIndicationTrial | null {
  const an = normAssetKey(assetName);
  const head = an.split(/\s+(?:x|\+|·|,)\s+/)[0]?.split("(")[0]?.trim() ?? an;
  if (!head || head.length < 3) return null;
  const co = normAssetKey(company).split(/\s+/)[0] ?? "";

  const scored: Array<{ t: LoeIndicationTrial; score: number }> = [];
  for (const t of trials) {
    const hay = [
      ...t.interventions,
      t.briefTitle,
      t.leadSponsor,
      ...(t.collaborators ?? []),
    ]
      .map(normAssetKey)
      .join(" | ");
    if (!hay.includes(head) && !t.interventions.some((i) => {
      const ni = normAssetKey(i);
      return ni.includes(head) || head.includes(ni.split(" ")[0] ?? "");
    })) {
      // loose: first meaningful token ≥5 chars
      const token = head.split(" ").find((w) => w.length >= 5);
      if (!token || !hay.includes(token)) continue;
    }
    let score = (t.enrollment || 0) + (t.leadSponsorClass === "INDUSTRY" ? 5000 : 0);
    if (co && normAssetKey(t.leadSponsor).includes(co)) score += 2000;
    if (t.phaseBucket === "ph3") score += 800;
    else if (t.phaseBucket === "ph2") score += 400;
    scored.push({ t, score });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => b.score - a.score);
  return scored[0]!.t;
}

export function trialAlreadyUsed(
  usedNcts: Set<string>,
  trial: LoeIndicationTrial,
): boolean {
  return usedNcts.has(trial.nctId);
}
