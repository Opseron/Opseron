import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const KNOWLEDGE_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",   route: "/knowledge" },
  { label: "Articles",    route: "/knowledge/articles" },
  { label: "Categories",  route: "/knowledge/categories" },
  { label: "Portal",      route: "/knowledge/portal" },
];

const ArticlesList        = React.lazy(() => import("./pages/ArticlesList"));
const ArticleView         = React.lazy(() => import("./pages/ArticleView"));
const CreateArticle       = React.lazy(() => import("./pages/CreateArticle"));
const KnowledgePortal     = React.lazy(() => import("./pages/KnowledgePortal"));
const ArticleVersions     = React.lazy(() => import("./pages/ArticleVersions"));
const ArticleEditor       = React.lazy(() => import("./pages/ArticleEditor"));
const CategoryManagement  = React.lazy(() => import("./pages/CategoryManagement"));


const KNOWLEDGE_SHORTCUTS = [
  { keys: ["N"], description: "New Article" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "A"], description: "Go to Articles" },
  { keys: ["G", "C"], description: "Go to Categories" },
  { keys: ["G", "E"], description: "Edit current article" },
  { keys: ["G", "P"], description: "Go to Public Portal" },
  { keys: ["Ctrl", "S"], description: "Save article" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("knowledge", KNOWLEDGE_SUBNAV, "tabs");
  return (
    <div className="module-layout">
      <main className="module-content">
        <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
          <Routes>
            <Route index                              element={<Navigate to="/knowledge/articles" replace />} />
            <Route path="/articles"                   element={<ArticlesList />} />
            <Route path="/articles/new"               element={<ArticleEditor />} />
            <Route path="/articles/:id"               element={<ArticleView />} />
            <Route path="/articles/:id/edit"          element={<ArticleEditor />} />
            <Route path="/articles/:id/versions"      element={<ArticleVersions />} />
            <Route path="/categories"                 element={<CategoryManagement />} />
            <Route path="/portal"                     element={<KnowledgePortal />} />
            {/* Legacy routes */}
            <Route path="/new"                        element={<CreateArticle />} />
            <Route path="/:id"                        element={<ArticleView />} />
            <Route path="/:id/edit"                   element={<CreateArticle />} />
            <Route path="/:id/versions"               element={<ArticleVersions />} />
          </Routes>
        </React.Suspense>
      </main>
      <KeyboardShortcutsPanel
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        moduleName="Knowledge"
        shortcuts={KNOWLEDGE_SHORTCUTS}
      />
    </div>
  );
}
