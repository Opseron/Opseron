import React from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { ClipboardList } from "lucide-react";

export interface FieldHistoryEntry {
  id?: string;
  field: string;
  oldValue?: string | null;
  newValue?: string | null;
  changedBy?: string;
  changedByName?: string;
  changedAt: string;
}

interface FieldHistoryTableProps {
  history: FieldHistoryEntry[];
  isLoading?: boolean;
}

function SkeletonRow() {
  return (
    <tr>
      {[1, 2, 3, 4].map(i => (
        <td key={i} className="op-p-3 op-p-x-4">
          <div className="op-skeleton-bar op-skeleton-bar--h4" style={{ width: i === 1 ? "60%" : i === 2 ? "80%" : i === 3 ? "80%" : "50%" }} />
        </td>
      ))}
    </tr>
  );
}

function formatFieldName(field: string) {
  return field
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/^\w/, c => c.toUpperCase())
    .trim();
}

function truncate(val: string | null | undefined, max = 40) {
  if (!val) return "—";
  return val.length > max ? val.slice(0, max) + "…" : val;
}

export function FieldHistoryTable({ history, isLoading }: FieldHistoryTableProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="op-overflow-x-auto">
        <table className="op-field-history-table">
          <thead>
            <tr>
              {["Field", "Old Value", "New Value", "Changed By", "Date"].map(h => (
                <th key={h} className="op-field-history-table__th">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3].map(i => <SkeletonRow key={i} />)}
          </tbody>
        </table>
      </div>
    );
  }

  if (!history.length) {
    return (
      <div className="op-empty-state">
        <div className="op-empty-state__icon"><ClipboardList size={32} /></div>
        <div className="op-empty-state__title">{t("common.noFieldChangesYet", "No field changes yet")}</div>
        <div className="op-empty-state__hint">{t("leads.fieldChangesAppearHere", "Changes to this lead's fields will appear here.")}</div>
      </div>
    );
  }

  return (
    <div className="op-overflow-x-auto">
      <table className="op-field-history-table">
        <thead>
          <tr>
            {["Field", "Old Value", "New Value", "Changed By", "Date"].map(h => (
              <th key={h} className="op-field-history-table__th">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {history.map((entry, i) => (
            <tr key={entry.id ?? i}>
              <td className="op-field-history-table__field">{formatFieldName(entry.field)}</td>
              <td className="op-field-history-table__old">
                <span className="op-field-history-table__value-badge">{truncate(entry.oldValue)}</span>
              </td>
              <td className="op-field-history-table__new">
                <span className="op-field-history-table__value-badge op-field-history-table__value-badge--new">{truncate(entry.newValue)}</span>
              </td>
              <td className="op-text-tertiary">{entry.changedByName ?? entry.changedBy ?? "System"}</td>
              <td className="op-text-tertiary op-whitespace-nowrap">
                {entry.changedAt ? format(new Date(entry.changedAt), "MMM d, yyyy HH:mm") : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}