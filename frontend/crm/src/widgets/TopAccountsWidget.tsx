import React from "react";
import { ListRenderer } from "@shared/components/widgets/ListWidget";

interface AccountItem { id?: string; name: string; revenue?: number; industry?: string }

const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n);

export function TopAccountsWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = ((Array.isArray(data) ? data : []) as AccountItem[]).slice(0, 8);
  return (
    <ListRenderer
      data={{
        items: items.map((a, i) => ({
          id: a.id ?? String(i),
          title: a.name,
          subtitle: a.industry ?? undefined,
          badge: a.revenue != null ? fmt(a.revenue) : undefined,
          badgeColor: "var(--op-accent)",
          href: a.id ? `/crm/accounts/${a.id}` : undefined })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
