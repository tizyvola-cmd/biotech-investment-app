import { useRef, useState, type ReactNode } from "react";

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

const CLAMP_CLASS = {
  2: "line-clamp-2",
  3: "line-clamp-3",
  4: "line-clamp-4",
  6: "line-clamp-6",
} as const;

/**
 * Shows the full phrase. When the line clamp cuts it, a popup with the
 * complete text appears under the cursor and disappears when the pointer leaves.
 */
export function ClampHoverText({
  text,
  lines = 3,
  className = "",
}: {
  text: string;
  lines?: keyof typeof CLAMP_CLASS;
  className?: string;
}) {
  const visible = text.trim();
  const anchor = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);
  if (!visible) return <>—</>;
  return (
    <span
      className={`block ${className}`.trim()}
      onMouseEnter={() => {
        const el = anchor.current;
        if (!el) return;
        const clamped = el.scrollHeight > el.clientHeight + 2;
        if (!clamped) return;
        const rect = el.getBoundingClientRect();
        const width = 420;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
        setBox({ top: rect.bottom + 4, left });
      }}
      onMouseLeave={() => setBox(null)}
    >
      <span ref={anchor} className={`${CLAMP_CLASS[lines]} block`}>
        {visible}
      </span>
      {box ? (
        <span
          className="fixed z-[80] max-h-[40vh] w-[420px] overflow-auto rounded-md border border-slate-300 bg-white px-3 py-2 text-[12.5px] font-normal leading-snug text-slate-900 shadow-lg"
          style={{ top: box.top, left: box.left }}
        >
          {visible}
        </span>
      ) : null}
    </span>
  );
}
