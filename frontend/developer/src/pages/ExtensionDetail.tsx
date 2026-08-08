import React, { useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@shared/components/layout/PageHeader";
import { MARKETPLACE_CATALOG } from "@shared/extensions";
import { useInstalledExtensions, useInstallExtension, useUninstallExtension, useToggleExtension } from "@shared/extensions/useExtensions";
import { ExtensionIconMap, ExtensionFallbackIcon } from "@shared/extensions/ExtensionIcon";
import { Check, Power, Trash2, Plus } from "lucide-react";

const SLOT_LABELS: Record<string, string> = {
  "record.account.sidebar": "Account detail sidebar",
  "record.contact.sidebar": "Contact detail sidebar",
  "record.lead.sidebar": "Lead detail sidebar",
  "record.deal.sidebar": "Deal detail sidebar",
  "record.opportunity.sidebar": "Opportunity detail sidebar",
  "record.campaign.sidebar": "Campaign detail sidebar",
  "record.ticket.sidebar": "Ticket detail sidebar",
  "dashboard.widgets": "Dashboard widgets",
  "settings.section": "App settings panel",
};

export default function ExtensionDetail() {
  useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: installedList = [] } = useInstalledExtensions();
  const doInstall = useInstallExtension();
  const doUninstall = useUninstallExtension();
  const doToggle = useToggleExtension();

  const ext = useMemo(() => {
    const catalog = MARKETPLACE_CATALOG.find((m) => m.id === id);
    const installed = installedList.find((e) => e.manifest.id === id);
    return { manifest: catalog, installed: installed ?? null };
  }, [id, installedList]);

  const isInstalled = !!ext.installed;
  const isEnabled = ext.installed?.enabled ?? false;
  const manifest = ext.manifest;

  const handleInstall = async () => {
    if (!manifest) return;
    await doInstall(manifest);
  };

  const handleUninstall = async () => {
    if (!manifest) return;
    if (!confirm(`Uninstall ${manifest.name}? This will remove its UI components and data.`)) return;
    await doUninstall(manifest.id);
    navigate("/developer/extensions");
  };

  if (!manifest) {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <div style={{ fontSize: 16, color: "var(--op-muted)" }}>
          Extension not found
        </div>
        <Link to="/developer/extensions" className="op-btn op-btn--secondary op-btn--sm" style={{ marginTop: 16 }}>
          Back to Marketplace
        </Link>
      </div>
    );
  }

  const slotEntries = manifest.contributes?.slots ?? [];
  const Icon = ExtensionIconMap[manifest.icon ?? ""] ?? ExtensionFallbackIcon;

  return (
    <div style={{ background: "var(--op-bg)", minHeight: "100%" }}>
      <PageHeader
        title={manifest.name}
        subtitle={`${manifest.publisher} · v${manifest.version} · ${manifest.category}`}
        breadcrumbs={[
          { label: "Extensions Marketplace", to: "/developer/extensions" },
          { label: manifest.name },
        ]}
      />

      <div style={{ padding: "0 24px 24px", display: "flex", gap: 24, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 320, maxWidth: 600 }}>
          <div style={{ background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: 8, padding: 20 }}>
            <div style={{ display: "flex", gap: 16, marginBottom: 16 }}>
              <Icon size={48} />
              <div>
                <div style={{ fontSize: 18, fontWeight: 600, color: "var(--op-text)" }}>{manifest.name}</div>
                <div style={{ fontSize: 13, color: "var(--op-muted)", marginTop: 2 }}>
                  {manifest.publisher} &middot; v{manifest.version}
                </div>
              </div>
            </div>

            <p style={{ fontSize: 13, color: "var(--op-secondary)", lineHeight: 1.6, margin: "0 0 16px" }}>
              {manifest.description}
            </p>

            {slotEntries.length > 0 && (
              <div style={{ padding: 12, background: "var(--op-bg)", borderRadius: 6, marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--op-text)", marginBottom: 10 }}>
                  What this adds to your system
                </div>
                {slotEntries.map((s, i) => (
                  <div key={i} style={{
                    fontSize: 12, padding: "6px 0",
                    borderBottom: i < slotEntries.length - 1 ? "1px solid var(--op-border-light)" : "none",
                  }}>
                    <div style={{ color: "var(--op-text)", fontWeight: 500 }}>
                      {SLOT_LABELS[s.slot] ?? s.slot}
                    </div>
                    <div style={{ color: "var(--op-muted)", fontFamily: "monospace", fontSize: 11, marginTop: 2 }}>
                      {s.component}
                    </div>
                  </div>
                ))}
                {manifest.contributes?.scopes && (
                  <div style={{ marginTop: 8, fontSize: 11, color: "var(--op-muted)" }}>
                    Permissions: {manifest.contributes.scopes.join(", ")}
                  </div>
                )}
              </div>
            )}

            {isInstalled && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16, alignItems: "center" }}>
                <button
                  className={`op-btn op-btn--xs ${isEnabled ? "op-btn--secondary" : "op-btn--primary"}`}
                  onClick={() => doToggle(manifest.id, !isEnabled)}
                  style={{ height: 28, padding: "0 12px", fontSize: 12 }}>
                  <Power size={12} style={{ marginRight: 4 }} />
                  {isEnabled ? "Disable" : "Enable"}
                </button>
                <span style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  fontSize: 12, color: isEnabled ? "var(--op-success)" : "var(--op-muted)", height: 28,
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
                  {isEnabled ? "Enabled — visible in UI" : "Disabled — hidden from UI"}
                </span>
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              {!isInstalled ? (
                <button className="op-btn op-btn--primary op-btn--sm" onClick={handleInstall}>
                  <Plus size={14} style={{ marginRight: 4 }} />
                  Install Extension
                </button>
              ) : (
                <button className="op-btn op-btn--destructive op-btn--sm" onClick={handleUninstall}>
                  <Trash2 size={14} style={{ marginRight: 4 }} />
                  Uninstall
                </button>
              )}
            </div>
          </div>
        </div>

        {isInstalled && (
          <div style={{ flex: 1, minWidth: 280, maxWidth: 400 }}>
            <div style={{ background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: 8, padding: 20, marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--op-text)", marginBottom: 12 }}>
                Status
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--op-muted)" }}>Status</span>
                  <span style={{ color: "var(--op-success)", fontWeight: 500 }}>
                    <Check size={10} style={{ marginRight: 2 }} /> Active
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--op-muted)" }}>Version</span>
                  <span style={{ color: "var(--op-text)" }}>{manifest.version}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--op-muted)" }}>Installed</span>
                  <span style={{ color: "var(--op-text)" }}>
                    {ext.installed?.installedAt ? new Date(ext.installed.installedAt).toLocaleDateString() : "Today"}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: 8, padding: 20 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--op-text)", marginBottom: 12 }}>
                Using this extension
              </div>
              <ul style={{ margin: 0, padding: "0 0 0 16px", fontSize: 12, color: "var(--op-secondary)", lineHeight: 1.8 }}>
                {slotEntries.map((s, i) => (
                  <li key={i}>
                    Go to any {SLOT_LABELS[s.slot]?.replace(" sidebar", "").replace("Dashboard widgets", "dashboard") ?? s.slot} record &mdash;
                    the {manifest.name} panel will appear on the right side.
                  </li>
                ))}
                {manifest.contributes?.settingsPanel && (
                  <li>Configure settings under Settings &rarr; Extensions.</li>
                )}
                <li>Toggle on/off anytime from this page.</li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
