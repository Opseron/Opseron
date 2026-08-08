import React from "react";

interface EmptyStateProps {
  /** SVG path content for the icon (24x24 viewBox) */
  iconPath?: React.ReactNode;
  /** Background color for the icon tile */
  iconColor?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ iconPath, iconColor = "var(--op-accent)", title, description, action }: EmptyStateProps) {
  return (
    <div className="op-empty-state">
      {iconPath && (
        <div className="op-empty-state__icon" style={{ background: iconColor + "18" }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            {iconPath}
          </svg>
        </div>
      )}
      <p className="op-empty-state__title">{title}</p>
      {description && <p className="op-empty-state__description">{description}</p>}
      {action}
    </div>
  );
}

export default EmptyState;