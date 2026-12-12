import type { ButtonHTMLAttributes, ReactNode } from "react";
import { CircleNotch } from "@phosphor-icons/react";

export type Variant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonTone =
  | "blue"
  | "indigo"
  | "violet"
  | "teal"
  | "emerald"
  | "cyan"
  | "amber"
  | "orange"
  | "rose"
  | "pink"
  | "slate";

export default function Button({
  variant = "primary",
  tone,
  loading = false,
  icon,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  tone?: ButtonTone;
  loading?: boolean;
  icon?: ReactNode;
}) {
  const resolvedTone =
    tone ??
    (variant === "danger"
      ? "rose"
      : variant === "primary"
        ? "indigo"
        : variant === "ghost"
          ? "slate"
          : "cyan");

  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      data-variant={variant}
      data-tone={resolvedTone}
      className={`desk-button ${className}`}
    >
      {loading ? <CircleNotch size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}
