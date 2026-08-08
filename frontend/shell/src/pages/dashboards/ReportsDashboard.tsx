import React from "react";
import { RequireRole } from "@shared/components/RequireRole";
import Dashboard from "../Dashboard";

export default function ReportsDashboard() {
  return (
    <RequireRole roles={["admin", "manager"]}>
      <Dashboard module="reports" />
    </RequireRole>
  );
}
