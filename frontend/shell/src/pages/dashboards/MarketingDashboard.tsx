import React from "react";
import { RequireRole } from "@shared/components/RequireRole";
import Dashboard from "../Dashboard";

export default function MarketingDashboard() {
  return (
    <RequireRole roles={["admin", "marketing_manager", "manager"]}>
      <Dashboard module="marketing" />
    </RequireRole>
  );
}
