import React from "react";

type ButtonVariant =
  | "primary"
  | "secondary"
  | "neutral"
  | "ghost"
  | "danger"
  | "success"
  | "outline";

type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = "neutral",
  size = "md",
  loading = false,
  children,
  className = "",
  disabled,
  ...props
}: ButtonProps) {
  const sizeClass = size === "md" ? "" : `op-btn--${size}`;
  const cls = `op-btn op-btn--${variant} ${sizeClass} ${className}`.trim().replace(/\s+/g, " ");

  return (
    <button className={cls} disabled={disabled || loading} {...props}>
      {loading ? (
        <span
          className="op-spinner"
          style={{ width: "1rem", height: "1rem" }}
          aria-label="Loading"
        />
      ) : (
        children
      )}
    </button>
  );
}
