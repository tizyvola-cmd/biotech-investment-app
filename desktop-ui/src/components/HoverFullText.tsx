import type { ReactNode } from "react";

/** True when the visible string was shortened with an ellipsis. */
export function looksTruncated(text: string | null | undefined): boolean {
  const s = String(text ?? "");
  return /…$/.test(s) || /\.\.\.$/.test(s);
}

/**
 * Short label with a hover banner that shows the full phrase.
 * Use whenever the UI abbreviates with "…" or CSS truncate.
 */
export function HoverFullText({
  text,
  full,
  className = "",
  align = "left",
  children,
}: {
  /** Visible (possibly abbreviated) text. */
  text: string;
  /** Full phrase for the hover banner. Defaults to `text`. */
  full?: string | null;
  className?: string;
  align?: "left" | "right";
  children?: ReactNode;
}) {
  const tip = String(full || text || "").trim();
  const visible = String(text ?? "");
  const showTip =
    Boolean(tip) &&
    (Boolean(full && full.trim() !== visible.trim()) || looksTruncated(visible));

  if (!showTip) {
    return <span className={className}>{children ?? visible}</span>;
  }

  return (
    <span className={`group/fulltip relative inline-block max-w-full ${className}`.trim()}>
      <span className="cursor-help border-b border-dotted border-current/35">
        {children ?? visible}
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-[80] top-full mt-1.5 hidden max-h-[40vh] w-[min(22rem,78vw)] overflow-y-auto rounded-xl border border-white/[0.14] bg-[#121729] px-3 py-2.5 text-left text-[11px] font-normal normal-case tracking-normal leading-snug text-[#E8EEF8] shadow-2xl group-hover/fulltip:block ${
          align === "left" ? "left-0" : "right-0"
        }`}
      >
        {tip}
      </span>
    </span>
  );
}
