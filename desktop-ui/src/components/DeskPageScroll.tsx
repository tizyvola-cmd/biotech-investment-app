/**
 * Shared page scrollport for Catalyst Days, Deep Dive, Discovery, Calendar.
 *
 * Flex child of the App content shell (`flex flex-col flex-1 min-h-0
 * overflow-hidden`). THIS node is the only full-height Y scrollbar —
 * html/body/#root stay overflow:hidden (index.css). Do not use
 * position:absolute here: it paired with a document/root bar on Windows.
 */
import type { ReactNode } from "react";

export function DeskPageScroll({
  children,
  className = "",
  "data-page": dataPage,
  overflow = "auto",
}: {
  children: ReactNode;
  className?: string;
  "data-page"?: string;
  overflow?: "auto" | "hidden";
}) {
  const fillHidden = overflow === "hidden";
  return (
    <div
      data-page={dataPage}
      className={`desk-page-scroll flex flex-col flex-1 min-h-0 w-full max-w-full overscroll-contain bg-[rgb(var(--bg-deep))] [scrollbar-gutter:auto] ${
        fillHidden
          ? "overflow-hidden"
          : "overflow-y-auto overflow-x-hidden"
      } ${className}`.trim()}
    >
      {children}
    </div>
  );
}
