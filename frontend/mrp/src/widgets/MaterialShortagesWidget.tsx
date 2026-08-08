import React from "react";
import { ListRenderer } from "@shared/components/widgets/ListWidget";

interface ShortageItem { id?: string; materialName?: string; name?: string; requiredQty?: number; availableQty?: number }

export function MaterialShortagesWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = ((Array.isArray(data) ? data : []) as ShortageItem[]).slice(0, 8);
  return (
    <ListRenderer
      data={{
        items: items.map((s, i) => ({
          id: s.id ?? String(i),
          title: s.materialName ?? s.name ?? "Unknown Material",
          subtitle: `Required: ${s.requiredQty ?? "—"} · Available: ${s.availableQty ?? 0}`,
          badge: "Shortage",
          badgeColor: "var(--op-danger)" })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
