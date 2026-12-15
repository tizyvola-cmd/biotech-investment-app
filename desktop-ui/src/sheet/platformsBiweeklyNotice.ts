import type { PlatformsNewHit } from "../api/supernova";
import { incorporatedWithinDays, STARTUP_FORTNIGHT_DAYS } from "./platformStartupVerticals";

/** Last biweekly batch, kept after dismiss so Patents can reopen the screen. */
const KEY = "sn_platforms_biweekly_notice_v1";
/** Hit ids already shown / dismissed — survives refresh so the popup does not repeat. */
const PRESENTED_KEY = "sn_platforms_biweekly_presented_hits_v1";
/** Fingerprint of the last auto-opened unread set (guards against ack failures). */
const AUTO_FP_KEY = "sn_platforms_biweekly_auto_fp_v1";
const PRESENTED_CAP = 2500;

export type BiweeklyNotice = {
  batchId: string;
  research: PlatformsNewHit[];
  startupCount: number;
};

/** Day-precise ISO date from a hit (rejects year-only / empty). */
function dayIso(raw: string | undefined | null): string | null {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const digits = s.replace(/\D/g, "");
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return null;
}

/**
 * Publication / filing / incorporation date used for the biweekly window.
 * Patents & papers require a day-precise publishedDate (or filingDate).
 * Companies use incorporatedOn, then detectedAt.
 */
export function hitPublicationIso(hit: PlatformsNewHit): string | null {
  if (hit.kind === "company") {
    return (
      dayIso((hit as { incorporatedOn?: string }).incorporatedOn) ||
      dayIso(hit.detectedAt)
    );
  }
  return (
    dayIso(hit.publishedDate) ||
    dayIso((hit as { filingDate?: string }).filingDate)
  );
}

/**
 * Keep only opportunities *published* (or incorporated) in the last fortnight.
 * Year-only dates and historical backfill dumps never qualify.
 */
export function isFortnightNewHit(hit: PlatformsNewHit): boolean {
  if ((hit as { backfill?: boolean }).backfill) return false;
  const pub = hitPublicationIso(hit);
  if (pub) return incorporatedWithinDays(pub, STARTUP_FORTNIGHT_DAYS);
  // Legacy company rows without incorporatedOn.
  if (hit.kind === "company") {
    return incorporatedWithinDays(hit.detectedAt, STARTUP_FORTNIGHT_DAYS);
  }
  return false;
}

function hitId(hit: PlatformsNewHit): string {
  return String(hit.id || "").trim();
}

export function loadPresentedHitIds(): Set<string> {
  if (typeof localStorage === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(PRESENTED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as string[];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map(String).filter(Boolean));
  } catch {
    return new Set();
  }
}

export function markHitsPresented(ids: string[]): void {
  if (typeof localStorage === "undefined" || !ids.length) return;
  try {
    const next = loadPresentedHitIds();
    for (const id of ids) {
      const s = String(id || "").trim();
      if (s) next.add(s);
    }
    const list = [...next];
    const trimmed =
      list.length > PRESENTED_CAP ? list.slice(list.length - PRESENTED_CAP) : list;
    localStorage.setItem(PRESENTED_KEY, JSON.stringify(trimmed));
  } catch {
    /* quota / private mode */
  }
}

/** Hits the user has not yet been shown (or dismissed). */
export function unpresentedHits(hits: PlatformsNewHit[]): PlatformsNewHit[] {
  const presented = loadPresentedHitIds();
  if (!presented.size) return hits.filter((h) => Boolean(hitId(h)));
  return hits.filter((h) => {
    const id = hitId(h);
    return id && !presented.has(id);
  });
}

function fingerprint(hits: PlatformsNewHit[]): string {
  return hits
    .map(hitId)
    .filter(Boolean)
    .sort()
    .join("\n");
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

/**
 * Auto-open only for hits never presented before.
 * Marks them presented immediately so refresh / next day will not repeat the
 * same list — later popups show only genuinely new ids.
 * Returns the fresh hits to show, or [] if nothing should auto-open.
 */
export function claimBiweeklyAutoOpen(hits: PlatformsNewHit[]): PlatformsNewHit[] {
  const fresh = unpresentedHits(hits.filter(isFortnightNewHit));
  if (!fresh.length) return [];
  const fp = fingerprint(fresh);
  if (typeof localStorage !== "undefined") {
    try {
      if (localStorage.getItem(AUTO_FP_KEY) === fp) return [];
      localStorage.setItem(AUTO_FP_KEY, fp);
    } catch {
      /* ignore */
    }
  }
  markHitsPresented(fresh.map(hitId));
  return fresh;
}
