import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useInstallPlugin, useDisablePlugin } from "@workspace/api-client-react";
import api from "@shared/lib/apiClient";
import SidePanel from "@shared/components/SidePanel";

const PLATFORM_SCOPES = [
  "catalog:read", "catalog:write",
  "compliance:read", "compliance:write",
  "reports:read", "reports:write",
  "developer:read", "developer:write",
  "mrp:read", "mrp:write",
  "config:read", "config:write",
  "workflows:read", "workflows:write",
];

interface RegisterModalState {
  open: boolean;
  name: string;
  version: string;
  description: string;
  author: string;
  submitting: boolean;
}

const CLOSED_REGISTER: RegisterModalState = { open: false, name: "", version: "1.0.0", description: "", author: "", submitting: false };

interface InstallModalState {
  open: boolean;
  pluginId: string;   // UUID of an existing plugin record
  pluginName: string;
  scopes: string[];
  accepted: boolean;
}

const CLOSED_MODAL: InstallModalState = { open: false, pluginId: "", pluginName: "", scopes: [], accepted: false };
type PluginStatus = "available" | "installed" | "disabled" | "uninstalled";
type PluginType = "quick_action" | "ui_extension" | "api_extension" | "automation_action";
interface PluginRec {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  status: PluginStatus;
  pluginType: PluginType;
  iconUrl?: string;
  grantedScopes?: string[];
}

export default function PluginsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<PluginRec | null>(null);
  const [tab, setTab] = useState<"available" | "installed" | "marketplace">("available");
  const { data: plugins = [], isLoading } = useQuery({
    queryKey: ["developer-plugins"],
    queryFn: () => api.get("/api/developer/plugins").then((r) => (r.data as PluginRec[])),
  });
  const { data: marketplace = [] } = useQuery({
    queryKey: ["developer-plugins-marketplace"],
    queryFn: () => api.get("/api/developer/plugins/marketplace").then((r) => (r.data as PluginRec[])),
  });
  const { data: selectedEvents = [] } = useQuery({
    queryKey: ["developer-plugin-events", selected?.id],
    queryFn: () => api.get(`/api/developer/plugins/${selected?.id}/events`).then((r) => r.data as Array<{ id: string; eventType: string; occurredAt: string }>),
    enabled: !!selected?.id,
  });
  const installPlugin = useInstallPlugin({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: ["developer-plugins"] }) },
  });
  const disablePlugin = useDisablePlugin({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: ["developer-plugins"] }) },
  });

  const [modal, setModal] = useState<InstallModalState>(CLOSED_MODAL);
  const [registerModal, setRegisterModal] = useState<RegisterModalState>(CLOSED_REGISTER);

  async function handleRegister() {
    if (!registerModal.name || !registerModal.version) return;
    setRegisterModal(m => ({ ...m, submitting: true }));
    try {
      await api.post("/api/developer/plugins", {
        name: registerModal.name,
        version: registerModal.version,
        description: registerModal.description || undefined,
        author: registerModal.author || undefined,
        pluginType: "ui_extension",
        requiredScopes: [],
      });
      await qc.invalidateQueries({ queryKey: ["developer-plugins"] });
      setRegisterModal(CLOSED_REGISTER);
    } finally {
      setRegisterModal(m => ({ ...m, submitting: false }));
    }
  }

  function openInstallModal(plugin: PluginRec) {
    setModal({ open: true, pluginId: plugin.id, pluginName: plugin.name, scopes: [], accepted: false });
  }

  function toggleScope(scope: string) {
    setModal(m => ({
      ...m,
      scopes: m.scopes.includes(scope) ? m.scopes.filter(s => s !== scope) : [...m.scopes, scope],
    }));
  }

  function handleInstall() {
    if (!modal.accepted || !modal.pluginId) return;
    installPlugin.mutate(
      { id: modal.pluginId, data: { grantedScopes: modal.scopes } },
      { onSuccess: () => setModal(CLOSED_MODAL) },
    );
  }

  const pluginList = plugins;
  const availablePlugins = useMemo(() => pluginList.filter(p => p.status === "available"), [pluginList]);
  const installedPlugins = useMemo(() => pluginList.filter(p => p.status !== "available"), [pluginList]);
  const shown = tab === "marketplace" ? marketplace : tab === "available" ? availablePlugins : installedPlugins;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("developer.pluginsTitle")}</h1>
          <p className="op-page-subtitle">{t("developer.plugins.subtitle")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setRegisterModal(m => ({ ...m, open: true }))}>+ {t("developer.plugins.action_register")}</button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button className={`op-btn op-btn--sm ${tab === "available" ? "op-btn--primary" : "op-btn--ghost"}`} onClick={() => setTab("available")}>{t("developer.plugins.tab_available")}</button>
        <button className={`op-btn op-btn--sm ${tab === "installed" ? "op-btn--primary" : "op-btn--ghost"}`} onClick={() => setTab("installed")}>{t("developer.plugins.tab_installed")}</button>
        <button className={`op-btn op-btn--sm ${tab === "marketplace" ? "op-btn--primary" : "op-btn--ghost"}`} onClick={() => setTab("marketplace")}>{t("developer.plugins.tab_marketplace")}</button>
      </div>

      {isLoading ? (
        <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />
      ) : shown.length === 0 ? (
        <p className="text-muted" style={{ padding: "var(--op-space-4)" }}>{t("developer.plugins.empty_state")}</p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "var(--op-space-4)" }}>
          {shown.map(plugin => (
            <PluginCard
              key={plugin.id}
              plugin={plugin}
              onInstall={() => openInstallModal(plugin)}
              onManage={() => navigate(`/developer/plugins/${plugin.id}`)}
              onDisable={() => disablePlugin.mutate({ id: plugin.id })}
              onOpen={() => setSelected(plugin)}
            />
          ))}
        </div>
      )}

      {modal.open && (
        <div
          className="modal-overlay"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={e => { if (e.target === e.currentTarget) setModal(CLOSED_MODAL); }}
        >
          <div className="modal" style={{ background: "var(--op-surface)", borderRadius: "var(--op-radius-lg)", padding: "var(--op-space-6)", width: "min(560px, 90vw)", maxHeight: "80vh", overflowY: "auto" }}>
            <div className="modal-header" style={{ marginBottom: "var(--op-space-4)" }}>
              <h2 className="modal-title" style={{ fontSize: "1.125rem", fontWeight: 600 }}>
                Install &quot;{modal.pluginName}&quot;
              </h2>
            </div>

            <div className="modal-body">
              <div className="op-form-group">
                <label className="op-form-label">{t("developer.plugins.scopes_label")}</label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "var(--op-space-2)", padding: "var(--op-space-3)", border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-md)", background: "var(--op-bg)" }}>
                  {PLATFORM_SCOPES.map(scope => (
                    <label key={scope} style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", cursor: "pointer", fontSize: "0.875rem" }}>
                      <input type="checkbox" checked={modal.scopes.includes(scope)} onChange={() => toggleScope(scope)} />
                      {scope}
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: "var(--op-space-4)", padding: "var(--op-space-3)", background: "var(--op-warning-bg, var(--op-badge-amber-bg))", borderRadius: "var(--op-radius-md)", border: "1px solid var(--op-warning, #fde047)" }}>
                <label style={{ display: "flex", alignItems: "flex-start", gap: "var(--op-space-2)", cursor: "pointer", fontSize: "0.875rem" }}>
                  <input
                    type="checkbox"
                    checked={modal.accepted}
                    onChange={e => setModal(m => ({ ...m, accepted: e.target.checked }))}
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                  <span>{t("developer.plugins.scope_acceptance")}</span>
                </label>
              </div>
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", marginTop: "var(--op-space-4)" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setModal(CLOSED_MODAL)}>{t("developer.plugins.action_cancel")}</button>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={handleInstall}
                disabled={!modal.accepted || installPlugin.isPending}
              >
                {installPlugin.isPending ? t("developer.plugins.action_installing") : t("developer.plugins.action_install")}
              </button>
            </div>
          </div>
        </div>
      )}

      {registerModal.open && (
        <div
          className="modal-overlay"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={e => { if (e.target === e.currentTarget) setRegisterModal(CLOSED_REGISTER); }}
        >
          <div className="modal" style={{ background: "var(--op-surface)", borderRadius: "var(--op-radius-lg)", padding: "var(--op-space-6)", width: "min(480px, 90vw)" }}>
            <div className="modal-header" style={{ marginBottom: "var(--op-space-4)" }}>
              <h2 className="modal-title" style={{ fontSize: "1.125rem", fontWeight: 600 }}>{t("developer.plugins.action_register")}</h2>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
              <div className="op-form-group">
                <label className="op-form-label">Name *</label>
                <input className="op-input" value={registerModal.name} onChange={e => setRegisterModal(m => ({ ...m, name: e.target.value }))} placeholder="My Plugin" />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Version *</label>
                <input className="op-input" value={registerModal.version} onChange={e => setRegisterModal(m => ({ ...m, version: e.target.value }))} placeholder="1.0.0" />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Description</label>
                <input className="op-input" value={registerModal.description} onChange={e => setRegisterModal(m => ({ ...m, description: e.target.value }))} placeholder="What does this plugin do?" />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Author</label>
                <input className="op-input" value={registerModal.author} onChange={e => setRegisterModal(m => ({ ...m, author: e.target.value }))} placeholder="Your name or org" />
              </div>
            </div>
            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", marginTop: "var(--op-space-4)" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setRegisterModal(CLOSED_REGISTER)}>{t("developer.plugins.action_cancel")}</button>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={handleRegister}
                disabled={!registerModal.name || !registerModal.version || registerModal.submitting}
              >
                {registerModal.submitting ? t("developer.plugins.action_registering") : t("developer.plugins.action_register_submit")}
              </button>
            </div>
          </div>
        </div>
      )}
      {selected && (
        <SidePanel
          open={!!selected}
          onClose={() => setSelected(null)}
          width={480}
          title={selected.name}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ fontSize: 12, color: "var(--op-muted)", margin: 0 }}>
              v{selected.version}{selected.author ? ` · ${selected.author}` : ""}
            </p>
            {selected.description && <p style={{ margin: 0 }}>{selected.description}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="op-badge op-badge--neutral">
                {t(`developer.plugins.type_${selected.pluginType}`, selected.pluginType)}
              </span>
              <span className="op-badge op-badge--neutral">
                {t(`developer.plugins.status_${selected.status}`, selected.status)}
              </span>
            </div>
            {selected.grantedScopes && selected.grantedScopes.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  {t("developer.plugins.grantedScopes", "Granted Scopes")}
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {selected.grantedScopes.map(s => (
                    <span key={s} className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>{s}</span>
                  ))}
                </div>
              </div>
            )}
            <div>
              <h4 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 600 }}>
                {t("developer.events", "Recent Events")}
              </h4>
              {selectedEvents.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--op-muted)", margin: 0 }}>
                  {t("developer.plugins.noEvents", "No events recorded yet.")}
                </p>
              ) : (
                <div>
                  {selectedEvents.map((ev) => (
                    <div key={ev.id} style={{ fontSize: 12, padding: "4px 0", borderBottom: "1px solid #eee" }}>
                      {ev.eventType} · {new Date(ev.occurredAt).toLocaleString()}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ display: "flex", gap: 8, paddingTop: 8, borderTop: "1px solid var(--op-border, var(--op-border))" }}>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => openInstallModal(selected)}
              >
                {t("developer.plugins.action_install")}
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => disablePlugin.mutate({ id: selected.id })}
              >
                {t("developer.plugins.action_disable")}
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() =>
                  api.post(`/api/developer/plugins/${selected.id}/deactivate`)
                    .then(() => {
                      qc.invalidateQueries({ queryKey: ["developer-plugins"] });
                      setSelected(null);
                    })
                }
                style={{ color: "var(--op-danger)" }}
              >
                {t("developer.plugins.action_deactivate", "Deactivate (suspend all)")}
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() =>
                  api.post(`/api/developer/plugins/${selected.id}/uninstall`)
                    .then(() => {
                      qc.invalidateQueries({ queryKey: ["developer-plugins"] });
                      setSelected(null);
                    })
                }
              >
                {t("developer.plugins.action_uninstall", "Uninstall")}
              </button>
            </div>
          </div>
        </SidePanel>
      )}
    </div>
  );
}

function PluginCard({
  plugin,
  onInstall,
  onManage,
  onDisable,
  onOpen,
}: {
  plugin: PluginRec;
  onInstall: () => void;
  onManage: () => void;
  onDisable: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const statusCls = plugin.status === "installed" ? "op-badge--success" : plugin.status === "disabled" ? "op-badge--danger" : "op-badge--neutral";

  return (
    <div className="op-section-card" style={{ padding: "var(--op-space-4)", display: "flex", flexDirection: "column", gap: "var(--op-space-3)", cursor: "pointer" }} onClick={onOpen}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <p style={{ fontWeight: 600, fontSize: "1rem", margin: 0 }}>{plugin.name}</p>
          <span className="op-badge op-badge--neutral" style={{ fontSize: "0.75rem", marginTop: "var(--op-space-1)" }}>v{plugin.version}</span>
        </div>
        <span className={`op-badge ${statusCls}`}>{plugin.status}</span>
      </div>

      <p className="text-muted" style={{ fontSize: "0.875rem", margin: 0, flexGrow: 1 }}>
        {plugin.description ?? t("developer.plugins.no_description")}
      </p>

      <div style={{ display: "flex", gap: "var(--op-space-2)", marginTop: "auto" }}>
        {plugin.status === "installed" ? (
          <>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={(e) => { e.stopPropagation(); onManage(); }}>{t("developer.plugins.action_manage")}</button>
            <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={(e) => { e.stopPropagation(); onDisable(); }}>{t("developer.plugins.action_disable")}</button>
          </>
        ) : plugin.status === "available" ? (
          <button className="op-btn op-btn--primary op-btn--sm" onClick={(e) => { e.stopPropagation(); onInstall(); }}>{t("developer.plugins.action_install")}</button>
        ) : (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={(e) => { e.stopPropagation(); onManage(); }}>{t("developer.plugins.action_view")}</button>
        )}
      </div>
    </div>
  );
}
