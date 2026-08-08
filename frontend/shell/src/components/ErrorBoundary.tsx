import React from "react";

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("[ErrorBoundary]", error, info.componentStack);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="op-empty-state" style={{ minHeight: "60vh" }}>
          <div
            style={{
              width: "2.5rem",
              height: "2.5rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--op-border)",
              background: "var(--op-bg-muted)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "var(--text-sm)",
              fontWeight: 700,
              color: "var(--op-danger-500)",
              marginBottom: "var(--space-3)" }}
            aria-hidden
          >
            !
          </div>
          <p className="op-empty-state__title">Something went wrong</p>
          <p className="op-empty-state__description">{this.state.error?.message ?? "An unexpected error occurred."}</p>
          <button type="button" className="op-btn op-btn--primary" onClick={() => this.setState({ hasError: false, error: null })}>
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

