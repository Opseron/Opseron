import React, { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "@shared/lib/apiClient";

function getStrength(pw: string): number {
  if (pw.length < 8) return 0;
  let s = 1;
  if (/[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}
const STRENGTH = [
  { label: "Too short", color: "var(--op-danger)" },
  { label: "Weak",      color: "var(--op-chart-2)" },
  { label: "Fair",      color: "var(--op-warning)" },
  { label: "Good",      color: "var(--op-success)" },
  { label: "Strong",    color: "var(--op-badge-green)" },
];

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function Register() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const inviteToken  = searchParams.get("inviteToken");
  const presetTenant = searchParams.get("tenantSlug") ?? "";

  const [form, setForm] = useState({
    firstName: "", lastName: "", email: "",
    password: "", confirmPassword: "", tenantSlug: presetTenant });
  const [showPass, setShowPass]       = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [success, setSuccess]         = useState<string | null>(null);

  const set = (field: string) => (v: string) => setForm(f => ({ ...f, [field]: v }));
  const strength = useMemo(() => getStrength(form.password), [form.password]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setSuccess(null);
    if (form.password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (form.password !== form.confirmPassword) { setError("Passwords do not match."); return; }
    setLoading(true);
    try {
      await api.post("/api/auth/register", {
        firstName: form.firstName.trim(), lastName: form.lastName.trim(),
        email: form.email.trim().toLowerCase(), password: form.password,
        tenantSlug: form.tenantSlug.trim().toLowerCase(),
        ...(inviteToken ? { inviteToken } : {}) });
      setSuccess("Account created! Redirecting…");
      setTimeout(() => navigate("/login", { replace: true }), 1200);
    } catch (err: unknown) {
      const res = (err as { response?: { status?: number; data?: { error?: string; message?: string } } }).response;
      if (res?.status === 409) setError("Email already registered in this organization.");
      else if (res?.status === 404) setError("Organization not found.");
      else setError(res?.data?.error ?? res?.data?.message ?? "Registration failed.");
    } finally { setLoading(false); }
  }

  const inputStyle: React.CSSProperties = {
    width: "100%",
    height: 46,
    padding: "0 14px",
    borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.12)",
    background: "rgba(255,255,255,0.06)",
    color: "#fff",
    fontSize: 14,
    fontFamily: "inherit",
    outline: "none",
    boxSizing: "border-box",
    transition: "border-color 0.15s" };

  const labelStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    color: "rgba(255,255,255,0.5)",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    marginBottom: 6,
    display: "block" };

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      fontFamily: "'Inter', system-ui, sans-serif",
      background: "var(--op-brand-dk)" }}>

      {/* ── LEFT PANEL ── */}
      <div style={{
        width: "45%",
        minHeight: "100vh",
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "3.5rem 4rem" }}>
        <div style={{
          position: "absolute", inset: 0,
          background: "linear-gradient(135deg, var(--op-brand-dk) 0%, var(--op-brand) 40%, var(--op-brand) 100%)" }} />
        <div style={{
          position: "absolute", top: -180, right: -180,
          width: 560, height: 560, borderRadius: "50%",
          border: "1px solid rgba(1,118,211,0.15)",
          pointerEvents: "none" }} />
        <div style={{
          position: "absolute", top: -100, right: -100,
          width: 380, height: 380, borderRadius: "50%",
          border: "1px solid rgba(1,118,211,0.1)",
          pointerEvents: "none" }} />
        <div style={{
          position: "absolute", bottom: -120, left: -80,
          width: 400, height: 400, borderRadius: "50%",
          border: "1px solid rgba(255,255,255,0.04)",
          pointerEvents: "none" }} />
        <div style={{
          position: "absolute", top: "30%", left: "10%",
          width: 500, height: 400,
          background: "radial-gradient(ellipse, rgba(1,118,211,0.07) 0%, transparent 65%)",
          pointerEvents: "none" }} />

        {/* Logo */}
        <div style={{ position: "relative", zIndex: 1 }}>
          <img src="/Logo.png" alt="Opseron" style={{ height: 34, width: "auto", objectFit: "contain", objectPosition: "left" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
        </div>

        {/* Copy */}
        <div style={{ position: "relative", zIndex: 1 }}>
          <p style={{
            margin: "0 0 16px",
            fontSize: 13, fontWeight: 600,
            color: "var(--op-accent)", letterSpacing: "0.12em", textTransform: "uppercase" }}>
            Get started free
          </p>
          <h1 style={{
            margin: "0 0 20px",
            fontSize: 40, fontWeight: 800,
            color: "#fff", letterSpacing: "-0.03em", lineHeight: 1.1 }}>
            Set up your<br />
            organization<br />
            <span style={{
              background: "linear-gradient(90deg, var(--op-accent), var(--op-accent))",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text" }}>
              in minutes.
            </span>
          </h1>
          <p style={{
            margin: "0 0 40px",
            fontSize: 15, color: "rgba(255,255,255,0.4)", lineHeight: 1.7, maxWidth: 340 }}>
            No credit card required. Full access from day one.
            Invite your team and start collaborating immediately.
          </p>

          {/* Steps */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {[
              { n: "01", title: "Create your account", desc: "Fill in your details and set a secure password" },
              { n: "02", title: "Connect your organization", desc: "Enter your organization slug to join your team" },
              { n: "03", title: "Start working", desc: "Access your full workspace immediately" },
            ].map(step => (
              <div key={step.n} style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
                <div style={{
                  width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                  background: "rgba(1,118,211,0.12)",
                  border: "1px solid rgba(1,118,211,0.25)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 11, fontWeight: 800, color: "var(--op-accent)", letterSpacing: "0.04em" }}>
                  {step.n}
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.85)", marginBottom: 3 }}>
                    {step.title}
                  </div>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.35)", lineHeight: 1.5 }}>
                    {step.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p style={{ position: "relative", zIndex: 1, margin: 0, fontSize: 12, color: "rgba(255,255,255,0.18)" }}>
          © {new Date().getFullYear()} Opseron · AGPL-3.0 open source
        </p>
      </div>

      {/* ── RIGHT PANEL ── */}
      <div style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "3rem 2.5rem",
        background: "var(--op-brand-dk)",
        borderLeft: "1px solid rgba(255,255,255,0.06)",
        overflowY: "auto" }}>
        <div style={{ width: "100%", maxWidth: 400 }}>

          {/* Heading */}
          <div style={{ marginBottom: 28 }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800, color: "#fff", letterSpacing: "-0.02em" }}>
              Create your account
            </h2>
            <p style={{ margin: 0, fontSize: 14, color: "rgba(255,255,255,0.35)" }}>
              Already have one?{" "}
              <Link to="/login" style={{ color: "var(--op-accent)", fontWeight: 600, textDecoration: "none" }}>
                Sign in
              </Link>
            </p>
          </div>

          {/* Alerts */}
          {error && (
            <div style={{
              display: "flex", alignItems: "flex-start", gap: 10,
              background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)",
              borderRadius: 8, padding: "11px 14px",
              fontSize: 13, color: "var(--op-danger-bg)", lineHeight: 1.5, marginBottom: 20 }}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="8" cy="8" r="7" stroke="var(--op-danger)" strokeWidth="1.5" />
                <path d="M8 5v3.5M8 10.5v.5" stroke="var(--op-danger)" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              {error}
            </div>
          )}
          {success && (
            <div style={{
              display: "flex", alignItems: "center", gap: 10,
              background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.2)",
              borderRadius: 8, padding: "11px 14px",
              fontSize: 13, color: "var(--op-success-bg)", marginBottom: 20 }}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <circle cx="8" cy="8" r="7" stroke="var(--op-success)" strokeWidth="1.5" />
                <path d="M5 8l2 2 4-4" stroke="var(--op-success)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {success}
            </div>
          )}

          {/* Form */}
          <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>

            {/* Name row */}
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>First name</label>
                <input
                  type="text" name="firstName" autoComplete="given-name"
                  value={form.firstName} onChange={e => set("firstName")(e.target.value)}
                  placeholder="Jane" required style={inputStyle}
                  onFocus={e => (e.target.style.borderColor = "var(--op-accent)")}
                  onBlur={e => (e.target.style.borderColor = "rgba(255,255,255,0.12)")}
                />
              </div>
              <div>
                <label style={labelStyle}>Last name</label>
                <input
                  type="text" name="lastName" autoComplete="family-name"
                  value={form.lastName} onChange={e => set("lastName")(e.target.value)}
                  placeholder="Smith" required style={inputStyle}
                  onFocus={e => (e.target.style.borderColor = "var(--op-accent)")}
                  onBlur={e => (e.target.style.borderColor = "rgba(255,255,255,0.12)")}
                />
              </div>
            </div>

            {/* Org slug */}
            <div>
              <label style={labelStyle}>Organization slug</label>
              <input
                type="text" name="opseron-org" autoComplete="off"
                value={form.tenantSlug} onChange={e => set("tenantSlug")(e.target.value)}
                placeholder="acme-corp" required
                disabled={!!(inviteToken || presetTenant)}
                style={{
                  ...inputStyle,
                  opacity: (inviteToken || presetTenant) ? 0.5 : 1,
                  cursor: (inviteToken || presetTenant) ? "not-allowed" : "text" }}
                onFocus={e => (e.target.style.borderColor = "var(--op-accent)")}
                onBlur={e => (e.target.style.borderColor = "rgba(255,255,255,0.12)")}
              />
            </div>

            {/* Email */}
            <div>
              <label style={labelStyle}>Email address</label>
              <input
                type="email" name="email" autoComplete="email"
                value={form.email} onChange={e => set("email")(e.target.value)}
                placeholder="you@company.com" required style={inputStyle}
                onFocus={e => (e.target.style.borderColor = "var(--op-accent)")}
                onBlur={e => (e.target.style.borderColor = "rgba(255,255,255,0.12)")}
              />
            </div>

            {/* Password */}
            <div>
              <label style={labelStyle}>Password</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPass ? "text" : "password"} name="password" autoComplete="new-password"
                  value={form.password} onChange={e => set("password")(e.target.value)}
                  placeholder="Min. 8 characters" required
                  style={{ ...inputStyle, paddingRight: 44 }}
                  onFocus={e => (e.target.style.borderColor = "var(--op-accent)")}
                  onBlur={e => (e.target.style.borderColor = "rgba(255,255,255,0.12)")}
                />
                <button type="button" onClick={() => setShowPass(v => !v)}
                  style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", padding: 0, color: "rgba(255,255,255,0.3)", cursor: "pointer", display: "flex" }}>
                  <EyeIcon open={showPass} />
                </button>
              </div>
              {form.password && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} style={{
                        flex: 1, height: 3, borderRadius: 999,
                        background: i <= strength ? STRENGTH[strength].color : "rgba(255,255,255,0.08)",
                        transition: "background 0.2s" }} />
                    ))}
                  </div>
                  <span style={{ fontSize: 11, color: STRENGTH[strength].color, fontWeight: 600 }}>
                    {STRENGTH[strength].label}
                  </span>
                </div>
              )}
            </div>

            {/* Confirm password */}
            <div>
              <label style={labelStyle}>Confirm password</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showConfirm ? "text" : "password"} name="confirmPassword" autoComplete="new-password"
                  value={form.confirmPassword} onChange={e => set("confirmPassword")(e.target.value)}
                  placeholder="Repeat password" required
                  style={{ ...inputStyle, paddingRight: 44 }}
                  onFocus={e => (e.target.style.borderColor = "var(--op-accent)")}
                  onBlur={e => (e.target.style.borderColor = "rgba(255,255,255,0.12)")}
                />
                <button type="button" onClick={() => setShowConfirm(v => !v)}
                  style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", padding: 0, color: "rgba(255,255,255,0.3)", cursor: "pointer", display: "flex" }}>
                  <EyeIcon open={showConfirm} />
                </button>
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              style={{
                height: 48, borderRadius: 8, border: "none",
                background: loading ? "rgba(1,118,211,0.4)" : "var(--op-accent)",
                color: "#fff", fontSize: 15, fontWeight: 700,
                cursor: loading ? "not-allowed" : "pointer",
                fontFamily: "inherit", letterSpacing: "-0.01em",
                marginTop: 4, transition: "background 0.15s, box-shadow 0.15s",
                boxShadow: loading ? "none" : "0 0 24px rgba(1,118,211,0.3)" }}
            >
              {loading ? "Creating account…" : "Create account →"}
            </button>
          </form>

          <p style={{ margin: "20px 0 0", textAlign: "center", fontSize: 12, color: "rgba(255,255,255,0.18)" }}>
            © {new Date().getFullYear()} Opseron · AGPL-3.0 open source
          </p>
        </div>
      </div>
    </div>
  );
}