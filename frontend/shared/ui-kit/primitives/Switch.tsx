import React from "react";

interface SwitchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
}

export function Switch({ label, className, id, ...props }: SwitchProps) {
  const switchId = id || label?.toLowerCase().replace(/\s+/g, "-");

  return (
    <label className={["op-switch", className].filter(Boolean).join(" ")} htmlFor={switchId}>
      <input
        id={switchId}
        type="checkbox"
        className="op-switch__input"
        style={{ position: "absolute", opacity: 0, width: 0, height: 0 }}
        {...props}
      />
      <span className="op-switch__track">
        <span className="op-switch__thumb" />
      </span>
      {label && <span style={{ fontSize: "var(--op-text-sm)", color: "var(--op-text)", userSelect: "none" }}>{label}</span>}
    </label>
  );
}
