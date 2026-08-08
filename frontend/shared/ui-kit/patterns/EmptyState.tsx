import React from "react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="op-empty-state">
      <div className="op-empty-state__icon">
        {icon ?? <Inbox size={24} />}
      </div>
      <div>
        <p className="op-empty-state__title">{title}</p>
        {description && <p className="op-empty-state__description">{description}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}
