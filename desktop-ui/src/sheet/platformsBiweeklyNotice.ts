import type { PlatformsNewHit } from "../api/supernova";
import { incorporatedWithinDays, STARTUP_FORTNIGHT_DAYS } from "./platformStartupVerticals";

/** Last biweekly batch, kept after dismiss so Patents can reopen the screen. */
const KEY = "sn_platforms_biweekly_notice_v1";

export type BiweeklyNotice = {
  batchId: string;
  research: PlatformsNewHit[];
  startupCount: number;
};

/** Batches already auto-opened in this page load. Resets on refresh / login. */
const openedBatches = new Set<string>();

/** Keep only true fortnight new entries (drop historical backfill dumps). */
export function isFortnightNewHit(hit: PlatformsNewHit): boolean {
  if ((hit as { backfill?: boolean }).backfill) return false;
  return incorporatedWithinDays(hit.detectedAt, STARTUP_FORTNIGHT_DAYS);
}

export function readBiweeklyNotice(): BiweeklyNotice | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BiweeklyNotice;
    if (!parsed || !Array.isArray(parsed.research)) return null;
    const research = parsed.research.filter(isFortnightNewHit);
    return {
      batchId: String(parsed.batchId || ""),
      research,
      startupCount: Number(parsed.startupCount) || 0,
    };
  } catch {
    return null;
  }
}

export function writeBiweeklyNotice(notice: BiweeklyNotice): void {
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        ...notice,
        research: (notice.research || []).filter(isFortnightNewHit),
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

export function noticeFromHits(hits: PlatformsNewHit[]): BiweeklyNotice {
  const windowed = hits.filter(isFortnightNewHit);
  const research = windowed.filter((hit) => hit.kind !== "company");
  const startupCount = windowed.length - research.length;
  const batchId = String(windowed.find((hit) => hit.batchId)?.batchId || "");
  return { batchId, research, startupCount };
}

/** True the first time this batch should pop in the current page load. */
export function claimBiweeklyAutoOpen(batchId: string): boolean {
  const id = batchId || "unread";
  if (openedBatches.has(id)) return false;
  openedBatches.add(id);
  return true;
}
