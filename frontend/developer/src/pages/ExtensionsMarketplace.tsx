import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "@shared/components/layout/PageHeader";
import { Search, Check, Plus, Code2 } from "lucide-react";
import {
  MARKETPLACE_CATALOG,
  type ExtensionManifest, type ExtensionCategory,
} from "@shared/extensions";
import { useInstalledExtensions, useInstallExtension, useUninstallExtension } from "@shared/extensions/useExtensions";
import { ExtensionIconMap, ExtensionFallbackIcon } from "@shared/extensions/ExtensionIcon";

type Filter = "All" | ExtensionCategory;
const CATEGORIES: Filter[] = ["All", "AI", "Communication", "Productivity", "Sales & CRM", "Finance", "Marketing", "Developer", "Analytics", "Custom"];

export default function ExtensionsMarketplace() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<Filter>("All");
  const { data: installedList = [] } = useInstalledExtensions();
  const doInstall = useInstallExtension();
  const doUninstall = useUninstallExtension();
  const installedIds = useMemo(() => new Set(installedList.map((e) => e.manifest.id)), [installedList]);

  const all: ExtensionManifest[] = useMemo(() => {
    const custom = installedList
      .filter((e) => e.manifest.source === "custom")
      .map((e) => e.manifest);
    const map = new Map<string, ExtensionManifest>();
    [...MARKETPLACE_CATALOG, ...custom].forEach((m) => map.set(m.id, m));
    return Array.from(map.values());
  }, [installedList]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((e) =>
      (cat === "All" || e.category === cat) &&
      (!q || (e.name ?? "").toLowerCase().includes(q) || (e.publisher ?? "").toLowerCase().includes(q) || (e.description ?? "").toLowerCase().includes(q))
    );
  }, [all, query, cat]);

  const handleInstall = async (e: React.MouseEvent, ext: ExtensionManifest) => {
    e.stopPropagation();
    await doInstall(ext);
  };

  const handleUninstall = async (e: React.MouseEvent, ext: ExtensionManifest) => {
    e.stopPropagation();
    await doUninstall(ext.id);
  };

  return (
    <div style={{ background: "var(--op-bg)", minHeight: "100%" }}>
      <PageHeader
        title={t("extensions.marketplaceTitle", "Extensions Marketplace")}
        subtitle={t("extensions.marketplaceSubtitle", "Extend Opseron with first-party and custom integrations.")}
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <Link to="/developer/extensions/custom" className="op-btn op-btn--secondary op-btn--sm">
              <Code2 size={14} style={{ marginRight: 4 }} /> {t("extensions.myExtensions", "My extensions")}
            </Link>
            <Link to="/developer/extensions/builder" className="op-btn op-btn--primary op-btn--sm">
              <Plus size={14} style={{ marginRight: 4 }} /> {t("extensions.build", "Build extension")}
            </Link>
          </div>
        }
      />

      <div style={{ padding: "16px 24px", background: "var(--op-surface)", borderBottom: "1px solid var(--op-border)" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
          <div style={{ position: "relative", flex: 1, maxWidth: 420 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)" }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("extensions.searchPlaceholder", "Search extensions, publishers, integrations…")}
              style={{
                width: "100%", height: 34, padding: "0 12px 0 32px",
                border: "1px solid var(--op-border)", borderRadius: 6,
                fontSize: 13, background: "var(--op-surface)", color: "var(--op-text)",
              }}
            />
          </div>
          <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
            {t("extensions.countSummary", "{{total}} extensions · {{installed}} installed", {
              total: filtered.length, installed: installedIds.size,
            })}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {CATEGORIES.map((c) => {
            const active = c === cat;
            return (
              <button key={c} onClick={() => setCat(c)}
                style={{
                  height: 28, padding: "0 12px",
                  borderRadius: 14, fontSize: 12, fontWeight: 500, cursor: "pointer",
                  border: `1px solid ${active ? "var(--op-brand)" : "var(--op-border)"}`,
                  background: active ? "var(--op-brand)" : "var(--op-surface)",
                  color: active ? "var(--op-white)" : "var(--op-secondary)",
                }}>{t(`extensions.category.${c}`, c)}</button>
            );
          })}
        </div>
      </div>

      <div style={{ padding: "20px 24px" }}>
        <div style={{ marginTop: 0 }}>
          <SectionLabel>
            {t("extensions.allExtensions", "All extensions")}
          </SectionLabel>
          <Grid items={filtered} installedIds={installedIds} onInstall={handleInstall} onUninstall={handleUninstall} />
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 11, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: 0.6, margin: "0 0 10px" }}>{children}</div>;
}

function Grid({ items, installedIds, onInstall, onUninstall }: {
  items: ExtensionManifest[];
  installedIds: Set<string>;
  onInstall: (e: React.MouseEvent, ext: ExtensionManifest) => void;
  onUninstall: (e: React.MouseEvent, ext: ExtensionManifest) => void;
}) {
  const navigate = useNavigate();
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
      {items.map((m) => {
        const installed = installedIds.has(m.id);
        return (
          <ExtensionCard
            key={m.id}
            ext={m}
            installed={installed}
            onClick={() => navigate(`/developer/extensions/${m.id}`)}
            onInstall={onInstall}
            onUninstall={onUninstall}
          />
        );
      })}
    </div>
  );
}

function ExtensionCard({ ext, installed, onClick, onInstall, onUninstall }: {
  ext: ExtensionManifest;
  installed: boolean;
  onClick: () => void;
  onInstall: (e: React.MouseEvent, ext: ExtensionManifest) => void;
  onUninstall: (e: React.MouseEvent, ext: ExtensionManifest) => void;
}) {
  const { t } = useTranslation();
  const Icon = ExtensionIconMap[ext.icon ?? ""] ?? ExtensionFallbackIcon;
  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") onClick(); }}
      style={{
        padding: 14, cursor: "pointer",
        background: "var(--op-surface)",
        border: "1px solid var(--op-border)",
        borderRadius: 8,
        display: "flex", flexDirection: "column", gap: 10,
        transition: "border-color 120ms, box-shadow 120ms",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--op-border-strong)"; e.currentTarget.style.boxShadow = "0 4px 12px -4px rgba(15,23,42,0.08)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--op-border)"; e.currentTarget.style.boxShadow = "none"; }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <Icon size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: "var(--op-text)" }}>{ext.name}</div>
            {ext.source === "custom" && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "var(--op-warning-bg)", color: "var(--op-badge-amber)", textTransform: "uppercase", letterSpacing: 0.4 }}>
                {t("extensions.customBadge", "Custom")}
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: "var(--op-muted)" }}>{ext.publisher} · {t(`extensions.category.${ext.category}`, ext.category)}</div>
        </div>
      </div>
      <p style={{ fontSize: 12, color: "var(--op-secondary)", lineHeight: 1.5, margin: 0, minHeight: 36 }}>{ext.description}</p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 10, borderTop: "1px solid var(--op-border-light)" }}>
        <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
          {ext.contributes?.slots?.length ? `${ext.contributes.slots.length} integration point${ext.contributes.slots.length > 1 ? "s" : ""}` : "—"}
        </div>
        <button
          onClick={(e) => installed ? onUninstall(e, ext) : onInstall(e, ext)}
          className={installed ? "op-btn op-btn--secondary op-btn--xs" : "op-btn op-btn--primary op-btn--xs"}
          style={{ height: 26, padding: "0 10px", fontSize: 12 }}>
          {installed
            ? (<><Check size={12} style={{ marginRight: 4 }} /> {t("extensions.installed", "Installed")}</>)
            : t("extensions.install", "Install")}
        </button>
      </div>
    </div>
  );
}
