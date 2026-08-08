import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@shared/contexts/AuthContext";
import { useSubdomain } from "../../contexts/SubdomainContext";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import { useTranslation } from "react-i18next";
import { buildNavGroups, filterVisibleNavGroups } from "../../config/navGroups";

const NAV_ICONS: Record<string, React.ReactNode> = {
  "/": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 9.5L10 3l7 6.5V17a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="M7 18v-6h6v6" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
    </svg>
  ),
  "/leads": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M10 6v4l3 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M6 6l8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4"/>
    </svg>
  ),
  "/crm": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.5"/>
      <circle cx="10" cy="10" r="3" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M6 14h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4"/>
    </svg>
  ),
  "/marketing": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 10a7 7 0 1 1 14 0" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M3 10h3l2-4 2 8 2-4 3 4" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
    </svg>
  ),
  "/projects": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M2 8h16M8 3v14" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M5 11h2M5 14h2M13 11h2M13 14h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4"/>
    </svg>
  ),
  "/tickets": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16z" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M7 8a3 3 0 0 1 6 0c0 2-3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
      <circle cx="10" cy="14" r="0.75" fill="currentColor"/>
    </svg>
  ),
  "/service": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M7 10l2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M5 15l3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4"/>
    </svg>
  ),
  "/finance": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2" y="5" width="16" height="12" rx="2" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M2 9h16" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M6 13h2M10 13h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  ),
  "/hr": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="6" r="3" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M3 18c0-4 3-7 7-7s7 3 7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  ),
  "/reports": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M7 13V10M10 13V7M13 13v-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  ),
  "/config": (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M10 1v3M10 16v3M1 10h3M16 10h3M3.5 3.5l2 2M14.5 14.5l2 2M3.5 16.5l2-2M14.5 5.5l2-2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  ),
};

const MORE_ICON = (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="5" cy="10" r="1.25" fill="currentColor"/>
    <circle cx="10" cy="10" r="1.25" fill="currentColor"/>
    <circle cx="15" cy="10" r="1.25" fill="currentColor"/>
  </svg>
);

const SEARCH_ICON = (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M11 11l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);

const CHEVRON = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

interface MobileNavItem {
  label: string;
  href: string;
  icon?: React.ReactNode;
}

export function MobileBottomNav() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { data: selectedModules } = useSelectedModules();
  const navigate = useNavigate();
  const location = useLocation();
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const { allowedRoutes } = useSubdomain();

  const role = user?.role ?? "";

  // RBAC + ABAC: pass the full user (role, moduleRoles, permissions) so
  // groups AND children are filtered exactly like the desktop nav / launchers.
  const navGroups = filterVisibleNavGroups(buildNavGroups(t), {
    role,
    allowedRoutes,
    selectedModules: selectedModules ?? undefined,
    user: user ?? undefined,
  });

  const sections = navGroups.map((group) => {
    const children = group.children
      .filter((c) => c.href !== group.href)
      .map((c) => ({ label: c.label, href: c.href }));
    return {
      label: group.label,
      href: group.href,
      icon: NAV_ICONS[group.href] ?? NAV_ICONS["/config"],
      children,
    };
  });

  // Primary tabs = Home + first 3 module groups (already RBAC/ABAC-filtered)
  const primaryItems: MobileNavItem[] = sections.slice(0, 4);

  const isActive = (href: string) =>
    href === "/" ? location.pathname === "/" : location.pathname.startsWith(href);

  const go = (href: string) => {
    setSheetOpen(false);
    navigate(href);
  };

  const q = query.trim().toLowerCase();

  const closeSheet = React.useCallback(() => {
    setSheetOpen(false);
    setQuery("");
  }, []);

  // Close on Escape
  React.useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeSheet(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, closeSheet]);

  return (
    <>
      {sheetOpen && (
        <div className="mobile-nav-overlay" onClick={closeSheet}>
          <div className="mobile-nav-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t("mobileNav.allModules", "All modules")}>
            {/* Sheet header */}
            <div className="mobile-nav-drawer__header">
              <strong>{t("mobileNav.allModules", "All modules")}</strong>
              <button type="button" className="mobile-nav-drawer__close" onClick={closeSheet} aria-label={t("mobileNav.close", "Close")}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              </button>
            </div>

            {/* Search — flattens the full route tree like the launchers */}
            <div className="mobile-nav-drawer__search">
              <span className="mobile-nav-drawer__search-icon">{SEARCH_ICON}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("mobileNav.searchPlaceholder", "Search modules & pages…")}
                aria-label={t("mobileNav.searchPlaceholder", "Search modules & pages…")}
                autoFocus
              />
            </div>

            <div className="mobile-nav-drawer__scroll">
              {sections.length === 0 && (
                <span className="mobile-nav-drawer-empty">
                  {t("mobileNav.noMoreModules", "No additional modules")}
                </span>
              )}

              {sections.map((section) => {
                const matchedChildren = q
                  ? section.children.filter((c) => c.label.toLowerCase().includes(q))
                  : section.children;
                const matchesSection = !q || section.label.toLowerCase().includes(q);
                if (!matchesSection && matchedChildren.length === 0) return null;

                return (
                  <div key={section.href} className="mobile-nav-section">
                    <button
                      type="button"
                      className="mobile-nav-section__title"
                      onClick={() => go(section.href)}
                      aria-current={isActive(section.href) ? "page" : undefined}
                    >
                      <span className="mobile-nav-section__icon">{section.icon}</span>
                      <span>{section.label}</span>
                      <span className="mobile-nav-section__chevron">{CHEVRON}</span>
                    </button>
                    <div className="mobile-nav-section__items">
                      {matchedChildren.map((child) => {
                        const active = isActive(child.href);
                        return (
                          <button
                            key={child.href}
                            type="button"
                            className={`mobile-nav-drawer-item${active ? " mobile-nav-drawer-item--active" : ""}`}
                            onClick={() => go(child.href)}
                            aria-current={active ? "page" : undefined}
                          >
                            <span>{child.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label={t("mobileNav.ariaLabel", "Mobile navigation")} data-testid="mobile-bottom-nav">
        {primaryItems.map((item) => (
          <button
            key={item.href}
            type="button"
            className={`mobile-bottom-nav-item${isActive(item.href) ? " mobile-bottom-nav-item--active" : ""}`}
            onClick={() => { setSheetOpen(false); navigate(item.href); }}
            aria-label={item.label}
            aria-current={isActive(item.href) ? "page" : undefined}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}

        <button
          type="button"
          className={`mobile-bottom-nav-item${sheetOpen ? " mobile-bottom-nav-item--active" : ""}`}
          onClick={() => setSheetOpen((o) => !o)}
          aria-label={t("mobileNav.more", "More")}
          aria-expanded={sheetOpen}
        >
          {MORE_ICON}
          <span>{t("mobileNav.more", "More")}</span>
        </button>
      </nav>
    </>
  );
}
