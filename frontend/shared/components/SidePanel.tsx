import React from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

type SidePanelWidth = 480 | 600 | 720 | 960;

interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  width?: SidePanelWidth;
  title: string;
  children: React.ReactNode;
  stackIndex?: number;
}

const CLOSE_ANIMATION_MS = 200;

export default function SidePanel({
  open,
  onClose,
  width = 480,
  title,
  children,
  stackIndex = 0 }: SidePanelProps) {
  const { t } = useTranslation();
  const [mounted, setMounted] = React.useState(open);
  const [visible, setVisible] = React.useState(open);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const lastActiveRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (open) {
      lastActiveRef.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      requestAnimationFrame(() => setVisible(true));
      return;
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), CLOSE_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  React.useEffect(() => {
    if (open) {
      lastActiveRef.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      requestAnimationFrame(() => setVisible(true));
      return;
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), CLOSE_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  React.useEffect(() => {
    if (!mounted) return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = panel.querySelector<HTMLElement>(
      'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
    );
    focusable?.focus();
  }, [mounted]);

  React.useEffect(() => {
    if (mounted) return;
    lastActiveRef.current?.focus?.();
  }, [mounted]);

  React.useEffect(() => {
    if (!mounted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute("disabled"));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mounted, onClose]);

  if (!mounted) return null;

  const zIndex = 1000 + stackIndex * 10;
  const leftOffset = stackIndex * 32;

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex }}>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("crm.sidePanel.closeAriaLabel", "Close side panel")}
        style={{
          position: "absolute",
          inset: 0,
          border: "none",
          background: "rgba(15, 23, 42, 0.35)",
          cursor: "pointer" }}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          width,
          maxWidth: "100vw",
          background: "var(--op-surface, #fff)",
          borderLeft: "1px solid var(--op-border, #e2e8f0)",
          boxShadow: "var(--op-shadow-lg, 0 10px 30px rgba(0,0,0,0.15))",
          transform: `translateX(${visible ? 0 : width + leftOffset}px)`,
          transition: `transform ${visible ? 250 : CLOSE_ANIMATION_MS}ms ${visible ? "ease-out" : "ease-in"}`,
          marginRight: leftOffset,
          display: "flex",
          flexDirection: "column" }}
      >
        <header
          className="slds-card__header slds-grid"
          style={{
            padding: "0.75rem 1rem",
            borderBottom: "1px solid var(--op-border, #e2e8f0)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem" }}
        >
          <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700 }}>{title}</h2>
          <button
            type="button"
            className="op-btn op-btn--ghost slds-button slds-button_icon slds-button_icon-border-filled"
            onClick={onClose}
            aria-label={t("crm.sidePanel.closeAriaLabel", "Close side panel")}
          >
            ×
          </button>
        </header>
        <div style={{ padding: "1rem", overflow: "auto", flex: 1 }}>{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

