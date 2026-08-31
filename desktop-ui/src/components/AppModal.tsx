import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT } from "../shared/i18n";

/** Ignore backdrop close right after open — prevents open-button click from instant-dismiss. */
const BACKDROP_CLOSE_GUARD_MS = 220;

export function AppModal({
  open,
  onClose,
  children,
  align = "center",
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  panelClassName = "",
  zIndexClass = "z-[200]",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "center" | "end";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  panelClassName?: string;
  /** Stack order — default above dashboard overlays (notification bell, toasts). */
  zIndexClass?: string;
}) {
  const openedAtRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    openedAtRef.current = performance.now();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const handleBackdropClose = () => {
    if (performance.now() - openedAtRef.current < BACKDROP_CLOSE_GUARD_MS) return;
    onClose();
  };

  if (!open || typeof document === "undefined") return null;

  const shellClass =
    align === "end"
      ? `fixed inset-0 ${zIndexClass} flex justify-end`
      : `fixed inset-0 ${zIndexClass} flex items-center justify-center p-3 sm:p-4`;

  return createPortal(
    <div
      className={`relative ${shellClass}`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      <div
        className="absolute inset-0 bg-black/60"
        aria-hidden="true"
        onClick={handleBackdropClose}
      />
      <div
        className={`relative z-10 max-h-[94vh] pointer-events-auto ${panelClassName}`.trim()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function AppModalCloseButton({
  onClose,
  className = "",
}: {
  onClose: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      className={`relative z-20 shrink-0 rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-[rgb(var(--surface-3))] hover:text-ink pointer-events-auto ${className}`.trim()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      aria-label={t("common.close")}
    >
      ✕
    </button>
  );
}
