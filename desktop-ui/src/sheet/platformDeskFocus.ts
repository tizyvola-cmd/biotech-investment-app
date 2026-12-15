/**
 * Cross-tab focus handoff: Traction interest map → Start-ups / Patents desk.
 * App navigates the screen; the target page consumes the pending focus once.
 */
import type { AppScreen } from "../types";

export type PlatformDeskFocus = {
  screen: "platformStartups" | "modalityPlatforms";
  /** Stable desk id when known. */
  id?: string | null;
  /** Pre-fill search box. */
  query?: string | null;
  kind?: "company" | "patent" | "paper";
  at: number;
};

const STORAGE_KEY = "sn.platformDesk.focus";
const EVENT = "sn:platform-desk-focus";

export function requestPlatformDeskFocus(focus: Omit<PlatformDeskFocus, "at">): void {
  const payload: PlatformDeskFocus = { ...focus, at: Date.now() };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(EVENT, { detail: { screen: payload.screen as AppScreen } }),
    );
  }
}

export function consumePlatformDeskFocus(
  screen: PlatformDeskFocus["screen"],
): PlatformDeskFocus | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlatformDeskFocus;
    if (!parsed || parsed.screen !== screen) return null;
    // Ignore stale handoffs (> 2 min).
    if (Date.now() - Number(parsed.at || 0) > 120_000) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    sessionStorage.removeItem(STORAGE_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function onPlatformDeskNavigateRequest(
  handler: (screen: AppScreen) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<{ screen?: AppScreen }>).detail;
    if (detail?.screen) handler(detail.screen);
  };
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
