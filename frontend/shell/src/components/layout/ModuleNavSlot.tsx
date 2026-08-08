import { NavLink, useLocation } from "react-router-dom";
import { useModuleNav } from "../../contexts/ModuleNavContext";

/**
 * Renders the active module's sub-navigation (tabs) registered via useRegisterModuleNav.
 * Sidebar-layout modules render their own side rail; this slot handles "tabs" layout.
 */
export function ModuleNavSlot() {
  const { current } = useModuleNav();
  const { pathname } = useLocation();

  if (!current || !current.items?.length) return null;
  if (current.layout === "sidebar") return null;

  const TOUR_SELECTORS: Record<string, string> = {
    "/crm": "crm-subnav",
    "/crm/pipeline": "crm-pipeline-link",
    "/crm/ai-intelligence": "crm-ai",
  };

  return (
    <nav
      className="op-module-nav-slot"
      aria-label={`${current.moduleId} sections`}
      data-tour={current.moduleId === "crm" ? "crm-subnav" : undefined}
      style={{
        display: "flex",
        gap: 4,
        padding: "0 1rem",
        height: "var(--nav-module-height)",
        borderBottom: "1px solid var(--op-border)",
        background: "var(--op-surface)",
        overflowX: "auto",
        scrollbarWidth: "thin",
        alignItems: "center",
      }}
    >
      {current.items.map((item) => {
        const isActive =
          pathname === item.route ||
          (item.route !== `/${current.moduleId}` && pathname.startsWith(item.route + "/"));
        return (
          <NavLink
            key={item.route}
            to={item.route}
            end={item.route === `/${current.moduleId}`}
            data-tour={TOUR_SELECTORS[item.route]}
            style={{
              padding: "10px 14px",
              fontSize: 13,
              fontWeight: 500,
              color: isActive ? "var(--op-accent)" : "var(--op-secondary)",
              borderBottom: `2px solid ${isActive ? "var(--op-accent)" : "transparent"}`,
              textDecoration: "none",
              whiteSpace: "nowrap",
              transition: "color 120ms, border-color 120ms",
            }}
          >
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}
