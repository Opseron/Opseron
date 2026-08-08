import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api, { setToken } from "@shared/lib/apiClient";

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
  );
}

export default function AcceptInvite() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const token = searchParams.get("token") ?? "";

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName]   = useState("");
  const [password, setPassword]   = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass]   = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [success, setSuccess]     = useState(false);
  const [tokenValid, setTokenValid] = useState<boolean | null>(null);

  // Validate token on mount
  useEffect(() => {
    if (!token) { setTokenValid(false); return; }
    setTokenValid(true);
  }, [token]);

  // Password strength
  const passwordStrength = (() => {
    if (password.length === 0) return null;
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 1) return { label: "Weak", color: "var(--op-danger)", width: "25%" };
    if (score <= 2) return { label: "Fair", color: "var(--op-warning)", width: "50%" };
    if (score <= 3) return { label: "Good", color: "var(--op-info)", width: "75%" };
    return { label: "Strong", color: "var(--op-success)", width: "100%" };
  })();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) { setError("Invalid or missing invitation token."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setError(null);
    setLoading(true);
    try {
      const res = await api.post<{ accessToken: string; user: { tenantId: string } }>(
        "/api/invites/accept",
        { token, firstName: firstName.trim(), lastName: lastName.trim(), password },
      );
      // Store the access token so the session is active immediately
      setToken(res.data.accessToken);
      setSuccess(true);
      // Redirect to dashboard after a short delay
      setTimeout(() => {
        window.location.href = "/";
      }, 1800);
    } catch (err: unknown) {
      const res = (err as { response?: { data?: { error?: string; message?: string } } }).response;
      const code = res?.data?.error;
      if (code === "INVITE_EXPIRED") {
        setError("This invitation has expired or has already been used. Please ask your admin to send a new invite.");
      } else if (code === "EMAIL_ALREADY_EXISTS") {
        setError("An account with this email already exists. Please log in instead.");
      } else {
        setError(res?.data?.message ?? "Failed to accept invitation. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  // ── Invalid token state ───────────────────────────────────────────────────
  if (!token || tokenValid === false) {
    return (
      <div style={S.root}>
        <div style={S.card}>
          <div style={S.logoRow}>
            <img src="/Logo.png" alt="Opseron" style={{ height: 36, width: "auto", objectFit: "contain" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
          </div>
          <div style={{ textAlign: "center", padding: "2rem 0" }}>
            <div style={{
              width: 64, height: 64, borderRadius: "50%", background: "var(--op-danger-bg)",
              display: "flex", alignItems: "center", justifyContent: "center",
              margin: "0 auto 1.25rem" }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            </div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--op-brand-dk)", margin: "0 0 0.5rem" }}>
              Invalid invitation
            </h2>
            <p style={{ fontSize: "0.9375rem", color: "var(--op-gray-500)", margin: "0 0 1.5rem", lineHeight: 1.6 }}>
              This invitation link is invalid or missing. Please check your email for the correct link.
            </p>
            <button onClick={() => navigate("/login")} style={S.btn}>
              Go to login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Success state ─────────────────────────────────────────────────────────
  if (success) {
    return (
      <div style={S.root}>
        <div style={S.card}>
          <div style={S.logoRow}>
            <img src="/Logo.png" alt="Opseron" style={{ height: 36, width: "auto", objectFit: "contain" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
          </div>
          <div style={{ textAlign: "center", padding: "1.5rem 0" }}>
            <div style={{
              width: 64, height: 64, borderRadius: "50%",
              background: "linear-gradient(135deg, var(--op-badge-green), var(--op-chart-5))",
              display: "flex", alignItems: "center", justifyContent: "center",
              margin: "0 auto 1.25rem",
              boxShadow: "0 4px 16px rgba(34,197,94,0.3)",
              color: "#fff" }}>
              <CheckIcon />
            </div>
            <h2 style={{ fontSize: "1.375rem", fontWeight: 800, color: "var(--op-brand-dk)", margin: "0 0 0.5rem", letterSpacing: "-0.02em" }}>
              Account created!
            </h2>
            <p style={{ fontSize: "0.9375rem", color: "var(--op-gray-500)", margin: "0 0 0.5rem", lineHeight: 1.6 }}>
              Welcome, {firstName}! Your account is ready.
            </p>
            <p style={{ fontSize: "0.8125rem", color: "var(--op-gray-400)", margin: 0 }}>
              Redirecting you to the dashboard…
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Main form ─────────────────────────────────────────────────────────────
  return (
    <div style={S.root}>
      <div style={S.card}>
        {/* Logo */}
        <div style={S.logoRow}>
          <img src="/Logo.png" alt="Opseron" style={{ height: 36, width: "auto", objectFit: "contain" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
        </div>

        <div>
          <h1 style={S.title}>You&apos;ve been invited</h1>
          <p style={S.sub}>Create your account to join your team on Opseron.</p>
        </div>

        {error && (
          <div style={S.errorBox} role="alert">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
              <circle cx="8" cy="8" r="7" stroke="var(--op-danger)" strokeWidth="1.5"/>
              <path d="M8 5v3.5M8 10.5v.5" stroke="var(--op-danger)" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} style={S.form} noValidate>
          {/* Name row */}
          <div className="grid-2" style={S.nameRow}>
            <div style={S.field}>
              <label style={S.label} htmlFor="firstName">First name</label>
              <input
                id="firstName"
                style={S.input} type="text" value={firstName}
                onChange={e => setFirstName(e.target.value)}
                placeholder="Jane" required autoComplete="given-name"
              />
            </div>
            <div style={S.field}>
              <label style={S.label} htmlFor="lastName">Last name</label>
              <input
                id="lastName"
                style={S.input} type="text" value={lastName}
                onChange={e => setLastName(e.target.value)}
                placeholder="Smith" required autoComplete="family-name"
              />
            </div>
          </div>

          {/* Password */}
          <div style={S.field}>
            <label style={S.label} htmlFor="password">Password</label>
            <div style={{ position: "relative" }}>
              <input
                id="password"
                style={{ ...S.input, paddingRight: "2.75rem" }}
                type={showPass ? "text" : "password"} value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Min. 8 characters" required autoComplete="new-password"
              />
              <button
                type="button" onClick={() => setShowPass(v => !v)}
                style={S.eyeBtn} aria-label={showPass ? "Hide password" : "Show password"}
              >
                <EyeIcon open={showPass} />
              </button>
            </div>
            {/* Password strength bar */}
            {passwordStrength && (
              <div style={{ marginTop: "0.375rem" }}>
                <div style={{ height: 3, borderRadius: 2, background: "var(--op-gray-200)", overflow: "hidden" }}>
                  <div style={{
                    height: "100%", borderRadius: 2,
                    background: passwordStrength.color,
                    width: passwordStrength.width,
                    transition: "width 0.3s ease, background 0.3s ease" }} />
                </div>
                <span style={{ fontSize: "0.6875rem", color: passwordStrength.color, fontWeight: 600, marginTop: 2, display: "block" }}>
                  {passwordStrength.label}
                </span>
              </div>
            )}
          </div>

          {/* Confirm password */}
          <div style={S.field}>
            <label style={S.label} htmlFor="confirmPassword">Confirm password</label>
            <div style={{ position: "relative" }}>
              <input
                id="confirmPassword"
                style={{
                  ...S.input, paddingRight: "2.75rem",
                  borderColor: confirmPassword && confirmPassword !== password ? "var(--op-danger-bg)" : undefined }}
                type={showConfirm ? "text" : "password"} value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Repeat your password" required autoComplete="new-password"
              />
              <button
                type="button" onClick={() => setShowConfirm(v => !v)}
                style={S.eyeBtn} aria-label={showConfirm ? "Hide password" : "Show password"}
              >
                <EyeIcon open={showConfirm} />
              </button>
            </div>
            {confirmPassword && confirmPassword !== password && (
              <span style={{ fontSize: "0.6875rem", color: "var(--op-danger)", marginTop: 2, display: "block" }}>
                Passwords do not match
              </span>
            )}
          </div>

          <button
            type="submit"
            style={{
              ...S.btn,
              opacity: loading ? 0.6 : 1,
              cursor: loading ? "not-allowed" : "pointer",
              marginTop: "0.25rem" }}
            disabled={loading}
          >
            {loading ? (
              <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: "spin 0.8s linear infinite" }}>
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                </svg>
                Creating account…
              </span>
            ) : "Create account & join"}
          </button>
        </form>

        <p style={{ textAlign: "center", fontSize: "0.8125rem", color: "var(--op-gray-400)", margin: 0 }}>
          Already have an account?{" "}
          <a href="/login" style={{ color: "var(--op-accent)", fontWeight: 600, textDecoration: "none" }}>Sign in</a>
        </p>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  root: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "linear-gradient(135deg, var(--op-badge-blue-bg) 0%, var(--op-badge-blue-bg) 100%)",
    fontFamily: '"Inter","Salesforce Sans",system-ui,sans-serif',
    padding: "2rem 1rem" },
  card: {
    width: "100%",
    maxWidth: "30rem",
    background: "var(--op-white)",
    borderRadius: 20,
    boxShadow: "0 8px 40px rgba(1,118,211,0.10), 0 2px 8px rgba(0,0,0,0.06)",
    padding: "2.5rem 2.25rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.375rem" },
  logoRow: { display: "flex", alignItems: "center", gap: 10 },
  title: { fontSize: "1.75rem", fontWeight: 800, color: "var(--op-brand-dk)", margin: 0, letterSpacing: "-0.025em" },
  sub: { fontSize: "0.9375rem", color: "var(--op-gray-500)", margin: 0, marginTop: 4, lineHeight: 1.5 },
  errorBox: {
    display: "flex", alignItems: "flex-start", gap: "0.625rem",
    background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", borderRadius: 10,
    padding: "0.75rem 1rem", fontSize: "0.875rem", color: "var(--op-badge-red)", lineHeight: 1.5 },
  form: { display: "flex", flexDirection: "column", gap: "1rem" },
  nameRow: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.875rem" },
  field: { display: "flex", flexDirection: "column", gap: "0.375rem" },
  label: { fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-gray-700)" },
  input: {
    width: "100%", height: "2.875rem", padding: "0 0.875rem",
    borderRadius: 10, border: "1.5px solid var(--op-gray-200)",
    fontSize: "0.9375rem", color: "var(--op-gray-900)", background: "var(--op-gray-50)",
    outline: "none", boxSizing: "border-box" as const, fontFamily: "inherit",
    transition: "border-color 0.15s" },
  eyeBtn: {
    position: "absolute" as const, right: "0.875rem", top: "50%", transform: "translateY(-50%)",
    background: "none", border: "none", padding: 0, color: "var(--op-gray-400)", cursor: "pointer",
    display: "flex", alignItems: "center" },
  btn: {
    width: "100%", height: "3.125rem", borderRadius: 12, border: "none",
    background: "linear-gradient(135deg, var(--op-accent), var(--op-info))",
    color: "#fff", fontSize: "1rem", fontWeight: 700,
    letterSpacing: "0.01em", boxShadow: "0 4px 16px rgba(1,118,211,0.3)",
    fontFamily: "inherit", cursor: "pointer" } };