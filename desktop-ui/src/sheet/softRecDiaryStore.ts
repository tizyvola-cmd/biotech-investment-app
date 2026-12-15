/**
 * Per-ticker free-text diary for Soft Rec detail modal (Catalyst Rec click).
 * localStorage — display / journal only; capital & dates live on investSimInputs.
 */

export type SoftRecDiaryNote = {
  ticker: string;
  text: string;
  updatedAt: string;
};

const STORAGE_KEY = "supernova.softRecDiary.v1";
const CHANGE_EVENT = "supernova-soft-rec-diary";

type Store = Record<string, SoftRecDiaryNote>;

const mem: { store: Store | null } = { store: null };

function safeGetItem(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    /* ignore */
  }
  return null;
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    /* ignore */
  }
}

function loadStore(): Store {
  if (mem.store) return mem.store;
  const raw = safeGetItem(STORAGE_KEY);
  if (!raw) {
    mem.store = {};
    return mem.store;
  }
  try {
    const parsed = JSON.parse(raw) as Store;
    mem.store = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    mem.store = {};
  }
  return mem.store;
}

function persist(store: Store): void {
  mem.store = store;
  safeSetItem(STORAGE_KEY, JSON.stringify(store));
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    /* ignore */
  }
}

function emptyNote(ticker: string): SoftRecDiaryNote {
  return { ticker, text: "", updatedAt: new Date().toISOString() };
}

export function getSoftRecDiaryNote(ticker: string): SoftRecDiaryNote {
  const tk = ticker.trim().toUpperCase();
  if (!tk) return emptyNote("");
  return loadStore()[tk] ?? emptyNote(tk);
}

export function setSoftRecDiaryNote(ticker: string, text: string): SoftRecDiaryNote {
  const tk = ticker.trim().toUpperCase();
  if (!tk) return emptyNote("");
  const store = { ...loadStore() };
  const prev = store[tk] ?? emptyNote(tk);
  if (prev.text === text) return prev;
  const trimmed = text.trim();
  if (!trimmed) {
    delete store[tk];
    persist(store);
    return emptyNote(tk);
  }
  const next: SoftRecDiaryNote = {
    ticker: tk,
    text,
    updatedAt: new Date().toISOString(),
  };
  store[tk] = next;
  persist(store);
  return next;
}

export function subscribeSoftRecDiary(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

/** Test helper */
export function __clearSoftRecDiaryForTests(): void {
  mem.store = null;
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}
