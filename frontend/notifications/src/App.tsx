/**
 * Notifications Frontend – In-app notification center.
 *
 * Routes:
 *   /             → NotificationCenter (list of all notifications)
 *   /settings     → NotificationSettings (legacy settings page)
 *   /preferences  → NotificationPreferences (per-event-type delivery matrix)
 *   /digest       → DigestSettings (daily/weekly digest configuration)
 */

import React from "react";
import { Routes, Route } from "react-router-dom";

const NotificationCenter      = React.lazy(() => import("./pages/NotificationCenter"));
const NotificationSettings    = React.lazy(() => import("./pages/NotificationSettings"));
const NotificationPreferences = React.lazy(() => import("./pages/NotificationPreferences"));
const DigestSettings          = React.lazy(() => import("./pages/DigestSettings"));

export default function App() {
  return (
    <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
      <Routes>
        <Route path="/"            element={<NotificationCenter />} />
        <Route path="/settings"    element={<NotificationSettings />} />
        <Route path="preferences"  element={<NotificationPreferences />} />
        <Route path="digest"       element={<DigestSettings />} />
      </Routes>
    </React.Suspense>
  );
}
