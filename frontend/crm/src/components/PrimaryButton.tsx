import React from "react";

/**
 * PrimaryButton – reusable button that matches the visual style of the
 * CRM "Accounts" UI. It uses the same Tailwind classes as the existing
 * `<button className="op-btn op-btn--primary op-btn--sm">` elements throughout the
 * codebase, but provides a single source of truth for styling.
 */
export const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({
  children,
  className = "",
  ...rest
}) => {
  return (
    <button
      className={`op-btn op-btn--primary op-btn--sm ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};

