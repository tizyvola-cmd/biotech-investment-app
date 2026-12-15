/**
 * Desk workspace scope after Request Access.
 * VC-only accounts see Opportunity scouting (UK/IT) and never Nasdaq.
 */
import type { AppScreen } from "../types";
import { isAllowedOwnerEmail } from "../sheet/testerSession";

export type WorkspaceAccessScope = "full" | "vc";
export type DeskWorkspace = "nasdaq" | "vc";

const LS_SCOPE = "sn_workspace_access_v1";
const WORKSPACE_LS = "sn-workspace-v1";
const ENTER_WS_KEY = "sn_enter_workspace";

export function readActiveWorkspace(): DeskWorkspace {
  if (typeof window === "undefined") return "nasdaq";
  try {
    const saved = localStorage.getItem(WORKSPACE_LS);
    if (saved === "nasdaq" || saved === "vc") return saved;
  } catch {
    /* ignore */
  }
  return "nasdaq";
}

export function writeActiveWorkspace(ws: DeskWorkspace): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(WORKSPACE_LS, ws);
  } catch {
    /* ignore */
  }
}

/** Landing sign-up / sign-in arms the session to open once the desk unlocks. */
export function armWorkspaceEntry(ws: DeskWorkspace): void {
  writeActiveWorkspace(ws);
  try {
    sessionStorage.setItem(ENTER_WS_KEY, ws);
  } catch {
    /* ignore */
  }
}

export function consumeWorkspaceEntry(): DeskWorkspace | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ENTER_WS_KEY);
    if (raw !== "nasdaq" && raw !== "vc") return null;
    sessionStorage.removeItem(ENTER_WS_KEY);
    return raw;
  } catch {
    return null;
  }
}

export function clearWorkspaceEntry(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(ENTER_WS_KEY);
  } catch {
    /* ignore */
  }
}

const VC_SCREENS: ReadonlySet<AppScreen> = new Set([
  "patentCliff",
  "vi26Top5",
  "vi26UkItaly",
  "nextGenScout",
  "modalityPlatforms",
  "vcTrials",
  "platformStartups",
  "vcNews",
  "vcTraction",
  "vcDealflow",
  "jobSearch",
  "vi26Founders",
]);

export function isVcOnlyScreen(screen: AppScreen): boolean {
  return VC_SCREENS.has(screen);
}

export function readWorkspaceAccessScope(): WorkspaceAccessScope {
  if (typeof window === "undefined") return "full";
  try {
    return localStorage.getItem(LS_SCOPE) === "vc" ? "vc" : "full";
  } catch {
    return "full";
  }
}

export function writeWorkspaceAccessScope(scope: WorkspaceAccessScope): void {
  if (typeof window === "undefined") return;
  try {
    if (scope === "vc") localStorage.setItem(LS_SCOPE, "vc");
    else localStorage.removeItem(LS_SCOPE);
  } catch {
    /* ignore */
  }
}

/** Derive scope from access/register interest_edition (+ owner override). */
export function scopeFromInterestEdition(
  edition: string | null | undefined,
  email?: string | null,
): WorkspaceAccessScope {
  if (email && isAllowedOwnerEmail(email)) return "full";
  const ed = String(edition || "").trim().toLowerCase();
  return ed === "vc" ? "vc" : "full";
}

export function defaultScreenForScope(scope: WorkspaceAccessScope): AppScreen {
  return scope === "vc" ? "vi26UkItaly" : "catalystDesk";
}

export function clampScreenToScope(
  screen: AppScreen,
  scope: WorkspaceAccessScope,
): AppScreen {
  if (scope !== "vc") return screen;
  return isVcOnlyScreen(screen) ? screen : defaultScreenForScope(scope);
}
