/** Cross-tab handoff: UK & Italy (or other desks) → Next Gen Scout deep dive. */
import type { NextGenPlatformId, NextGenSupplyNode } from "./nextGenScoutMeta";

export type NextGenScoutFocus = {
  laneId: string;
  institute?: string;
  person?: string;
  platformId?: NextGenPlatformId;
  /** Sunburst indication — scopes deep-dive inclusion when lane is shared. */
  indicationName?: string;
};

function normInst(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Map desk / OpenAlex institute labels onto a lane supply node name. */
export function resolveInstituteInSupply(
  wanted: string | null | undefined,
  supply: NextGenSupplyNode[],
): string | null {
  const raw = (wanted || "").trim();
  if (!raw || !supply.length) return null;
  const exact = supply.find((n) => n.institute === raw);
  if (exact) return exact.institute;
  const want = normInst(raw);
  if (!want) return null;
  const exactNorm = supply.find((n) => normInst(n.institute) === want);
  if (exactNorm) return exactNorm.institute;
  const partial = supply.find((n) => {
    const inst = normInst(n.institute);
    return inst.includes(want) || want.includes(inst);
  });
  if (partial) return partial.institute;
  const wantToks = want.split(" ").filter((t) => t.length > 3);
  let best: { name: string; score: number } | null = null;
  for (const n of supply) {
    const instToks = new Set(normInst(n.institute).split(" ").filter((t) => t.length > 3));
    const score = wantToks.filter((t) => instToks.has(t)).length;
    if (score >= 2 && (!best || score > best.score)) {
      best = { name: n.institute, score };
    }
  }
  return best?.name ?? null;
}

const KEY = "supernova.nextGenScoutFocus";

/** In-memory copy — survives React Strict Mode remount (sessionStorage clear races). */
let stickyFocus: NextGenScoutFocus | null = null;

export function stashNextGenScoutFocus(focus: NextGenScoutFocus): void {
  stickyFocus = focus;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(focus));
  } catch {
    /* ignore quota / private mode */
  }
}

/** Read without clearing — safe under React Strict Mode double-mount. */
export function peekNextGenScoutFocus(): NextGenScoutFocus | null {
  if (stickyFocus?.laneId) return stickyFocus;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NextGenScoutFocus;
    if (!parsed?.laneId || typeof parsed.laneId !== "string") return null;
    stickyFocus = parsed;
    return parsed;
  } catch {
    return null;
  }
}

/** Clear a pending focus after Scout has applied it (call after a short delay). */
export function clearNextGenScoutFocus(): void {
  stickyFocus = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Read and clear a pending focus (once). Prefer peek + delayed clear after apply. */
export function takeNextGenScoutFocus(): NextGenScoutFocus | null {
  const parsed = peekNextGenScoutFocus();
  if (parsed) clearNextGenScoutFocus();
  return parsed;
}
