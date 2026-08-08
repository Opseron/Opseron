import React from "react";

export type AttributionModel = "first_touch" | "last_touch" | "linear" | "time_decay";

const MODELS: { id: AttributionModel; label: string; desc: string }[] = [
  { id: "first_touch", label: "First Touch",  desc: "100% credit to the first interaction" },
  { id: "last_touch",  label: "Last Touch",   desc: "100% credit to the last interaction before conversion" },
  { id: "linear",      label: "Linear",       desc: "Equal credit distributed across all touchpoints" },
  { id: "time_decay",  label: "Time Decay",   desc: "More credit given to touchpoints closer to conversion" },
];

interface AttributionModelPickerProps {
  value: AttributionModel;
  onChange: (model: AttributionModel) => void;
}

export default function AttributionModelPicker({ value, onChange }: AttributionModelPickerProps) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {MODELS.map((m) => {
        const active = value === m.id;
        return (
          <button
            key={m.id}
            onClick={() => onChange(m.id)}
            title={m.desc}
            style={{
              padding: "6px 16px",
              borderRadius: 6,
              border: `1px solid ${active ? "var(--op-accent)" : "var(--op-border)"}`,
              background: active ? "var(--op-accent-lt, #e8f0fe)" : "var(--op-surface)",
              color: active ? "var(--op-accent)" : "var(--op-text)",
              fontWeight: active ? 700 : 500,
              fontSize: 13,
              cursor: "pointer",
              transition: "all 140ms",
              whiteSpace: "nowrap",
            }}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

export { MODELS };