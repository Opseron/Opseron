import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import api from "@shared/lib/apiClient";

interface Schedule {
  id: string;
  reportDefinitionId: string;
  reportName?: string;
  cronExpression: string;
  recipients: string[];
  isEnabled: boolean;
  lastRunAt?: string;
  lastRunStatus?: string;
  nextRunAt?: string;
  createdAt: string;
}

async function fetchSchedules(): Promise<Schedule[]> {
  const { data } = await api.get("/api/reports/schedules");
  return Array.isArray(data) ? data : data.items ?? data.schedules ?? [];
}

async function toggleSchedule(id: string, isEnabled: boolean): Promise<Schedule> {
  const { data } = await api.put(`/api/reports/schedules/${id}`, { isEnabled });
  return data;
}

const STATUS_BADGE: Record<string, string> = {
  success: "op-badge--success",
  failed:  "op-badge--danger",
};

function formatCron(expr: string): string {
  const map: Record<string, string> = {
    "0 9 * * *":   "Daily at 9:00",
    "0 9 * * 1":   "Weekly (Mon 9:00)",
    "0 9 1 * *":   "Monthly (1st 9:00)",
  };
  return map[expr] ?? expr;
}

export default function ScheduledReports() {
  const { t: _t } = useTranslation();
  const qc = useQueryClient();

  const { data: schedules, isLoading } = useQuery({
    queryKey: ["reports", "schedules"],
    queryFn: fetchSchedules,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      toggleSchedule(id, isEnabled),
    onSuccess: (updated) => {
      qc.setQueryData<Schedule[]>(["reports", "schedules"], (prev) =>
        (Array.isArray(prev) ? prev : []).map((s) => (s.id === updated.id ? updated : s)),
      );
    },
  });

  const columns: Column<Schedule>[] = [
    {
      key: "reportName",
      header: "Report Name",
      render: (v, row) => (
        <Link
          to={`../reports/${row.reportDefinitionId}`}
          className="op-link"
        >
          {(v as string) || (row.reportDefinitionId
            ? row.reportDefinitionId.slice(0, 8) + "…"
            : "Unknown")}
        </Link>
      ),
    },
    {
      key: "cronExpression",
      header: "Frequency",
      render: (v) => formatCron(v as string),
    },
    {
      key: "nextRunAt",
      header: "Next Run",
      width: "160px",
      render: (v) =>
        v ? new Date(v as string).toLocaleString() : <span className="op-text-muted">—</span>,
    },
    {
      key: "lastRunStatus",
      header: "Last Run Status",
      width: "140px",
      render: (v, row) =>
        v ? (
          <div className="op-stack op-stack--gap-xs">
            <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>
              {v as string}
            </span>
            {row.lastRunAt && (
              <span className="op-text-xs op-text-muted">
                {new Date(row.lastRunAt).toLocaleString()}
              </span>
            )}
          </div>
        ) : (
          <span className="op-text-muted">Never run</span>
        ),
    },
    {
      key: "recipients",
      header: "Recipients",
      render: (v) => {
        const list = v as string[];
        return list.length > 0 ? (
          <span title={list.join(", ")}>{list.length} recipient{list.length !== 1 ? "s" : ""}</span>
        ) : (
          <span className="op-text-muted">None</span>
        );
      },
    },
    {
      key: "isEnabled",
      header: "Enabled",
      width: "90px",
      render: (v, row) => (
        <button
          role="switch"
          aria-checked={v as boolean}
          className={`op-switch ${v ? "op-switch--on" : "op-switch--off"}`}
          disabled={toggleMutation.isPending}
          onClick={() => toggleMutation.mutate({ id: row.id, isEnabled: !(v as boolean) })}
          title={v ? "Disable schedule" : "Enable schedule"}
        >
          <span className="op-switch__thumb" />
        </button>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">Scheduled Reports</h1>
          <p className="op-page-header__sub">Manage automated report delivery schedules</p>
        </div>
        <div className="op-page-header__actions">
          <Link to="new" className="op-btn op-btn--primary">+ New Schedule</Link>
        </div>
      </div>

      <DataTable<Schedule>
        columns={columns}
        data={schedules ?? []}
        loading={isLoading}
        emptyMessage="No schedules configured. Create one to automate report delivery."
      />
    </div>
  );
}