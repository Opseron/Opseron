import React from "react";
import { RequireRole } from "@shared/components/RequireRole";
import Dashboard from "../Dashboard";

export default function FinanceDashboard() {
  return (
    <RequireRole roles={["admin", "finance_manager", "billing_admin", "manager"]}>
      <Dashboard module="finance" />
    </RequireRole>
  );
}
