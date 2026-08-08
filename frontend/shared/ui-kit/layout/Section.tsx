import React from "react";

interface SectionProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  style?: React.CSSProperties;
}

export function Section({ title, description, children, actions, style }: SectionProps) {
  return (
    <section className="op-section" style={style}>
      {(title || actions) && (
        <div className="op-section__header">
          <div>
            {title && <h3 className="op-section__title">{title}</h3>}
            {description && <p className="op-section__desc">{description}</p>}
          </div>
          {actions && <div className="op-inline" style={{ gap: "var(--op-space-2)", flexShrink: 0 }}>{actions}</div>}
        </div>
      )}
      <div className="op-section__body">{children}</div>
    </section>
  );
}
