import React from "react";
import { ListRenderer } from "@shared/components/widgets/ListWidget";

interface AlertItem { id?: string; sku?: string; name?: string; currentStock?: number; reorderPoint?: number }

export function InventoryAlertsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = ((Array.isArray(data) ? data : []) as AlertItem[]).slice(0, 8);
  return (
    <ListRenderer
      data={{
        items: items.map((a, i) => ({
          id: a.id ?? String(i),
          title: a.name ?? a.sku ?? "Unknown Item",
          subtitle: `Stock: ${a.currentStock ?? 0} · Reorder at: ${a.reorderPoint ?? "—"}`,
          badge: "Low Stock",
          badgeColor: "var(--op-warning)" })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
