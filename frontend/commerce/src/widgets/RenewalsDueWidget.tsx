import React from "react";
import { ListRenderer } from "@shared/components/widgets/ListWidget";

interface RenewalItem { id?: string; customerName?: string; name?: string; renewalDate?: string; amount?: number; currency?: string }

const fmt = (n: number, cur = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency: cur, notation: "compact", maximumFractionDigits: 1 }).format(n);

export function RenewalsDueWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = ((Array.isArray(data) ? data : []) as RenewalItem[]).slice(0, 8);
  return (
    <ListRenderer
      data={{
        items: items.map((r, i) => ({
          id: r.id ?? String(i),
          title: r.customerName ?? r.name ?? "Unknown Customer",
          subtitle: r.renewalDate ? `Renews ${new Date(r.renewalDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : undefined,
          badge: r.amount != null ? fmt(r.amount, r.currency) : undefined,
          badgeColor: "var(--op-accent)" })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
