import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

export default function Modal({
  onClose,
  children,
  wide = false,
}: {
  onClose?: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  const target = document.querySelector(".desktop-app") ?? document.body;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] px-4 py-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`rise flex max-h-[88vh] w-full flex-col rounded-2xl border border-line bg-surface p-6 text-foreground shadow-[var(--shadow-modal)] ${
          wide ? "max-w-2xl" : "max-w-md"
        }`}
      >
        {children}
      </div>
    </div>,
    target,
  );
}
