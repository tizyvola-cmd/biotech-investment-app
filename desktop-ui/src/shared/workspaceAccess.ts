/**
 * Desk workspace scope after Request Access.
 * VC-only accounts see Opportunity scouting (UK/IT) and never Nasdaq.
 */
import type { AppScreen } from "../types";
import { isAllowedOwnerEmail } from "../sheet/testerSession";

export type WorkspaceAccessScope = "full" | "vc";

const LS_SCOPE = "sn_workspace_access_v1";

const VC_SCREENS: ReadonlySet<AppScreen> = new Set([
  "patentCliff",
  "vi26Top5",
  "vi26UkItaly",
  "nextGenScout",
  "modalityPlatforms",
  "platformStartups",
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
