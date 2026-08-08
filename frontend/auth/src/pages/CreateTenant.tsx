import React, { useState } from "react";
import { Link } from "react-router-dom";
import api from "@shared/lib/apiClient";
import { subdomainAbsoluteUrl } from "@shared/lib/domain";
import { useAuth } from "@shared/contexts/AuthContext";
import { useTranslation } from "react-i18next";

function toSlug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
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

export default function CreateTenant() {
  const { t } = useTranslation();
  const { login } = useAuth();

  const [name, setName]                     = useState("");
  const [slug, setSlug]                     = useState("");
  const [slugEdited, setSlugEdited]         = useState(false);
  const [adminFirstName, setAdminFirstName] = useState("");
  const [adminLastName, setAdminLastName]   = useState("");
  const [adminEmail, setAdminEmail]         = useState("");
  const [adminPassword, setAdminPassword]   = useState("");
  const [showPass, setShowPass]             = useState(false);
  const [loading, setLoading]               = useState(false);
  const [error, setError]                   = useState<string | null>(null);
  const [slugStatus, setSlugStatus]         = useState<"idle" | "checking" | "available" | "taken">("idle");

  function handleName(e: React.ChangeEvent<HTMLInputElement>) {
    setName(e.target.value);
    if (!slugEdited) {
      const next = toSlug(e.target.value);
      setSlug(next);
      if (next) void checkSlug(next);
    }
  }

  async function checkSlug(nextSlug: string) {
    if (!nextSlug) { setSlugStatus("idle"); return; }
    setSlugStatus("checking");
    try {
      const res = await api.get(`/api/auth/tenants/available?slug=${encodeURIComponent(nextSlug)}`);
      setSlugStatus(res.data.available ? "available" : "taken");
    } catch {
      setSlugStatus("idle");
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanSlug = toSlug(slug);
    if (adminPassword.length < 8) { setError("Admin password must be at least 8 characters."); return; }
    setLoading(true);
    try {
      await api.post("/api/auth/tenants", {
        name: name.trim(),
        slug: cleanSlug,
        adminEmail: adminEmail.trim().toLowerCase(),
        adminPassword,
        adminFirstName: adminFirstName.trim(),
        adminLastName: adminLastName.trim() });
      const onboardingUrl = encodeURIComponent(subdomainAbsoluteUrl("app", "/onboarding"));
      await login(adminEmail.trim().toLowerCase(), adminPassword, cleanSlug, onboardingUrl);
    } catch (err: unknown) {
      const res = (err as { response?: { status?: number; data?: { error?: string; message?: string } } }).response;
      if (res?.status === 409) setError("Organization slug already in use.");
      else setError(res?.data?.message ?? res?.data?.error ?? "Unable to create workspace");
    } finally {
      setLoading(false);
    }
  }

  const slugColor =
    slugStatus === "available" ? "var(--op-success)" :
    slugStatus === "taken"     ? "var(--op-danger)" :
    slugStatus === "checking"  ? "var(--op-gray-400)" : "rgba(255,255,255,0.25)";

  const slugHint =
    slugStatus === "checking"  ? "Checking…" :
    slugStatus === "available" ? "Available" :
    slugStatus === "taken"     ? "Already taken" :
    slug ? `app.opseron.com/${slug}` : null;

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "'Inter', -apple-system, system-ui, sans-serif",
      position: "relative",
      overflow: "hidden",
      padding: "1.5rem" }}>
      {/* ── Full-page background ── */}
      <div style={{
        position: "absolute", inset: 0,
        backgroundImage: "url('/Auth/Auth-main.avif')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat" }} />
      <div style={{
        position: "absolute", inset: 0,
        background: "linear-gradient(160deg, rgba(2,8,24,0.6) 0%, rgba(1,22,60,0.5) 50%, rgba(2,8,24,0.65) 100%)" }} />

      {/* ── Card ── */}
      <div style={{
        position: "relative",
        zIndex: 10,
        width: "100%",
        maxWidth: 560,
        borderRadius: 20,
        overflow: "hidden",
        boxShadow: "0 32px 80px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06)" }}>

        {/* ── Card top: illustration ── */}
        <div style={{
          height: 160,
          backgroundImage: "url('/Auth/Auth.avif')",
          backgroundSize: "cover",
          backgroundPosition: "center 30%",
          position: "relative" }}>
          <div style={{
            position: "absolute", bottom: 0, left: 0, right: 0, height: 70,
            background: "linear-gradient(to bottom, transparent, var(--op-brand-dk))" }} />
          {/* Logo */}
          <div style={{ position: "absolute", top: 18, left: 20 }}>
            <img
              src="/Logo.png"
              alt="Opseron"
              style={{ height: 26, width: "auto", objectFit: "contain", filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.5))" }}
            />
          </div>
          {/* Back to login */}
          <div style={{ position: "absolute", top: 18, right: 20 }}>
            <Link to="/login" style={{
              fontSize: 12, color: "rgba(255,255,255,0.6)", fontWeight: 600,
              textDecoration: "none", display: "flex", alignItems: "center", gap: 5,
              background: "rgba(0,0,0,0.3)", borderRadius: 20, padding: "4px 12px",
              backdropFilter: "blur(8px)" }}>
              ← {t("auth.signIn", "Sign in")}
            </Link>
          </div>
        </div>

        {/* ── Card body: form ── */}
        <div style={{
          background: "var(--op-brand-dk)",
          padding: "24px 28px 28px" }}>

          {/* Title */}
          <div style={{ marginBottom: 22 }}>
            <h2 style={{
              margin: "0 0 5px",
              fontSize: 19,
              fontWeight: 800,
              color: "var(--op-badge-blue-bg)",
              letterSpacing: "-0.02em" }}>
              {t("auth.createOrganization", "Create your organization")}
            </h2>
            <p style={{ margin: 0, fontSize: 12, color: "rgba(255,255,255,0.28)" }}>
              {t("auth.setupWorkspace", "Set up your workspace and get started in minutes")}
            </p>
          </div>

          {/* Error */}
          {error && (
            <div style={{
              display: "flex", alignItems: "flex-start", gap: 8,
              background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)",
              borderRadius: 8, padding: "10px 12px",
              fontSize: 12, color: "var(--op-danger-bg)", lineHeight: 1.5, marginBottom: 18 }}>
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="8" cy="8" r="7" stroke="var(--op-danger)" strokeWidth="1.5"/>
                <path d="M8 5v3.5M8 10.5v.5" stroke="var(--op-danger)" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              {error}
            </div>
          )}

          <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 0 }}>

            {/* ── Section: Organization ── */}
            <div style={sectionLabelStyle}>
              <span style={sectionDotStyle} />
              {t("auth.organization", "Organization")}
            </div>

            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              {/* Org name */}
              <div style={{ position: "relative" }}>
                <FieldIcon>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                    <polyline points="9 22 9 12 15 12 15 22"/>
                  </svg>
                </FieldIcon>
                <input
                  style={inputStyle}
                  type="text"
                  value={name}
                  onChange={handleName}
                  placeholder={t("auth.organizationName", "Organization name")}
                  required
                  autoComplete="organization"
                  onFocus={e => applyFocus(e.target as HTMLInputElement)}
                  onBlur={e => removeFocus(e.target as HTMLInputElement)}
                />
              </div>

              {/* Slug */}
              <div>
                <div style={{ position: "relative" }}>
                  <FieldIcon>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                    </svg>
                  </FieldIcon>
                  <input
                    style={{
                      ...inputStyle,
                      borderColor: slugStatus === "taken" ? "rgba(239,68,68,0.5)" : slugStatus === "available" ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.08)" }}
                    type="text"
                    value={slug}
                    onChange={e => {
                      const next = toSlug(e.target.value);
                      setSlugEdited(true);
                      setSlug(next);
                      void checkSlug(next);
                    }}
                    placeholder={t("auth.organizationPlaceholder", "org-slug")}
                    required
                    onFocus={e => applyFocus(e.target as HTMLInputElement)}
                    onBlur={e => removeFocus(e.target as HTMLInputElement)}
                  />
                </div>
                {slugHint && (
                  <span style={{ fontSize: 10, color: slugColor, marginTop: 3, display: "block", paddingLeft: 2 }}>
                    {slugHint}
                  </span>
                )}
              </div>
            </div>

            {/* ── Section: Admin account ── */}
            <div style={{ ...sectionLabelStyle, marginTop: 8 }}>
              <span style={sectionDotStyle} />
              {t("auth.adminAccount", "Admin account")}
            </div>

            {/* First + Last name */}
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div style={{ position: "relative" }}>
                <FieldIcon>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                    <circle cx="12" cy="7" r="4"/>
                  </svg>
                </FieldIcon>
                <input
                  style={inputStyle}
                  type="text"
                  value={adminFirstName}
                  onChange={e => setAdminFirstName(e.target.value)}
                  placeholder={t("auth.firstName", "First name")}
                  required
                  autoComplete="given-name"
                  onFocus={e => applyFocus(e.target as HTMLInputElement)}
                  onBlur={e => removeFocus(e.target as HTMLInputElement)}
                />
              </div>
              <div style={{ position: "relative" }}>
                <FieldIcon>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                    <circle cx="12" cy="7" r="4"/>
                  </svg>
                </FieldIcon>
                <input
                  style={inputStyle}
                  type="text"
                  value={adminLastName}
                  onChange={e => setAdminLastName(e.target.value)}
                  placeholder={t("auth.lastName", "Last name")}
                  required
                  autoComplete="family-name"
                  onFocus={e => applyFocus(e.target as HTMLInputElement)}
                  onBlur={e => removeFocus(e.target as HTMLInputElement)}
                />
              </div>
            </div>

            {/* Email */}
            <div style={{ position: "relative", marginBottom: 10 }}>
              <FieldIcon>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                  <polyline points="22,6 12,13 2,6"/>
                </svg>
              </FieldIcon>
              <input
                style={inputStyle}
                type="email"
                value={adminEmail}
                onChange={e => setAdminEmail(e.target.value)}
                placeholder={t("auth.emailPlaceholder", "Admin email address")}
                required
                autoComplete="email"
                onFocus={e => applyFocus(e.target as HTMLInputElement)}
                onBlur={e => removeFocus(e.target as HTMLInputElement)}
              />
            </div>

            {/* Password */}
            <div style={{ position: "relative", marginBottom: 20 }}>
              <FieldIcon>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </FieldIcon>
              <input
                style={{ ...inputStyle, paddingRight: 44 }}
                type={showPass ? "text" : "password"}
                value={adminPassword}
                onChange={e => setAdminPassword(e.target.value)}
                placeholder={t("auth.passwordMinLength", "Password (min. 8 characters)")}
                required
                autoComplete="new-password"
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

            {/* Submit */}
            <button
              type="submit"
              disabled={loading || slugStatus === "taken"}
              style={{
                height: 46,
                borderRadius: 10,
                border: "none",
                background: loading || slugStatus === "taken"
                  ? "rgba(1,118,211,0.35)"
                  : "linear-gradient(135deg, var(--op-accent) 0%, var(--op-info) 100%)",
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                cursor: loading || slugStatus === "taken" ? "not-allowed" : "pointer",
                fontFamily: "inherit",
                letterSpacing: "0.01em",
                transition: "all 0.2s",
                boxShadow: loading || slugStatus === "taken" ? "none" : "0 4px 20px rgba(1,118,211,0.35)" }}
            >
              {loading ? t("auth.seeding", "Creating workspace…") : t("auth.createOrganization", "Create workspace →")}
            </button>
          </form>

          {/* Sign in link */}
          <p style={{ margin: "18px 0 0", textAlign: "center", fontSize: 12, color: "rgba(255,255,255,0.22)" }}>
            {t("auth.alreadyHaveAccount", "Already have an account?")}{" "}
            <Link to="/login" style={{ color: "var(--op-accent)", fontWeight: 600, textDecoration: "none" }}>
              {t("auth.signIn", "Sign in")}
            </Link>
          </p>
        </div>
      </div>

      <style>{`
        input::placeholder { color: rgba(255,255,255,0.2) !important; }
        input { color-scheme: dark; }
      `}</style>
    </div>
  );
}

// ── Shared styles ─────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 42,
  paddingLeft: 34,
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

const sectionLabelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 7,
  fontSize: 10,
  fontWeight: 700,
  color: "rgba(255,255,255,0.3)",
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  marginBottom: 10 };

const sectionDotStyle: React.CSSProperties = {
  width: 5,
  height: 5,
  borderRadius: "50%",
  background: "var(--op-accent)",
  flexShrink: 0 };

function FieldIcon({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      position: "absolute",
      left: 11,
      top: "50%",
      transform: "translateY(-50%)",
      color: "rgba(255,255,255,0.22)",
      pointerEvents: "none",
      display: "flex",
      alignItems: "center" }}>
      {children}
    </div>
  );
}

function applyFocus(el: HTMLInputElement) {
  el.style.borderColor = "rgba(1,118,211,0.55)";
  el.style.background = "rgba(1,118,211,0.06)";
}
function removeFocus(el: HTMLInputElement) {
  el.style.borderColor = "rgba(255,255,255,0.08)";
  el.style.background = "rgba(255,255,255,0.05)";
}