/**
 * BlackFriday product wishlist — saved searches of interest (browser localStorage).
 */

export type BlackFridayWishlistItem = {
  id: string;
  query: string;
  title?: string | null;
  bestPrice?: number | null;
  benchmarkPrice?: number | null;
  bestSavingsEur?: number | null;
  packLiters?: number | null;
  offerCount?: number | null;
  savedAt: string;
  lastCheckedAt?: string | null;
};

const LS_KEY = "supernova:black-friday-wishlist";
const MAX_ITEMS = 40;
const CHANGED_EVENT = "supernova:black-friday-wishlist-changed";

function nowIso(): string {
  return new Date().toISOString();
}

function normQuery(q: string): string {
  return q.trim().replace(/\s+/g, " ");
}

function makeId(query: string): string {
  return normQuery(query).toLowerCase();
}

function readRaw(): BlackFridayWishlistItem[] {
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: BlackFridayWishlistItem[] = [];
    for (const row of parsed) {
      if (!row || typeof row !== "object") continue;
      const rec = row as Record<string, unknown>;
      const query = typeof rec.query === "string" ? normQuery(rec.query) : "";
      if (query.length < 2) continue;
      const id = typeof rec.id === "string" && rec.id ? rec.id : makeId(query);
      out.push({
        id,
        query,
        title: typeof rec.title === "string" ? rec.title : null,
        bestPrice: typeof rec.bestPrice === "number" ? rec.bestPrice : null,
        benchmarkPrice: typeof rec.benchmarkPrice === "number" ? rec.benchmarkPrice : null,
        bestSavingsEur: typeof rec.bestSavingsEur === "number" ? rec.bestSavingsEur : null,
        offerCount: typeof rec.offerCount === "number" ? rec.offerCount : null,
        savedAt: typeof rec.savedAt === "string" ? rec.savedAt : nowIso(),
        lastCheckedAt: typeof rec.lastCheckedAt === "string" ? rec.lastCheckedAt : null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function writeAll(items: BlackFridayWishlistItem[]): void {
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    /* quota / private mode */
  }
  try {
    window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

export function listBlackFridayWishlist(): BlackFridayWishlistItem[] {
  return readRaw().sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || ""));
}

export function isOnBlackFridayWishlist(query: string): boolean {
  const id = makeId(query);
  if (!id) return false;
  return readRaw().some((x) => x.id === id);
}

export function upsertBlackFridayWishlistItem(
  partial: Omit<BlackFridayWishlistItem, "id" | "savedAt"> & {
    id?: string;
    savedAt?: string;
    keepSavedAt?: boolean;
  },
): BlackFridayWishlistItem {
  const query = normQuery(partial.query);
  const id = partial.id || makeId(query);
  const items = readRaw();
  const idx = items.findIndex((x) => x.id === id);
  const prev = idx >= 0 ? items[idx] : null;
  const next: BlackFridayWishlistItem = {
    id,
    query,
    title: partial.title ?? prev?.title ?? null,
    bestPrice: partial.bestPrice ?? prev?.bestPrice ?? null,
    benchmarkPrice: partial.benchmarkPrice ?? prev?.benchmarkPrice ?? null,
    bestSavingsEur: partial.bestSavingsEur ?? prev?.bestSavingsEur ?? null,
    offerCount: partial.offerCount ?? prev?.offerCount ?? null,
    savedAt:
      partial.keepSavedAt && prev?.savedAt
        ? prev.savedAt
        : partial.savedAt || prev?.savedAt || nowIso(),
    lastCheckedAt: partial.lastCheckedAt ?? prev?.lastCheckedAt ?? null,
  };
  if (idx >= 0) items.splice(idx, 1);
  items.unshift(next);
  writeAll(items);
  return next;
}

export function removeBlackFridayWishlistItem(queryOrId: string): void {
  const id = makeId(queryOrId);
  writeAll(readRaw().filter((x) => x.id !== id && x.query.toLowerCase() !== id));
}

export function subscribeBlackFridayWishlist(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGED_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGED_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
