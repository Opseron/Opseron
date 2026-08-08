/**
 * Collaboration Frontend – Comments, @mentions, activity feeds.
 *
 * This is mostly a supporting frontend used as a component inside
 * other service detail pages (lead, ticket, project, etc.).
 * As a standalone app it shows the global activity feed.
 *
 * TODO:
 * - Routes:
 *   /         → GlobalActivityFeed (all recent activity across all entities)
 *   /mentions → MyMentions (activity where current user was @mentioned)
 */

import React from "react";
import { Routes, Route } from "react-router-dom";

const ActivityFeed = React.lazy(() => import("./pages/ActivityFeed"));
const Mentions     = React.lazy(() => import("./pages/Mentions"));

export default function App() {
  return (
    <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
      <Routes>
        <Route index element={<ActivityFeed />} />
        <Route path="mentions" element={<Mentions />} />
      </Routes>
    </React.Suspense>
  );
}
