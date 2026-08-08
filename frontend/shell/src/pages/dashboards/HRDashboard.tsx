import React from "react";
import { RequireRole } from "@shared/components/RequireRole";
import Dashboard from "../Dashboard";

export default function HRDashboard() {
  return (
    <RequireRole roles={["admin", "hr_manager", "manager"]}>
      <Dashboard module="hr" />
    </RequireRole>
  );
}
