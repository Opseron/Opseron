import React from "react";
import { ListRenderer } from "@shared/components/widgets/ListWidget";

interface TaskItem { id?: string; title?: string; name?: string; projectName?: string; dueDate?: string; priority?: string }
const PRIORITY_COLORS: Record<string, string> = { critical: "var(--op-danger)", high: "var(--op-warning)", medium: "var(--op-accent)", low: "var(--op-success)" };

export function TasksDueWidget({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const items = ((Array.isArray(data) ? data : []) as TaskItem[]).slice(0, 8);
  return (
    <ListRenderer
      data={{
        items: items.map((t, i) => ({
          id: t.id ?? String(i),
          title: t.title ?? t.name ?? "Untitled Task",
          subtitle: t.projectName ?? undefined,
          badge: t.priority ?? undefined,
          badgeColor: t.priority ? PRIORITY_COLORS[t.priority.toLowerCase()] : undefined,
          timestamp: t.dueDate ? new Date(t.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : undefined })) }}
      isLoading={isLoading}
      error={error}
    />
  );
}
