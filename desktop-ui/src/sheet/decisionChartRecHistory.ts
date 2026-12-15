import type { DecisionChartTickerRow, DecisionRec } from "./decisionChartLogic";

export type StoredRecSnapshot = { at: string; rec: DecisionRec };

export type RecTransitionDisplay = {
  at: string;
  atLabel: string;
  from: DecisionRec;
  to: DecisionRec;
  letter: "B" | "S" | "H" | "R";
  /** 0–100 position on the timeline strip (time-ordered). */
  posPct: number;
};

/** v2: invalidate Soft-REC snapshots written in a48f7ac..b356f16 contamination window. */
const STORAGE_KEY = "supernova_decision_rec_history.v2";
/** One-shot flag: hydrated from durable server JSONL after v2 bump. */
const HYDRATED_FLAG = "supernova_decision_rec_history.v2.hydrated";

const MAX_SNAPSHOTS_PER_KEY = 48;
const TIMELINE_MS = 21 * 86_400_000;

type RecHistoryStore = Record<string, StoredRecSnapshot[]>;

function recToLetter(rec: DecisionRec): RecTransitionDisplay["letter"] {
  switch (rec) {
    case "buy":
      return "B";
    case "sell":
      return "S";
    case "hold":
      return "H";
    default:
      return "R";
  }
}

// Every mounted price chart reads this store on each rec refresh; re-parsing the
// whole snapshot history per chart is pure garbage, so keep the last parse.
let parsedRaw: string | null = null;
let parsedStore: RecHistoryStore = {};
let hydrateStarted = false;

function loadStore(): RecHistoryStore {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    if (raw === parsedRaw) return parsedStore;
    const p = JSON.parse(raw) as RecHistoryStore;
    parsedStore = p && typeof p === "object" ? p : {};
    parsedRaw = raw;
    return parsedStore;
  } catch {
    return {};
  }
}

function saveStore(store: RecHistoryStore): void {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = JSON.stringify(store);
    localStorage.setItem(STORAGE_KEY, raw);
    parsedRaw = raw;
    parsedStore = store;
  } catch {
    /* quota */
  }
}

function mergeSnaps(
  a: StoredRecSnapshot[] | undefined,
  b: StoredRecSnapshot[] | undefined,
): StoredRecSnapshot[] {
  const byAt = new Map<string, StoredRecSnapshot>();
  for (const s of [...(a ?? []), ...(b ?? [])]) {
    if (!s?.at || !s?.rec) continue;
    byAt.set(`${s.at}::${s.rec}`, s);
  }
  return [...byAt.values()]
    .sort((x, y) => x.at.localeCompare(y.at))
    .slice(-MAX_SNAPSHOTS_PER_KEY);
}

/** Fire-and-forget durable append (never blocks UI / REC). */
function postDurableRecEvents(
  events: Array<{ key: string; at: string; rec: DecisionRec }>,
): void {
  if (typeof window === "undefined" || !events.length) return;
  void import("../api/supernova")
    .then(({ api }) =>
      api(
        "/api/research/decision-rec-history",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ events }),
        },
        { timeoutMs: 8_000 },
      ),
    )
    .catch(() => {
      /* storage only */
    });
}

/**
 * After a cache-key bump, pull server JSONL into localStorage once so chart
 * history is not lost. Logging/storage only — does not change REC.
 */
export function hydrateDecisionRecHistoryFromServer(): void {
  if (typeof window === "undefined" || hydrateStarted) return;
  hydrateStarted = true;
  try {
    if (localStorage.getItem(HYDRATED_FLAG) === "1") {
      const local = loadStore();
      if (Object.keys(local).length > 0) return;
    }
  } catch {
    /* continue */
  }
  void import("../api/supernova")
    .then(({ api }) =>
      api<{ ok?: boolean; by_key?: RecHistoryStore }>(
        "/api/research/decision-rec-history?limit=20000",
        undefined,
        { timeoutMs: 12_000 },
      ),
    )
    .then((res) => {
      const remote = res?.by_key;
      if (!remote || typeof remote !== "object") return;
      const local = loadStore();
      const merged: RecHistoryStore = { ...local };
      for (const [key, snaps] of Object.entries(remote)) {
        if (!Array.isArray(snaps)) continue;
        merged[key] = mergeSnaps(local[key], snaps as StoredRecSnapshot[]);
      }
      saveStore(merged);
      try {
        localStorage.setItem(HYDRATED_FLAG, "1");
      } catch {
        /* ignore */
      }
    })
    .catch(() => {
      /* offline / first boot */
    });
}

function fmtDayLabel(iso: string, it: boolean): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(it ? "it-IT" : "en-GB", { day: "2-digit", month: "2-digit" });
}

function appendRecSnapshots(
  entries: Array<{ key: string; rec: DecisionRec }>,
): void {
  if (typeof localStorage === "undefined" || !entries.length) return;
  hydrateDecisionRecHistoryFromServer();
  const store = loadStore();
  const now = new Date().toISOString();
  let changed = false;
  const durable: Array<{ key: string; at: string; rec: DecisionRec }> = [];

  for (const entry of entries) {
    if (!entry.key || !entry.rec) continue;
    const hist = store[entry.key] ?? [];
    const last = hist[hist.length - 1];
    if (last?.rec === entry.rec && last.at.slice(0, 10) === now.slice(0, 10)) continue;
    const next = [...hist, { at: now, rec: entry.rec }];
    store[entry.key] = next.slice(-MAX_SNAPSHOTS_PER_KEY);
    durable.push({ key: entry.key, at: now, rec: entry.rec });
    changed = true;
  }

  if (changed) {
    saveStore(store);
    postDurableRecEvents(durable);
  }
}

/** Append snapshots when recommendation changes (Evaluation Lab refresh). */
export function recordDecisionRecSnapshots(rows: DecisionChartTickerRow[]): void {
  appendRecSnapshots(rows.map((row) => ({ key: row.key, rec: row.rec })));
}

/**
 * Catalyst Rec / ops.byKey → same durable history Deep Dive under-curve reads.
 * Maps operative actions onto DecisionRec (none → skip).
 */
export function recordOperationalRecByKey(
  byKey: Iterable<{ key: string; action: string }>,
): void {
  const entries: Array<{ key: string; rec: DecisionRec }> = [];
  for (const row of byKey) {
    const a = row.action;
    if (a === "buy" || a === "sell" || a === "hold" || a === "review") {
      entries.push({ key: row.key, rec: a });
    }
  }
  appendRecSnapshots(entries);
}

/** Zone crossings to Buy/Sell (and from Review) for the detail timeline. */
export function getDecisionRecTransitions(
  key: string,
  it: boolean,
  nowMs: number = Date.now(),
): RecTransitionDisplay[] {
  hydrateDecisionRecHistoryFromServer();
  const hist = (loadStore()[key] ?? []).filter((s) => Number.isFinite(Date.parse(s.at)));
  if (hist.length < 2) return [];

  const windowStart = nowMs - TIMELINE_MS;
  const inWindow = hist.filter((s) => Date.parse(s.at) >= windowStart);
  const series = inWindow.length >= 2 ? inWindow : hist.slice(-Math.min(hist.length, 12));

  const transitions: Omit<RecTransitionDisplay, "posPct">[] = [];
  for (let i = 1; i < series.length; i += 1) {
    const prev = series[i - 1]!;
    const cur = series[i]!;
    if (cur.rec === prev.rec) continue;
    if (cur.rec !== "buy" && cur.rec !== "sell") continue;
    if (prev.rec === "review" || prev.rec === "hold" || prev.rec !== cur.rec) {
      transitions.push({
        at: cur.at,
        atLabel: fmtDayLabel(cur.at, it),
        from: prev.rec,
        to: cur.rec,
        letter: recToLetter(cur.rec),
      });
    }
  }

  if (!transitions.length) return [];

  const t0 = Date.parse(series[0]!.at);
  const t1 = Date.parse(series[series.length - 1]!.at);
  const span = Math.max(t1 - t0, 86_400_000);

  return transitions.map((t) => ({
    ...t,
    posPct: Math.max(4, Math.min(96, ((Date.parse(t.at) - t0) / span) * 100)),
  }));
}

export type RecEpisodeFromHistory = {
  rec: "buy" | "sell";
  startIso: string;
  /** Null = still the current rec. */
  endIso: string | null;
};

/**
 * Every BUY/SELL window ever recorded for this row key — the price chart keeps
 * closed windows painted so the user sees the recommendation track, not only
 * the live one.
 */
export function recEpisodesFromHistory(key: string): RecEpisodeFromHistory[] {
  hydrateDecisionRecHistoryFromServer();
  const k = key.trim();
  if (!k) return [];
  const hist = (loadStore()[k] ?? [])
    .filter((s) => Number.isFinite(Date.parse(s.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (!hist.length) return [];

  const out: RecEpisodeFromHistory[] = [];
  let i = 0;
  while (i < hist.length) {
    const rec = hist[i]!.rec;
    let last = i;
    while (last + 1 < hist.length && hist[last + 1]!.rec === rec) last += 1;
    if (rec === "buy" || rec === "sell") {
      out.push({
        rec,
        startIso: hist[i]!.at,
        endIso: last + 1 < hist.length ? hist[last + 1]!.at : null,
      });
    }
    i = last + 1;
  }
  return out;
}

/** ISO start of the current contiguous BUY streak for this Decision Chart row key. */
export function latestBuyStreakStartIso(key: string): string | null {
  const k = key.trim();
  if (!k) return null;
  const hist = loadStore()[k] ?? [];
  if (!hist.length) return null;
  let i = hist.length - 1;
  if (hist[i]!.rec !== "buy") return null;
  while (i > 0 && hist[i - 1]!.rec === "buy") i -= 1;
  return hist[i]!.at;
}

/**
 * Soft BUY/SELL windows across every CD key for a ticker — Catalyst Rec is
 * ticker-collapsed; Deep Dive charts must not miss a sibling Soft BUY streak.
 */
export function recEpisodesFromTickerHistory(ticker: string): RecEpisodeFromHistory[] {
  hydrateDecisionRecHistoryFromServer();
  const tk = ticker.trim().toUpperCase();
  if (!tk) return [];
  const prefix = `${tk}|`;
  const store = loadStore();
  const out: RecEpisodeFromHistory[] = [];
  for (const key of Object.keys(store)) {
    if (key.trim().toUpperCase() !== tk && !key.trim().toUpperCase().startsWith(prefix)) {
      continue;
    }
    out.push(...recEpisodesFromHistory(key));
  }
  return out.sort((a, b) => a.startIso.localeCompare(b.startIso));
}

/** Earliest start of any open Soft BUY streak among CD keys for this ticker. */
export function latestBuyStreakStartIsoForTicker(ticker: string): string | null {
  hydrateDecisionRecHistoryFromServer();
  const tk = ticker.trim().toUpperCase();
  if (!tk) return null;
  const prefix = `${tk}|`;
  const store = loadStore();
  let best: string | null = null;
  for (const key of Object.keys(store)) {
    const ku = key.trim().toUpperCase();
    if (ku !== tk && !ku.startsWith(prefix)) continue;
    const start = latestBuyStreakStartIso(key);
    if (!start) continue;
    if (!best || start < best) best = start;
  }
  return best;
}

/** Test helper */
export function __clearDecisionRecHistoryForTests(): void {
  parsedRaw = null;
  parsedStore = {};
  hydrateStarted = false;
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(HYDRATED_FLAG);
}
