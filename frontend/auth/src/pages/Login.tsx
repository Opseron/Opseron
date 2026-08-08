import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@shared/contexts/AuthContext";
import api from "@shared/lib/apiClient";
import { useTranslation } from "react-i18next";
import { decodeReturnToFully, getBaseDomain, isAuthShellReturnToRedirectLoop } from "@shared/lib/domain";

const IS_DEV =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

function isAllowedRedirect(url: string): boolean {
  try {
    const base = getBaseDomain();
    const parsed = new URL(url);
    const allowedHost = parsed.hostname.endsWith("." + base) || parsed.hostname === base;
    return allowedHost && ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

export default function Login() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tenant, setTenant] = useState(() => localStorage.getItem("opseron_org") ?? "");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { login, isAuthenticated, loading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const raw = searchParams.get("returnTo");
    if (raw) {
      const decoded = decodeReturnToFully(raw);
      if (isAllowedRedirect(decoded) && !isAuthShellReturnToRedirectLoop(decoded)) {
        window.location.replace(decoded);
        return;
      }
    }
    window.location.href = `https://app.${getBaseDomain()}/`;
  }, [authLoading, isAuthenticated, searchParams]);

  function handleTenantChange(v: string) {
    setTenant(v);
    setError(null);
    if (v.trim()) localStorage.setItem("opseron_org", v.trim());
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const returnTo = searchParams.get("returnTo") ?? undefined;
      await login(email, password, tenant, returnTo);
    } catch (err: unknown) {
      const ax = err as { response?: { status?: number; data?: { error?: string; message?: string; details?: string } } };
      const status = ax?.response?.status;
      const msg = ax?.response?.data?.error ?? ax?.response?.data?.message;
      const details = ax?.response?.data?.details;
      if (status === 400) {
        setError(details ? `${msg ?? "Validation"}: ${details}` : (msg ?? t("auth.errors.validationFailed")));
      } else if (status === 401) {
        setError(msg ?? t("auth.errors.invalidCredentials"));
      } else if (status === 403) {
        setError(msg ?? t("auth.errors.accessDenied"));
      } else if (status === 404) {
        setError(msg ?? t("auth.errors.orgNotFound"));
      } else if (status === 429) {
        setError(t("auth.errors.tooManyAttempts"));
      } else if (status != null && status >= 500) {
        setError(msg ?? t("auth.errors.serverError"));
      } else {
        setError(msg ?? t("auth.errors.loginFailed"));
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSeedDemo() {
    setSeeding(true);
    setSeedMsg(null);
    try {
      await api.post("/api/auth/dev/seed-demo");
      setSeedMsg({ ok: true, text: t("auth.demo.seededSuccess") });
      const org = import.meta.env.VITE_DEMO_ORG ?? "opseron.demo";
      setTenant(org);
      localStorage.setItem("opseron_org", org);
      setEmail(import.meta.env.VITE_DEMO_EMAIL ?? "admin@opseron.demo");
      setPassword(import.meta.env.VITE_DEMO_PASSWORD ?? "Demo@1234");
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      setSeedMsg({ ok: false, text: e.response?.data?.error ?? t("auth.demo.seedFailed") });
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "'Inter', -apple-system, system-ui, sans-serif",
      position: "relative",
      overflow: "hidden" }}>
      {/* ── Full-page background image ── */}
      <div style={{
        position: "absolute", inset: 0,
        backgroundImage: "url('/Auth/Auth-main.avif')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat" }} />
      {/* Overlay to deepen the background slightly */}
      <div style={{
        position: "absolute", inset: 0,
        background: "linear-gradient(160deg, rgba(2,8,24,0.55) 0%, rgba(1,22,60,0.45) 50%, rgba(2,8,24,0.6) 100%)" }} />

      {/* ── Floating card ── */}
      <div style={{
        position: "relative",
        zIndex: 10,
        width: "100%",
        maxWidth: 420,
        margin: "1.5rem",
        borderRadius: 20,
        overflow: "hidden",
        boxShadow: "0 32px 80px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06)" }}>

        {/* ── Card top: illustration image ── */}
        <div style={{
          height: 220,
          backgroundImage: "url('/Auth/Auth.avif')",
          backgroundSize: "cover",
          backgroundPosition: "center top",
          position: "relative" }}>
          {/* Gradient fade into the form section */}
          <div style={{
            position: "absolute", bottom: 0, left: 0, right: 0, height: 80,
            background: "linear-gradient(to bottom, transparent, var(--op-brand-dk))" }} />

          {/* Logo floating over the image */}
          <div style={{
            position: "absolute", top: 20, left: 20 }}>
            <img
              src="/Logo.png"
              alt="Opseron"
              style={{ height: 28, width: "auto", objectFit: "contain", filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.5))" }}
              onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
            />
          </div>
        </div>

        {/* ── Card bottom: form ── */}
        <div style={{
          background: "var(--op-brand-dk)",
          padding: "28px 32px 32px" }}>

          {/* Title */}
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <h2 style={{
              margin: "0 0 6px",
              fontSize: 20,
              fontWeight: 800,
              color: "var(--op-badge-blue-bg)",
              letterSpacing: "-0.02em" }}>
              {t("auth.login.title", "Sign in to your workspace")}
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: "rgba(255,255,255,0.3)" }}>
              {t("auth.login.subtitle", "Enter your credentials to continue")}
            </p>
          </div>

          {/* Error */}
          {error && (
            <div
              role="alert"
              aria-live="assertive"
              style={{
              display: "flex", alignItems: "flex-start", gap: 8,
              background: "rgba(239,68,68,0.08)",
              border: "1px solid rgba(239,68,68,0.2)",
              borderRadius: 8, padding: "10px 12px",
              fontSize: 12, color: "var(--op-danger-bg)", lineHeight: 1.5,
              marginBottom: 18 }}>
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="8" cy="8" r="7" stroke="var(--op-danger)" strokeWidth="1.5"/>
                <path d="M8 5v3.5M8 10.5v.5" stroke="var(--op-danger)" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>

            {/* Organization */}
            <div style={{ position: "relative" }}>
              <div style={{
                position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)",
                color: "rgba(255,255,255,0.25)", pointerEvents: "none" }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                  <polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              </div>
              <input
                type="text"
                name="opseron-org"
                autoComplete="off"
                value={tenant}
                onChange={e => handleTenantChange(e.target.value)}
                placeholder={t("auth.login.organizationPlaceholder", "Organization ID")}
                required
                style={inputStyle}
                onFocus={e => applyFocus(e.target as HTMLInputElement)}
                onBlur={e => removeFocus(e.target as HTMLInputElement)}
              />
            </div>

            {/* Email */}
            <div style={{ position: "relative" }}>
              <div style={{
                position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)",
                color: "rgba(255,255,255,0.25)", pointerEvents: "none" }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                  <polyline points="22,6 12,13 2,6"/>
                </svg>
              </div>
              <input
                type="email"
                name="email"
                autoComplete="email"
                value={email}
                onChange={e => { setEmail(e.target.value); setError(null); }}
                placeholder={t("auth.login.emailPlaceholder", "Email address")}
                required
                style={inputStyle}
                onFocus={e => applyFocus(e.target as HTMLInputElement)}
                onBlur={e => removeFocus(e.target as HTMLInputElement)}
              />
            </div>

            {/* Password */}
            <div style={{ position: "relative" }}>
              <div style={{
                position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)",
                color: "rgba(255,255,255,0.25)", pointerEvents: "none" }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </div>
              <input
                type={showPass ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={e => { setPassword(e.target.value); setError(null); }}
                placeholder={t("auth.login.passwordPlaceholder", "Password")}
                required
                style={{ ...inputStyle, paddingRight: 44 }}
                onFocus={e => applyFocus(e.target as HTMLInputElement)}
                onBlur={e => removeFocus(e.target as HTMLInputElement)}
              />
              <button
                type="button"
                onClick={() => setShowPass(v => !v)}
                style={{
                  position: "absolute", right: 13, top: "50%", transform: "translateY(-50%)",
                  background: "none", border: "none", padding: 0,
                  color: "rgba(255,255,255,0.25)", cursor: "pointer", display: "flex" }}
              >
                <EyeIcon open={showPass} />
              </button>
            </div>

            {/* Forgot password row */}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -6 }}>
              <Link to="/forgot-password" style={{ fontSize: 12, color: "var(--op-accent)", fontWeight: 600, textDecoration: "none" }}>
                {t("auth.login.forgotPassword", "Forgot password?")}
              </Link>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              style={{
                height: 46,
                borderRadius: 10,
                border: "none",
                background: loading
                  ? "rgba(1,118,211,0.4)"
                  : "linear-gradient(135deg, var(--op-accent) 0%, var(--op-info) 100%)",
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                cursor: loading ? "not-allowed" : "pointer",
                fontFamily: "inherit",
                letterSpacing: "0.01em",
                transition: "all 0.2s",
                boxShadow: loading ? "none" : "0 4px 20px rgba(1,118,211,0.35)",
                marginTop: 4 }}
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          {/* Register link */}
          <p style={{ margin: "20px 0 0", textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.25)" }}>
            {t("auth.login.noAccount", "Don't have an account?")}{" "}
            <Link to="/create-tenant" style={{ color: "var(--op-accent)", fontWeight: 600, textDecoration: "none" }}>
              {t("auth.login.createOrganization", "Create organization")}
            </Link>
          </p>

          {/* Dev seed */}
          {IS_DEV && (
            <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 14, marginTop: 20, display: "flex", flexDirection: "column", gap: 8 }}>
              {seedMsg && (
                <div style={{
                  padding: "7px 10px", borderRadius: 6, fontSize: 11,
                  background: seedMsg.ok ? "rgba(34,197,94,0.07)" : "rgba(239,68,68,0.07)",
                  color: seedMsg.ok ? "var(--op-success-bg)" : "var(--op-danger-bg)",
                  border: `1px solid ${seedMsg.ok ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)"}` }}>
                  {seedMsg.text}
                </div>
              )}
              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={seeding}
                style={{
                  height: 34, borderRadius: 7,
                  border: "1px solid rgba(255,255,255,0.07)",
                  background: "rgba(255,255,255,0.02)",
                  color: "rgba(255,255,255,0.3)",
                  fontSize: 11, fontWeight: 600,
                  cursor: seeding ? "not-allowed" : "pointer",
                  fontFamily: "inherit" }}
              >
                {seeding ? t("auth.login.seeding", "Seeding…") : t("auth.login.seedDemo", "Seed demo data")}
              </button>
            </div>
          )}
        </div>
      </div>

      <style>{`
        input::placeholder { color: rgba(255,255,255,0.2) !important; }
        input { color-scheme: dark; }
      `}</style>
    </div>
  );
}

// ── Shared input style ────────────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 44,
  paddingLeft: 36,
  paddingRight: 14,
  borderRadius: 9,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "rgba(255,255,255,0.05)",
  color: "var(--op-badge-blue-bg)",
  fontSize: 13,
  fontFamily: "inherit",
  outline: "none",
  boxSizing: "border-box",
  transition: "border-color 0.15s, background 0.15s" };

function applyFocus(el: HTMLInputElement) {
  el.style.borderColor = "rgba(1,118,211,0.55)";
  el.style.background = "rgba(1,118,211,0.06)";
}
function removeFocus(el: HTMLInputElement) {
  el.style.borderColor = "rgba(255,255,255,0.08)";
  el.style.background = "rgba(255,255,255,0.05)";
}