import React from "react";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

const containerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "var(--op-space-1)",
};

const labelStyle: React.CSSProperties = {
  fontSize: "var(--op-text-sm)",
  fontWeight: 500,
  color: "var(--op-text)",
};

const messageStyle = (color: string): React.CSSProperties => ({
  fontSize: "var(--op-text-xs)",
  color: `var(--op-${color})`,
});

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, hint, error, children, className, style, ...props }, ref) => {
    const classes = [
      "op-select",
      error ? "op-input--error" : "",
      className,
    ].filter(Boolean).join(" ");

    return (
      <div style={containerStyle}>
        {label && <label style={labelStyle}>{label}</label>}
        <select ref={ref} className={classes} style={style} {...props}>
          {children}
        </select>
        {error && <span style={messageStyle("danger")}>{error}</span>}
        {hint && !error && <span style={messageStyle("muted")}>{hint}</span>}
      </div>
    );
  }
);
Select.displayName = "Select";
