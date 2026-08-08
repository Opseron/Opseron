import React from "react";
import { Filter, X } from "lucide-react";

interface FilterOption {
  key: string;
  label: string;
  value: string;
}

interface FilterBarProps {
  filters: FilterOption[];
  onRemove: (key: string) => void;
  onClear: () => void;
  children?: React.ReactNode;
}

export function FilterBar({ filters, onRemove, onClear, children }: FilterBarProps) {
  return (
    <div className="op-filter-bar">
      <Filter size={14} style={{ color: "var(--op-muted)", flexShrink: 0 }} />
      {filters.map((f) => (
        <span key={f.key} className="op-filter-bar__chip">
          <span className="op-filter-bar__field">{f.label}:</span> {f.value}
          <button type="button" onClick={() => onRemove(f.key)} className="op-filter-bar__x">
            <X size={12} />
          </button>
        </span>
      ))}
      {filters.length > 0 && (
        <button type="button" onClick={onClear} className="op-filter-bar__clear">
          Clear all
        </button>
      )}
      {children}
    </div>
  );
}
