import React from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RecordDetailShell } from "@shared/components";
import { serviceOrdersApi } from "../api";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  draft:       "gray",
  scheduled:   "blue",
  in_progress: "yellow",
  on_hold:     "yellow",
  completed:   "green",
  cancelled:   "red",
};

export default function ServiceOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const idSafe = id ?? "";

  const { data: order, isLoading } = useQuery({
    queryKey: ["service-order", idSafe],
    queryFn: () => serviceOrdersApi.get(idSafe),
    enabled: !!idSafe,
  });

  const dispatchMutation = useMutation({
    mutationFn: () =>
      customFetch<unknown>(`/api/service/orders/${idSafe}/dispatch`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["service-order", idSafe] });
      qc.invalidateQueries({ queryKey: ["service-dispatch-events", idSafe] });
      toast.success("Order dispatched");
    },
    onError: () => toast.error("Failed to dispatch"),
  });

  const deleteMutation = useMutation({
    mutationFn: () => serviceOrdersApi.delete(idSafe),
    onSuccess: () => {
      navigate("/service/list");
      toast.success("Order deleted");
    },
    onError: () => toast.error("Failed to delete order"),
  });

  if (isLoading) {
    return (
      <div className="op-flex op-flex-col op-items-center op-justify-center" style={{ height: "12rem" }}>
        <div className="op-spinner op-spinner--lg" />
      </div>
    );
  }

  if (!order || !idSafe) {
    return <div className="op-alert op-alert--danger">Service order not found</div>;
  }

  const o = order as Record<string, unknown>;
  const status = String(o["status"] ?? "draft");
  const title = String(o["title"] ?? o["orderNumber"] ?? `Order #${idSafe.slice(0, 8)}`);
  const orderNumber = String(o["orderNumber"] ?? "");
  const statusColor = STATUS_COLOR_MAP[status] ?? "gray";
  const statusLabel = status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  return (
    <RecordDetailShell
      breadcrumbs={[
        { label: "Service", href: "/service" },
        { label: "Orders", href: "/service/list" },
        { label: title, href: "" },
      ]}
      title={title}
      subtitle={orderNumber || undefined}
      status={{ label: statusLabel, color: statusColor }}
      tabs={[
        { id: "overview",   label: "Overview",   href: `/service/list/${idSafe}/overview` },
        { id: "technician", label: "Technician", href: `/service/list/${idSafe}/technician` },
        { id: "sla",        label: "SLA",        href: `/service/list/${idSafe}/sla` },
        { id: "activity",   label: "Activity",   href: `/service/list/${idSafe}/activity` },
      ]}
      actions={[
        {
          label: "Dispatch",
          variant: "secondary",
          onClick: () => dispatchMutation.mutate(),
        },
        {
          label: "Delete",
          variant: "danger",
          onClick: () => {
            if (confirm("Delete this service order?")) deleteMutation.mutate();
          },
        },
      ]}
    >
      <Outlet />
    </RecordDetailShell>
  );
}