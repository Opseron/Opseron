import React from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface DlqEntry {
  id: string;
  webhookId: string;
  eventType: string;
  failureReason: string;
  totalAttempts: number;
  lastAttemptedAt: string;
  createdAt: string;
}

export default function WebhookDlq() {
  useTranslation();
  const qc = useQueryClient();

  const { data: entries = [], isLoading } = useQuery<DlqEntry[]>({
    queryKey: ["developer-webhooks-dlq"],
    queryFn: () => api.get("/api/developer/webhooks/dlq").then(r => r.data),
  });

  const resolveEntry = useMutation({
    mutationFn: (id: string) => api.post(`/api/developer/webhooks/dlq/${id}/resolve`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["developer-webhooks-dlq"] }),
  });

  const columns: Column<DlqEntry>[] = [
    { key: "eventType", header: "Event Type" },
    {
      key: "failureReason",
      header: "Failure Reason",
      render: (v) => <span style={{ fontSize: "0.8125rem", wordBreak: "break-word" }}>{(v as string)?.slice(0, 120)}</span>,
    },
    {
      key: "totalAttempts",
      header: "Attempts",
      width: "80px",
    },
    {
      key: "lastAttemptedAt",
      header: "Last Attempt",
      width: "160px",
      render: (v) => v ? new Date(v as string).toLocaleString() : <span className="text-muted">—</span>,
    },
    {
      key: "id",
      header: "",
      width: "80px",
      render: (_, row) => (
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={() => resolveEntry.mutate(row.id)}
          disabled={resolveEntry.isPending}
        >
          Resolve
        </button>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Webhook Dead-Letter Queue</h1>
          <p className="op-page-subtitle">Failed webhook deliveries that exceeded all retry attempts</p>
        </div>
      </div>

      <DataTable<DlqEntry>
        columns={columns}
        data={Array.isArray(entries) ? entries : []}
        loading={isLoading}
        emptyMessage="No unresolved DLQ entries. All webhooks delivering successfully."
      />
    </div>
  );
}