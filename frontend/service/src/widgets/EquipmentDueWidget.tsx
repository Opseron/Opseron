import React from "react";
import { ListRenderer } from "@shared/components/widgets/ListWidget";

interface EquipItem { id?: string; name?: string; serialNumber?: string; nextMaintenanceDate?: string; location?: string }

export function EquipmentDueWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = ((Array.isArray(data) ? data : []) as EquipItem[]).slice(0, 8);
  return (
    <ListRenderer
      data={{
        items: items.map((e, i) => ({
          id: e.id ?? String(i),
          title: e.name ?? `Equipment ${e.serialNumber ?? i + 1}`,
          subtitle: e.location ?? undefined,
          badge: e.nextMaintenanceDate ? new Date(e.nextMaintenanceDate).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Due",
          badgeColor: "var(--op-warning)" })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
