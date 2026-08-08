import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@shared/components/layout/PageHeader";
import { useInstalledExtensions, useUninstallExtension, useToggleExtension } from "@shared/extensions/useExtensions";
import { getExtensionIcon } from "@shared/extensions/ExtensionIcon";
import { Code2, Plus, Power, Trash2, Settings as SettingsIcon, ExternalLink } from "lucide-react";

export default function CustomExtensions() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: all = [] } = useInstalledExtensions();
  const doUninstall = useUninstallExtension();
  const doToggle = useToggleExtension();

  const handleUninstall = async (id: string, name: string) => {
    if (!confirm(t("extensions.confirmUninstall", "Uninstall {{name}}?", { name }))) return;
    await doUninstall(id);
  };

  return (
    <div style={{ background: "var(--op-bg)", minHeight: "100%" }}>
      <PageHeader
        title={t("extensions.myExtensionsTitle", "My Extensions")}
        subtitle={t("extensions.myExtensionsSubtitle", "Installed marketplace apps and custom extensions you have built.")}
        actions={
          <Link to="/developer/extensions/builder" className="op-btn op-btn--primary op-btn--sm">
            <Plus size={14} style={{ marginRight: 4 }} /> {t("extensions.build", "Build extension")}
          </Link>
        }
      />

      <div style={{ padding: 24 }}>
        {all.length === 0 ? (
          <EmptyState />
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 12 }}>
            {all.map((e) => {
              const Icon = getExtensionIcon(e.manifest.icon);
              return (
                <div key={e.manifest.id} style={{
                  padding: 16, background: "var(--op-surface)",
                  border: "1px solid var(--op-border)", borderRadius: 8,
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <Icon size={32} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "var(--op-text)" }}>{e.manifest.name}</div>
                      <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
                        v{e.manifest.version} · {e.manifest.publisher} ·{" "}
                        <span style={{ color: e.enabled ? "var(--op-success)" : "var(--op-muted)" }}>
                          {e.enabled ? t("extensions.enabled", "Enabled") : t("extensions.disabled", "Disabled")}
                        </span>
                        {e.backendId && (
                          <span style={{ marginLeft: 6, fontSize: 10, padding: "1px 4px", borderRadius: 3, background: "var(--op-accent-lt)", color: "var(--op-accent)" }}>
                            Synced
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <p style={{ fontSize: 12, color: "var(--op-secondary)", margin: "8px 0", lineHeight: 1.5 }}>
                    {e.manifest.description}
                  </p>
                  <div style={{ display: "flex", gap: 6, paddingTop: 10, borderTop: "1px solid var(--op-border-light)" }}>
                    <button className="op-btn op-btn--secondary op-btn--xs" onClick={() => doToggle(e.manifest.id, !e.enabled)}>
                      <Power size={12} style={{ marginRight: 4 }} />
                      {e.enabled ? t("actions.disable", "Disable") : t("actions.enable", "Enable")}
                    </button>
                    <button className="op-btn op-btn--secondary op-btn--xs" onClick={() => navigate(`/developer/extensions/${e.manifest.id}`)}>
                      <SettingsIcon size={12} style={{ marginRight: 4 }} /> {t("actions.settings", "Settings")}
                    </button>
                    {e.manifest.source === "custom" && (
                      <Link to={`/developer/extensions/builder?id=${encodeURIComponent(e.manifest.id)}`} className="op-btn op-btn--secondary op-btn--xs">
                        <SettingsIcon size={12} style={{ marginRight: 4 }} /> {t("actions.edit", "Edit")}
                      </Link>
                    )}
                    {e.manifest.homepage && (
                      <a href={e.manifest.homepage} target="_blank" rel="noopener noreferrer" className="op-btn op-btn--secondary op-btn--xs" style={{ textDecoration: "none" }}>
                        <ExternalLink size={12} style={{ marginRight: 4 }} /> {t("actions.website", "Website")}
                      </a>
                    )}
                    <button className="op-btn op-btn--destructive op-btn--xs" style={{ marginLeft: "auto" }}
                      onClick={() => handleUninstall(e.manifest.id, e.manifest.name)}>
                      <Trash2 size={12} style={{ marginRight: 4 }} /> {t("actions.uninstall", "Uninstall")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  const { t } = useTranslation();
  return (
    <div style={{
      padding: 48, textAlign: "center",
      background: "var(--op-surface)", border: "1px dashed var(--op-border)", borderRadius: 8,
    }}>
      <Code2 size={36} style={{ color: "var(--op-muted)", marginBottom: 12 }} />
      <div style={{ fontSize: 15, fontWeight: 600, color: "var(--op-text)" }}>
        {t("extensions.emptyTitle", "No extensions installed yet")}
      </div>
      <div style={{ fontSize: 13, color: "var(--op-muted)", marginTop: 4, marginBottom: 16 }}>
        {t("extensions.emptySubtitle", "Browse the marketplace or build your own custom extension.")}
      </div>
      <div style={{ display: "inline-flex", gap: 8 }}>
        <Link to="/developer/extensions" className="op-btn op-btn--secondary op-btn--sm">{t("extensions.browse", "Browse marketplace")}</Link>
        <Link to="/developer/extensions/builder" className="op-btn op-btn--primary op-btn--sm">{t("extensions.build", "Build extension")}</Link>
      </div>
    </div>
  );
}
