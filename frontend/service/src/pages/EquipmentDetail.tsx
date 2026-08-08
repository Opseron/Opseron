import React from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { RecordDetailShell } from "@shared/components";
import { equipmentApi } from "../api";

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  active:            "green",
  inactive:          "gray",
  under_maintenance: "yellow",
  decommissioned:    "red",
};

export default function EquipmentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";

  const { data: equipment, isLoading } = useQuery({
    queryKey: ["equipment", idSafe],
    queryFn: () => equipmentApi.get(idSafe),
    enabled: !!idSafe,
  });

  if (isLoading) {
    return (
      <div className="op-flex op-flex-col op-items-center op-justify-center" style={{ height: "12rem" }}>
        <div className="op-spinner op-spinner--lg" />
      </div>
    );
  }

  if (!equipment || !idSafe) {
    return <div className="op-alert op-alert--danger">Equipment not found</div>;
  }

  const eq = equipment as Record<string, unknown>;
  const name = String(eq["name"] ?? `Equipment #${idSafe.slice(0, 8)}`);
  const manufacturer = String(eq["manufacturer"] ?? "");
  const model = String(eq["model"] ?? "");
  const subtitle = [manufacturer, model].filter(Boolean).join(" ") || undefined;
  const status = String(eq["status"] ?? "active");
  const statusColor = STATUS_COLOR_MAP[status] ?? "gray";
  const statusLabel = status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  return (
    <RecordDetailShell
      breadcrumbs={[
        { label: "Service", href: "/service" },
        { label: "Equipment", href: "/service/equipment" },
        { label: name, href: "" },
      ]}
      title={name}
      subtitle={subtitle}
      status={{ label: statusLabel, color: statusColor }}
      tabs={[
        { id: "overview",       label: "Overview",       href: `/service/equipment/${idSafe}/overview` },
        { id: "service-orders", label: "Service Orders", href: `/service/equipment/${idSafe}/service-orders` },
      ]}
      actions={[
        {
          label: "Edit",
          variant: "secondary",
          onClick: () => navigate(`/service/equipment/${idSafe}/overview?edit=1`),
        },
      ]}
    >
      <Outlet />
    </RecordDetailShell>
  );
}