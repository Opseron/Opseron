import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useFavorites, useRemoveFavorite } from "../hooks";
import { Wrench, HardDrive, Calendar, Users, Star, Trash2, AlertCircle, RefreshCw } from "lucide-react";
import { customFetch } from "@workspace/api-client-react";

interface Favorite {
  id: string;
  entity_type: string;
  entity_id: string;
  created_at: string;
}

interface EntityInfo {
  id: string;
  name: string;
}

const ENTITY_CONFIG: Record<string, { label: string; icon: React.ReactNode; route: string }> = {
  service_order: { label: "Service Orders", icon: <Wrench size={18} />, route: "/service/list" },
  equipment:     { label: "Equipment",     icon: <HardDrive size={18} />, route: "/service/equipment" },
  maintenance:   { label: "Maintenance",   icon: <Calendar size={18} />,  route: "/service/maintenance" },
  technician:    { label: "Technicians",   icon: <Users size={18} />,     route: "/service/technicians" },
};

async function fetchEntityName(entityType: string, entityId: string): Promise<EntityInfo | null> {
  try {
    if (entityType === "service_order") {
      const res = await customFetch<{ title: string; orderNumber: string }>(`/api/service/orders/${entityId}`);
      const o = res as { title: string; orderNumber: string };
      return { id: entityId, name: o.title || o.orderNumber || entityId };
    }
    if (entityType === "equipment") {
      const res = await customFetch<{ name: string }>(`/api/service/equipment/${entityId}`);
      return { id: entityId, name: (res as { name: string }).name };
    }
    if (entityType === "maintenance") {
      const res = await customFetch<{ name: string }>(`/api/service/maintenance-schedules/${entityId}`);
      return { id: entityId, name: (res as { name: string }).name };
    }
    return null;
  } catch {
    return null;
  }
}

function FavoriteItem({ favorite, onRemove }: { favorite: Favorite; onRemove: (id: string) => void }) {
  const navigate = useNavigate();
  const config = ENTITY_CONFIG[favorite.entity_type];
  const [entityName, setEntityName] = useState<string | null>(null);

  useEffect(() => {
    fetchEntityName(favorite.entity_type, favorite.entity_id).then(e => {
      if (e) setEntityName(e.name);
    });
  }, [favorite.entity_type, favorite.entity_id]);

  if (!config) return null;

  return (
    <div
      className="op-section-card"
      style={{ display: "flex", alignItems: "center", gap: "1rem", padding: "1rem 1.25rem", cursor: "pointer" }}
      onClick={() => navigate(`${config.route}/${favorite.entity_id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === "Enter") navigate(`${config.route}/${favorite.entity_id}`); }}
    >
      <div className="stat-icon" style={{ background: "var(--op-accent-lt)", flexShrink: 0 }}>
        {config.icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, color: "var(--op-text)" }}>{entityName ?? "Loading\u2026"}</div>
        <div style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>
          {config.label} &middot; {new Date(favorite.created_at).toLocaleDateString()}
        </div>
      </div>
      <button
        className="op-btn op-btn--ghost op-btn--sm"
        style={{ color: "var(--op-danger)", flexShrink: 0 }}
        onClick={e => { e.stopPropagation(); onRemove(favorite.id); }}
        aria-label="Remove favorite"
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="op-section-card" style={{ padding: "1rem 1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        <div className="op-skeleton" style={{ width: 40, height: 40, borderRadius: "var(--radius-md)" }} />
        <div style={{ flex: 1 }}>
          <div className="op-skeleton" style={{ width: "60%", height: 16, marginBottom: 8 }} />
          <div className="op-skeleton" style={{ width: "40%", height: 12 }} />
        </div>
      </div>
    </div>
  );
}

export default function Favorites() {
  const { t } = useTranslation();
  const { data: rawFavorites, isLoading, isError, refetch } = useFavorites();
  const removeMutation = useRemoveFavorite();
  const favorites = ((rawFavorites ?? []) as unknown) as Favorite[];

  const handleRemove = useCallback((id: string) => {
    if (confirm("Remove this favorite?")) removeMutation.mutate(id);
  }, [removeMutation]);

  const grouped = favorites.reduce<Record<string, Favorite[]>>((acc, fav) => {
    const group = fav.entity_type;
    if (!acc[group]) acc[group] = [];
    acc[group].push(fav);
    return acc;
  }, {});

  const sortedGroups = Object.entries(grouped).sort(([a], [b]) => {
    const order = ["service_order", "equipment", "maintenance", "technician"];
    return order.indexOf(a) - order.indexOf(b);
  });

  if (isLoading) {
    return (
      <div className="op-page">
        <div className="op-page-header">
          <h1 className="op-page-title">{t("service.favorites", "Favorites")}</h1>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} />)}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="op-page">
        <div className="op-page-header">
          <h1 className="op-page-title">{t("service.favorites", "Favorites")}</h1>
        </div>
        <div className="op-section-card" style={{ padding: "3rem 2rem", textAlign: "center" }}>
          <AlertCircle size={40} style={{ color: "var(--op-danger)", marginBottom: "1rem" }} />
          <p style={{ color: "var(--op-muted)", marginBottom: "1.5rem" }}>Failed to load favorites</p>
          <button className="op-btn op-btn--primary" onClick={() => refetch()}>
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("service.favorites", "Favorites")}</h1>
          <p className="op-page-subtitle">Quick access to your starred service records</p>
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="op-section-card" style={{ padding: "3rem 2rem", textAlign: "center" }}>
          <Star size={40} style={{ color: "var(--op-muted)", marginBottom: "1rem" }} />
          <p style={{ color: "var(--op-muted)" }}>
            No favorites yet. Star important records to find them quickly.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {sortedGroups.map(([entityType, items]) => {
            const config = ENTITY_CONFIG[entityType];
            return (
              <div key={entityType}>
                <h2 style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.5rem" }}>
                  {config?.label ?? entityType}
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  {items.map(fav => (
                    <FavoriteItem key={fav.id} favorite={fav} onRemove={handleRemove} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
