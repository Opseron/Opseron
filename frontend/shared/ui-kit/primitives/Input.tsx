import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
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

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, className, style, ...props }, ref) => {
    const classes = [
      "op-input",
      error ? "op-input--error" : "",
      className,
    ].filter(Boolean).join(" ");

    return (
      <div style={containerStyle}>
        {label && <label style={labelStyle}>{label}</label>}
        <input ref={ref} className={classes} style={style} {...props} />
        {error && <span style={messageStyle("danger")}>{error}</span>}
        {hint && !error && <span style={messageStyle("muted")}>{hint}</span>}
      </div>
    );
  }
);
Input.displayName = "Input";
