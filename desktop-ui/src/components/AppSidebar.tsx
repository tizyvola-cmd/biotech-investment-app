import { useEffect, useRef, useState, memo, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import type { AppScreen } from "../types";
import { useT, type TranslationKey } from "../shared/i18n";
import {
  canOpenScreenInNewWindow,
  openScreenInNewWindow,
} from "../shared/screenDeepLink";
import type { LossAnalysisProfile } from "../sheet/portfolioLossAnalysis";
import { readActiveWorkspace, writeActiveWorkspace } from "../shared/workspaceAccess";

type NavItem = {
  id: AppScreen;
  labelKey: TranslationKey;
  badge?: number;
};

/** Brand mark — readable supernova burst (not a tiny glyph on a gradient). */
function SuperNovaBrandMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-[rgb(var(--warn))]">
      <path
        fill="currentColor"
        d="M12 2l1.2 5.4 4.8-2.8-2.2 5.1 5.4.6-4.6 2.7 3.2 4.4-5.2-1.5-.6 5.4-2.8-4.7-2.8 4.7-.6-5.4-5.2 1.5 3.2-4.4L2.8 10.3l5.4-.6L6 4.6l4.8 2.8L12 2z"
      />
    </svg>
  );
}

type WorkspaceId = "nasdaq" | "vc";

const WORKSPACES: {
  id: WorkspaceId;
  titleKey: TranslationKey;
  items: NavItem[];
}[] = [
  {
    id: "nasdaq",
    titleKey: "sidebar.section.nasdaq",
    items: [
      { id: "catalystDesk", labelKey: "sidebar.item.catalystDesk" },
      { id: "calendar", labelKey: "sidebar.item.calendar" },
      { id: "discovery", labelKey: "sidebar.item.discovery" },
    ],
  },
  {
    id: "vc",
    titleKey: "sidebar.section.vc",
    items: [
      { id: "vcNews", labelKey: "sidebar.item.vcNews" },
      { id: "patentCliff", labelKey: "sidebar.item.patentCliff" },
      { id: "vcTraction", labelKey: "sidebar.item.vcTraction" },
      { id: "vcDealflow", labelKey: "sidebar.item.vcDealflow" },
      { id: "vi26Top5", labelKey: "sidebar.item.vi26Top5" },
      { id: "vi26UkItaly", labelKey: "sidebar.item.vi26UkItaly" },
      { id: "modalityPlatforms", labelKey: "sidebar.item.modalityPlatforms" },
      { id: "vcTrials", labelKey: "sidebar.item.vcTrials" },
      { id: "platformStartups", labelKey: "sidebar.item.platformStartups" },
      { id: "jobSearch", labelKey: "sidebar.item.jobSearch" },
    ],
  },
];

/**
 * Reachable screens that stay in a workspace but are not sidebar tabs.
 * Next Gen Scout is the researcher deep dive opened from Top 6 and UK & IT.
 * Hidden Nasdaq routes (Deep Dive / Clinical / …) must still pin the Nasdaq pill.
 */
const WORKSPACE_DESTINATIONS: Partial<Record<AppScreen, WorkspaceId>> = {
  nextGenScout: "vc",
  simulation: "nasdaq",
  clinical: "nasdaq",
  secK8: "nasdaq",
  financial: "nasdaq",
  eisDeepDive: "nasdaq",
  catalyst: "nasdaq",
  decisionLab: "nasdaq",
  piggyBank: "nasdaq",
  catalystFeed: "nasdaq",
  wind: "nasdaq",
  main: "nasdaq",
  models: "nasdaq",
};

const SCREEN_TO_WORKSPACE: Partial<Record<AppScreen, WorkspaceId>> = {
  ...(Object.fromEntries(
    WORKSPACES.flatMap((w) => w.items.map((item) => [item.id, w.id])),
  ) as Partial<Record<AppScreen, WorkspaceId>>),
  ...WORKSPACE_DESTINATIONS,
};

const WORKSPACE_TAB_LS = "sn-workspace-tab-v1";

function readWorkspaceTabMemory(): Partial<Record<WorkspaceId, AppScreen>> {
  try {
    const raw = localStorage.getItem(WORKSPACE_TAB_LS);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<WorkspaceId, AppScreen>>;
  } catch {
    return {};
  }
}

function writeWorkspaceTabMemory(mem: Partial<Record<WorkspaceId, AppScreen>>) {
  try {
    localStorage.setItem(WORKSPACE_TAB_LS, JSON.stringify(mem));
  } catch {
    /* ignore */
  }
}

/** Tab to open when the main menu picks a district (last tab in that district, else the first). */
export function workspaceEntryScreen(ws: WorkspaceId): AppScreen {
  const workspace = WORKSPACES.find((w) => w.id === ws);
  const fallback = workspace?.items[0]?.id ?? "catalystDesk";
  const allowed = new Set(workspace?.items.map((i) => i.id) ?? []);
  const remembered = readWorkspaceTabMemory()[ws];
  if (remembered && allowed.has(remembered)) return remembered;
  return fallback;
}

const SCREEN_LABEL_KEYS: Record<AppScreen, TranslationKey> = {
  main: "sidebar.item.mainDashboard",
  catalyst: "sidebar.item.catalystHub",
  simulation: "sidebar.item.simulation",
  clinical: "sidebar.item.clinical",
  secK8: "sidebar.item.secK8",
  decisionLab: "sidebar.item.decisionLab",
  catalystDesk: "sidebar.item.catalystDesk",
  wind: "sidebar.item.wind",
  piggyBank: "sidebar.item.piggyBank",
  financial: "sidebar.item.financial",
  models: "sidebar.item.modelAnalysis",
  catalystFeed: "sidebar.item.catalystFeed",
  eisDeepDive: "sidebar.item.eisDeepDive",
  calendar: "sidebar.item.calendar",
  discovery: "sidebar.item.discovery",
  blackFriday: "sidebar.item.blackFriday",
  patentCliff: "sidebar.item.patentCliff",
  vi26Top5: "sidebar.item.vi26Top5",
  vi26UkItaly: "sidebar.item.vi26UkItaly",
  nextGenScout: "sidebar.item.nextGenScout",
  modalityPlatforms: "sidebar.item.modalityPlatforms",
  vcTrials: "sidebar.item.vcTrials",
  platformStartups: "sidebar.item.platformStartups",
  vcNews: "sidebar.item.vcNews",
  vcTraction: "sidebar.item.vcTraction",
  vcDealflow: "sidebar.item.vcDealflow",
  jobSearch: "sidebar.item.jobSearch",
  vi26Founders: "sidebar.item.vi26Founders",
  testerMonitor: "sidebar.item.testerMonitor",
  system: "sidebar.item.system",
};

export { SCREEN_LABEL_KEYS };

const VC_SCREENS = new Set<AppScreen>([
  ...(WORKSPACES.find((w) => w.id === "vc")?.items.map((i) => i.id) ?? []),
  ...Object.entries(WORKSPACE_DESTINATIONS)
    .filter((entry): entry is [string, WorkspaceId] => entry[1] === "vc")
    .map(([id]) => id as AppScreen),
]);

/** True when the active screen belongs to the VC workspace. */
export function isVcWorkspaceScreen(screen: AppScreen): boolean {
  return VC_SCREENS.has(screen);
}

type CtxMenu = { screen: AppScreen; x: number; y: number };

/** Cursor-style top navigation — tabs across the top, not a left rail. */
export const AppSidebar = memo(function AppSidebar({
  screen,
  onScreen,
  onEvalLabNav: _onEvalLabNav,
  apiOk: _apiOk,
  showAccessAdmin = false,
  showSystemAdmin = false,
  accountEmail = null,
  onSignOut,
  accessAlertCount = 0,
  vcOnly = false,
  onOpenWorkspace,
}: {
  screen: AppScreen;
  onScreen: (s: AppScreen) => void;
  onEvalLabNav?: (profile: LossAnalysisProfile) => void;
  apiOk: boolean | null;
  /** Owner-only Access admin tab (approve users + usage minutes). */
  showAccessAdmin?: boolean;
  /** Owner-only System tab (themes, remote, token). */
  showSystemAdmin?: boolean;
  accountEmail?: string | null;
  onSignOut?: () => void;
  /** Pending Access inbox items (Basic / Premium / Contact / UI issues) → 🔔. */
  accessAlertCount?: number;
  /** VC Opportunity scouting accounts — hide Nasdaq workspace entirely. */
  vcOnly?: boolean;
  /** Jump straight into the other session. Full-access accounts only. */
  onOpenWorkspace?: (ws: WorkspaceId) => void;
  /** Kept for App.tsx compatibility; top nav is always visible. */
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const t = useT();
  const allowPopout = canOpenScreenInNewWindow();
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null);
  /** Paint the clicked tab immediately — App's screen update can lag Home. */
  const [pendingScreen, setPendingScreen] = useState<AppScreen | null>(null);
  /** Optimistic Nasdaq↔VC pill while Deep Dive / heavy desk unmounts. */
  const [pendingWorkspace, setPendingWorkspace] = useState<WorkspaceId | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const pointerWorkspaceRef = useRef<WorkspaceId | null>(null);

  useEffect(() => {
    if (pendingScreen != null && pendingScreen === screen) {
      setPendingScreen(null);
    }
  }, [screen, pendingScreen]);

  const visualScreen = pendingScreen ?? screen;
  const screenWorkspace = SCREEN_TO_WORKSPACE[visualScreen];
  const activeWorkspace: WorkspaceId = vcOnly
    ? "vc"
    : pendingWorkspace ??
      screenWorkspace ??
      readActiveWorkspace();

  useEffect(() => {
    if (!pendingWorkspace) return;
    if (screenWorkspace === pendingWorkspace) {
      setPendingWorkspace(null);
    }
  }, [screenWorkspace, pendingWorkspace]);

  useEffect(() => {
    const ws = SCREEN_TO_WORKSPACE[screen];
    if (!ws) return;
    try {
      writeActiveWorkspace(ws);
    } catch {
      /* ignore */
    }
    const visible = WORKSPACES.some(
      (w) => w.id === ws && w.items.some((item) => item.id === screen),
    );
    if (!visible) return;
    const prev = readWorkspaceTabMemory();
    if (prev[ws] === screen) return;
    writeWorkspaceTabMemory({ ...prev, [ws]: screen });
  }, [screen]);

  /** Set on pointerdown so the following click does not call navigate twice. */
  const pointerNavRef = useRef<AppScreen | null>(null);

  const go = (id: AppScreen) => {
    if (id === screen && pendingScreen == null) return;
    // Already arming this tab — ignore duplicate (mousedown + click used to fire twice).
    if (pendingScreen === id) return;
    // Highlight this tab before App swaps the heavy desk (navigateTo waits for paint).
    flushSync(() => setPendingScreen(id));
    onScreen(id);
  };

  const visibleTabs =
    WORKSPACES.find((w) => w.id === activeWorkspace)?.items ?? WORKSPACES[0].items;

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", close);
    };
  }, [ctxMenu]);

  const openPopout = (id: AppScreen) => {
    setCtxMenu(null);
    openScreenInNewWindow(id);
  };

  const navButtonProps = (
    id: AppScreen,
    active: boolean,
    variant: "pill" | "link" = "pill",
  ) => ({
    type: "button" as const,
    className: `app-sidebar-nav-btn ${variant === "link" ? "app-sidebar-nav-btn--link" : ""} relative z-10 cursor-pointer inline-flex items-center gap-1.5 shrink-0 text-[13px] font-medium transition-[color,background-color] duration-75 ${
      variant === "pill"
        ? `rounded-full px-3.5 py-1.5 ${
            active
              ? "bg-[rgb(var(--accent))] text-white"
              : "text-ink-muted hover:text-ink hover:bg-[rgb(var(--accent))]/12"
          }`
        : `rounded-md px-2 py-1 ${
            active
              ? "text-[rgb(var(--purple-soft))]"
              : "text-ink-muted hover:text-ink"
          }`
    }`,
    "aria-current": active ? ("page" as const) : undefined,
    "data-screen": id,
    onMouseDown: (e: MouseEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      pointerNavRef.current = id;
      go(id);
    },
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      // Mouse: already handled on mousedown. Keyboard (Enter/Space): no prior arm.
      if (pointerNavRef.current === id) {
        pointerNavRef.current = null;
        return;
      }
      go(id);
    },
    onAuxClick: (e: MouseEvent<HTMLButtonElement>) => {
      if (!allowPopout || e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      openPopout(id);
    },
    onContextMenu: (e: MouseEvent<HTMLButtonElement>) => {
      if (!allowPopout) return;
      e.preventDefault();
      e.stopPropagation();
      setCtxMenu({ screen: id, x: e.clientX, y: e.clientY });
    },
    title: allowPopout ? t("sidebar.openInNewWindowTip") : undefined,
  });

  const brand = (
    <div className="flex items-center gap-2 shrink-0">
      <SuperNovaBrandMark />
      <p className="font-bold text-[13px] tracking-[0.2em] leading-none hidden sm:block uppercase">
        SuperNova
      </p>
    </div>
  );

  return (
    <aside
      className="app-sidebar relative z-[60] isolate pointer-events-auto flex shrink-0 items-center gap-3 h-12 min-h-12 w-full border-b border-[rgb(var(--border))]/40 bg-[rgb(var(--bg-deep))] pl-2 pr-3 sm:pr-4"
      aria-label="Main"
    >
      <nav className="app-sidebar-nav mr-auto flex flex-1 items-center justify-start gap-1 min-w-0 overflow-x-auto overflow-y-hidden py-0.5">
          {!vcOnly && onOpenWorkspace ? (
            <div
              className="mr-1 flex shrink-0 items-center gap-0.5 border-r border-[rgb(var(--border))]/50 pr-2"
              role="tablist"
              aria-label={t("sidebar.homeMenu")}
            >
              {WORKSPACES.map((w) => {
                const on = activeWorkspace === w.id;
                const switchTo = () => {
                  if (on && pendingWorkspace == null) return;
                  if (pendingWorkspace === w.id) return;
                  flushSync(() => setPendingWorkspace(w.id));
                  onOpenWorkspace(w.id);
                };
                return (
                  <button
                    key={w.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    data-workspace={w.id}
                    className={`relative z-20 cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                      on
                        ? "bg-[rgb(var(--ink))] text-[rgb(var(--bg-deep))]"
                        : "text-ink-muted hover:text-ink hover:bg-[rgb(var(--accent))]/12"
                    }`}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      pointerWorkspaceRef.current = w.id;
                      switchTo();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (pointerWorkspaceRef.current === w.id) {
                        pointerWorkspaceRef.current = null;
                        return;
                      }
                      switchTo();
                    }}
                  >
                    {t(w.titleKey)}
                  </button>
                );
              })}
            </div>
          ) : null}
          <div
            className="flex items-center gap-1 shrink-0"
            role="tablist"
            aria-label={t(
              WORKSPACES.find((w) => w.id === activeWorkspace)?.titleKey ??
                "sidebar.section.nasdaq",
            )}
          >
            {visibleTabs.map((item) => {
              const active = visualScreen === item.id;
              return (
                <button key={item.id} {...navButtonProps(item.id, active)}>
                  <span className="whitespace-nowrap pointer-events-none">
                    {t(item.labelKey)}
                  </span>
                  {item.badge != null && (
                    <span className="text-[9px] font-bold px-1 py-0.5 rounded-full bg-accent/20 text-accent">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

      <div className="ml-auto flex items-center gap-1.5 shrink-0">
          {brand}
          {showAccessAdmin ? (
            <button
              {...navButtonProps("testerMonitor", visualScreen === "testerMonitor", "link")}
              title={
                accessAlertCount > 0
                  ? t("sidebar.accessAlertTip", { n: accessAlertCount })
                  : allowPopout
                    ? t("sidebar.openInNewWindowTip")
                    : undefined
              }
            >
              <span className="pointer-events-none inline-flex items-center gap-1">
                {t("sidebar.item.testerMonitor")}
                {accessAlertCount > 0 ? (
                  <span
                    className="inline-flex items-center gap-0.5 text-[12px] leading-none"
                    aria-label={t("sidebar.accessAlertTip", { n: accessAlertCount })}
                  >
                    <span aria-hidden>🔔</span>
                    {accessAlertCount > 1 ? (
                      <span className="text-[9px] font-bold tabular-nums text-[rgb(var(--warn))]">
                        {accessAlertCount > 99 ? "99+" : accessAlertCount}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </span>
            </button>
          ) : null}
          {showSystemAdmin ? (
            <button {...navButtonProps("system", visualScreen === "system", "link")}>
              <span className="pointer-events-none">{t("sidebar.item.system")}</span>
            </button>
          ) : null}
          {onSignOut ? (
            <button
              type="button"
              className="app-sidebar-nav-btn app-sidebar-nav-btn--link relative z-10 cursor-pointer inline-flex items-center gap-1.5 shrink-0 rounded-md px-2 py-1 text-[13px] font-medium text-ink-muted hover:text-ink"
              title={accountEmail || t("sidebar.item.system")}
              onClick={onSignOut}
            >
              <span className="pointer-events-none">{t("topbar.signOut")}</span>
            </button>
          ) : null}
        </div>

      {ctxMenu ? (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-[80] min-w-[11rem] rounded-lg border border-[rgb(var(--border))]/70 bg-[rgb(var(--surface-elevated))] shadow-lg py-1 text-[11px]"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className="w-full text-left px-3 py-1.5 hover:bg-[rgb(var(--panel-feed-row-hover))]/90 text-ink"
            onClick={() => openPopout(ctxMenu.screen)}
          >
            {t("sidebar.openInNewWindow")}
          </button>
        </div>
      ) : null}
    </aside>
  );
});
