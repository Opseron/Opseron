import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";

export default function ForgotPassword() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api.post("/api/auth/forgot-password", { email });
      setSent(true);
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? ((err as { response: { data?: { message?: string } } }).response?.data?.message ?? "")
          : "";
      setError(msg || t("auth.forgotPasswordError", "Failed to send reset link. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-bg)" }}>
        <div className="op-section-card" style={{ width: "100%", maxWidth: "26rem", textAlign: "center" }}>
          <div className="op-section-card__body" style={{ padding: "2rem" }}>
            <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--op-accent-lt)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1rem" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>
              </svg>
            </div>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 700, marginBottom: "0.5rem" }}>{t("auth.checkEmail", "Check your email")}</h2>
            <p style={{ color: "var(--op-muted)", fontSize: "0.875rem", marginBottom: "1.5rem" }}>
              {t("auth.forgotPasswordSent", "We've sent a password reset link to {email}.", { email })}
            </p>
            <a href="/login" className="op-btn op-btn--primary">{t("auth.backToLogin", "Back to sign in")}</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-bg)" }}>
      <div className="op-section-card" style={{ width: "100%", maxWidth: "26rem" }}>
        <div className="op-section-card__header" style={{ flexDirection: "column", alignItems: "flex-start", border: "none", paddingBottom: 0 }}>
          <h1 style={{ fontSize: "var(--op-text-xl)" }}>{t("auth.forgotPassword", "Reset your password")}</h1>
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem", marginTop: "0.25rem" }}>
            {t("auth.forgotPasswordHint", "Enter your email and we'll send you a reset link.")}
          </p>
        </div>
        <div className="op-section-card__body">
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
            {error && (
              <div style={{ padding: "0.75rem", background: "var(--op-danger-bg)", color: "var(--op-danger)", borderRadius: "8px", fontSize: "0.8125rem" }}>
                {error}
              </div>
            )}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                {t("auth.email", "Email address")}
              </label>
              <input
                className="op-input"
                type="email"
                placeholder="you@example.com"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                disabled={loading}
              />
            </div>
            <button type="submit" className="op-btn op-btn--primary" style={{ width: "100%" }} disabled={loading}>
              {loading ? t("auth.sending", "Sending...") : t("auth.sendResetLink", "Send reset link")}
            </button>
            <a href="/login" className="op-btn op-btn--ghost" style={{ width: "100%", textAlign: "center" }}>
              {t("auth.backToLogin", "Back to sign in")}
            </a>
          </form>
        </div>
      </div>
    </div>
  );
}
