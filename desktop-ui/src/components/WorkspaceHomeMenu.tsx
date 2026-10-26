/**
 * Main menu — only Nasdaq and VC, centered on the page.
 * Choosing one opens that district and its tabs.
 */
import { useT } from "../shared/i18n";

export function WorkspaceHomeMenu({
  onOpen,
}: {
  onOpen: (ws: "nasdaq" | "vc") => void;
}) {
  const t = useT();
  const pill =
    "cursor-pointer rounded-full bg-[rgb(var(--ink))] px-8 py-2.5 text-[15px] font-semibold tracking-wide text-[rgb(var(--bg-deep))] transition-opacity hover:opacity-80";

  return (
    <div className="flex flex-1 min-h-0 items-center justify-center px-6">
      <nav className="flex items-center gap-3" aria-label={t("sidebar.homeMenu")}>
        <button type="button" className={pill} onClick={() => onOpen("nasdaq")}>
          {t("sidebar.section.nasdaq")}
        </button>
        <button type="button" className={pill} onClick={() => onOpen("vc")}>
          {t("sidebar.section.vc")}
        </button>
      </nav>
    </div>
  );
}
