import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { CsvImportPanel } from "../components/CsvImportPanel";

type ImportType = "accounts" | "contacts";

/**
 * CsvImport page — renders the CsvImportPanel in a standalone page context.
 * The panel itself is also embedded in AccountsList and ContactsList as an action.
 */
export default function CsvImport() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [importType, setImportType] = useState<ImportType>("accounts");
  const [open, setOpen] = useState(true);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.csvImport", "CSV Import")}</h1>
          <p className="op-page-subtitle">Bulk import accounts and contacts from CSV files</p>
        </div>
      </div>

      {/* Type selector */}
      <div className="op-section-card" style={{ padding: "20px 24px", marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Import type:</span>
          {(["accounts", "contacts"] as ImportType[]).map((type) => (
            <button
              key={type}
              className={`op-btn op-btn--sm ${importType === type ? "op-btn--primary" : "op-btn--ghost"}`}
              onClick={() => setImportType(type)}
            >
              {type === "accounts" ? "Accounts" : "Contacts"}
            </button>
          ))}
          <button
            className="op-btn op-btn--primary op-btn--sm"
            style={{ marginLeft: "auto" }}
            onClick={() => setOpen(true)}
          >
            Open Import Panel
          </button>
        </div>
        <p style={{ marginTop: 12, fontSize: 13, color: "var(--op-muted)" }}>
          You can also import directly from the{" "}
          <a href="/crm/accounts" style={{ color: "var(--op-accent)" }}>Accounts</a> or{" "}
          <a href="/crm/contacts" style={{ color: "var(--op-accent)" }}>Contacts</a> pages using the Import CSV button.
        </p>
      </div>

      <CsvImportPanel
        open={open}
        onClose={() => { setOpen(false); navigate(-1); }}
        importType={importType}
        onSuccess={() => {
          setOpen(false);
          navigate(importType === "accounts" ? "/crm/accounts" : "/crm/contacts");
        }}
      />
    </div>
  );
}

