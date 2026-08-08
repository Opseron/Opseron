import React from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "link" | "icon";
type ButtonSize = "xs" | "sm" | "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantClass: Record<ButtonVariant, string> = {
  primary: "op-btn--primary",
  secondary: "op-btn--secondary",
  ghost: "op-btn--ghost",
  destructive: "op-btn--destructive",
  link: "op-btn--link",
  icon: "op-btn--icon",
};

const sizeClass: Record<ButtonSize, string> = {
  xs: "op-btn--xs",
  sm: "op-btn--sm",
  md: "op-btn--md",
  lg: "op-btn--lg",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  children,
  className,
  disabled,
  ...props
}: ButtonProps) {
  const classes = [
    "op-btn",
    variantClass[variant],
    sizeClass[size],
    className,
  ].filter(Boolean).join(" ");

  return (
    <button
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <span className="op-btn__spinner" /> : children}
    </button>
  );
}
