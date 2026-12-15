/** Cross-surface handoff → Platforms researcher deep dive. */

export type ModalityPlatformFocus = {
  axis: "family" | "modality";
  sliceId: string;
  universityId: string;
  openId: string;
};

const KEY = "supernova.modalityPlatformFocus";

let stickyFocus: ModalityPlatformFocus | null = null;

export function stashModalityPlatformFocus(focus: ModalityPlatformFocus): void {
  stickyFocus = focus;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(focus));
  } catch {
    /* ignore */
  }
}

export function peekModalityPlatformFocus(): ModalityPlatformFocus | null {
  if (stickyFocus?.universityId && stickyFocus?.openId) return stickyFocus;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ModalityPlatformFocus;
    if (!parsed?.universityId || !parsed?.openId || !parsed?.sliceId) return null;
    stickyFocus = parsed;
    return parsed;
  } catch {
    return null;
  }
}

export function clearModalityPlatformFocus(): void {
  stickyFocus = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
