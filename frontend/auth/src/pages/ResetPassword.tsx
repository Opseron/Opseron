import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";

export default function ResetPassword() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError(t("auth.passwordMinLengthError", "Password must be at least 8 characters"));
      return;
    }
    if (password !== confirm) {
      setError(t("auth.passwordMismatch", "Passwords do not match"));
      return;
    }

    setLoading(true);
    try {
      await api.post("/api/auth/reset-password", { token, password });
      setSuccess(true);
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? ((err as { response: { data?: { message?: string } } }).response?.data?.message ?? "")
          : "";
      setError(msg || t("auth.resetPasswordError", "Failed to reset password. The link may have expired."));
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-bg)" }}>
        <div className="op-section-card" style={{ width: "100%", maxWidth: "26rem", textAlign: "center" }}>
          <div className="op-section-card__body" style={{ padding: "2rem" }}>
            <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--op-accent-lt)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1rem" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 700, marginBottom: "0.5rem" }}>{t("auth.passwordReset", "Password reset successful")}</h2>
            <p style={{ color: "var(--op-muted)", fontSize: "0.875rem", marginBottom: "1.5rem" }}>
              {t("auth.passwordResetSuccess", "Your password has been updated. You can now sign in with your new password.")}
            </p>
            <a href="/login" className="op-btn op-btn--primary">{t("auth.signIn", "Sign in")}</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-bg)" }}>
      <div className="op-section-card" style={{ width: "100%", maxWidth: "26rem" }}>
        <div className="op-section-card__header" style={{ flexDirection: "column", alignItems: "flex-start", border: "none", paddingBottom: 0 }}>
          <h1 style={{ fontSize: "var(--op-text-xl)" }}>{t("auth.newPassword", "Set new password")}</h1>
          {!token && (
            <p style={{ color: "var(--op-danger)", fontSize: "0.8125rem", marginTop: "0.5rem" }}>
              {t("auth.missingToken", "Invalid or missing reset token.")}
            </p>
          )}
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
                {t("auth.newPassword", "New password")}
              </label>
              <input
                className="op-input"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={e => setPassword(e.target.value)}
                disabled={loading || !token}
                placeholder={t("auth.passwordMinLength", "Minimum 8 characters")}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                {t("auth.confirmPassword", "Confirm new password")}
              </label>
              <input
                className="op-input"
                type="password"
                required
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                disabled={loading || !token}
              />
            </div>
            <button type="submit" className="op-btn op-btn--primary" style={{ width: "100%" }} disabled={loading || !token}>
              {loading ? t("auth.saving", "Saving...") : t("auth.updatePassword", "Reset password")}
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
