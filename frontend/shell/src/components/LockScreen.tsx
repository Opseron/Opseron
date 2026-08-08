import React from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@shared/contexts/AuthContext";
import api from "@shared/lib/apiClient";
import { Check } from "lucide-react";

type Props = {
  isLocked: boolean;
  unlock: (pin: string) => Promise<boolean>;
  forceUnlock: () => void;
};

const NUMBERS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "⌫"]];

export function LockScreen({ isLocked, unlock, forceUnlock }: Props) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const [pin, setPin] = React.useState("");
  const [failedAttempts, setFailedAttempts] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [showFullLogin, setShowFullLogin] = React.useState(false);
  const [showForgotPin, setShowForgotPin] = React.useState(false);
  const [forgotPinError, setForgotPinError] = React.useState<string | null>(null);
  const [password, setPassword] = React.useState("");
  const [now, setNow] = React.useState(new Date());
  const [noPinConfigured, setNoPinConfigured] = React.useState(false);
  const [forgotPinSent, setForgotPinSent] = React.useState(false);
  const [forgotPinSubmitting, setForgotPinSubmitting] = React.useState(false);

  const handleUnlock = React.useCallback(async () => {
    if (!pin) return;
    const ok = await unlock(pin);
    if (ok) {
      setFailedAttempts(0); setPin(""); setShowFullLogin(false); setShowForgotPin(false); setError(null);
      return;
    }
    const next = failedAttempts + 1;
    setFailedAttempts(next);
    if (next >= 3) {
      setShowFullLogin(true); setShowForgotPin(false); setError(null);
    } else {
      setError(t("lockScreen.failedAttempt", { attemptsRemaining: 3 - next }));
    }
  }, [pin, unlock, failedAttempts, t]);

  const handleFullLogin = React.useCallback(async () => {
    if (!user) return;
    try {
      await api.post("/api/auth/login", {
        email: user.email ?? "",
        password,
        tenantSlug: (user as { tenantSlug?: string }).tenantSlug ?? user.tenantId ?? "" });
      forceUnlock();
      setFailedAttempts(0); setShowFullLogin(false); setPin(""); setPassword(""); setError(null);
    } catch {
      setError(t("lockScreen.fullLoginFailed"));
    }
  }, [password, user, forceUnlock, t]);

  React.useEffect(() => {
    if (!isLocked) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [isLocked]);

  React.useEffect(() => {
    if (!isLocked) {
      setPin(""); setPassword(""); setError(null);
      setShowFullLogin(false); setShowForgotPin(false);
      setFailedAttempts(0); setNoPinConfigured(false);
      setForgotPinError(null);
    }
  }, [isLocked]);

  React.useEffect(() => {
    if (!isLocked) return;
    void api.get("/api/users/me/preferences")
      .then((r) => {
        const pinSet = Boolean(r.data?.lockScreen?.pinSet);
        if (!pinSet) { setNoPinConfigured(true); setShowFullLogin(true); }
      })
      .catch(() => undefined);
  }, [isLocked]);

  React.useEffect(() => {
    if (!isLocked || !showFullLogin) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Enter") handleFullLogin();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isLocked, showFullLogin, handleFullLogin]);

  React.useEffect(() => {
    if (!isLocked || showFullLogin || showForgotPin) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Enter") handleUnlock();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isLocked, showFullLogin, showForgotPin, handleUnlock]);

  if (!isLocked || !user) return null;

  const initials = `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase();

  const handleForgotPin = async () => {
    setForgotPinError(null);
    setForgotPinSubmitting(true);
    try {
      await api.post("/api/auth/lock-screen/forgot-pin", { userId: user.id, tenantId: user.tenantId });
      setForgotPinSent(true);
    } catch {
      setForgotPinError(t("lockScreen.forgotPinFailed"));
    } finally {
      setForgotPinSubmitting(false);
    }
  };

  const handlePinKey = (key: string) => {
    if (key === "⌫") {
      setPin(p => p.slice(0, -1));
    } else if (pin.length < 6) {
      setPin(p => p + key);
    }
  };

  const nowH = now.getHours().toString().padStart(2, "0");
  const nowM = now.getMinutes().toString().padStart(2, "0");

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 9999,
      background: "#000",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    }}>
      {/* Background image with overlay */}
      <div style={{
        position: "absolute", inset: 0,
        backgroundImage: "url('/lock-screen/lock-screen.jpg')",
        backgroundSize: "cover", backgroundPosition: "center",
        opacity: 0.5,
      }} />
      <div style={{
        position: "absolute", inset: 0,
        background: "linear-gradient(180deg, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.7) 100%)",
      }} />

      {/* Content */}
      <div style={{ position: "relative", zIndex: 1, textAlign: "center", color: "#fff", width: "100%", maxWidth: 400, padding: 24 }}>

        {showForgotPin ? (
          /* ── Forgot PIN view ── */
          <div style={{ background: "rgba(255,255,255,0.1)", backdropFilter: "blur(20px)", borderRadius: 16, padding: 32 }}>
            {forgotPinSent ? (
              <>
                <div style={{ marginBottom: 16 }}><Check size={48} strokeWidth={1.5} /></div>
                <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t("lockScreen.forgotPinTitle")}</div>
                <div style={{ fontSize: 14, opacity: 0.7, marginBottom: 24, lineHeight: 1.5 }}>{t("lockScreen.forgotPinSent")}</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t("lockScreen.forgotPinTitle")}</div>
                <div style={{ fontSize: 14, opacity: 0.7, marginBottom: 24, lineHeight: 1.5 }}>{t("lockScreen.forgotPinMessage")}</div>
                <button
                  onClick={handleForgotPin}
                  disabled={forgotPinSubmitting}
                  style={{
                    width: "100%", padding: "14px 0", borderRadius: 12, border: "none",
                    background: "rgba(255,255,255,0.2)", color: "#fff", fontSize: 16, fontWeight: 600,
                    cursor: forgotPinSubmitting ? "default" : "pointer", opacity: forgotPinSubmitting ? 0.5 : 1,
                    marginBottom: 12,
                  }}
                >
                  {forgotPinSubmitting ? t("actions.sending") : t("lockScreen.forgotPinSubmit")}
                </button>
              </>
            )}
            {forgotPinError && <div style={{ color: "var(--op-danger, #ff6b6b)", fontSize: 13, marginBottom: 12 }}>{forgotPinError}</div>}
            <button
              onClick={() => { setShowForgotPin(false); setForgotPinSent(false); setForgotPinError(null); }}
              style={{ background: "none", border: "none", color: "rgba(255,255,255,0.6)", cursor: "pointer", fontSize: 14 }}
            >
              {t("lockScreen.backToPin")}
            </button>
          </div>
        ) : showFullLogin ? (
          /* ── Full login view ── */
          <div style={{ background: "rgba(255,255,255,0.1)", backdropFilter: "blur(20px)", borderRadius: 16, padding: 32 }}>
            {noPinConfigured && (
              <div style={{ fontSize: 14, color: "var(--op-warning, #ffd93d)", marginBottom: 16 }}>
                {t("lockScreen.noPinConfigured")}
              </div>
            )}
            <div style={{ fontSize: 14, opacity: 0.7, marginBottom: 24 }}>{t("lockScreen.fullLoginPrompt")}</div>
            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>{user.email}</div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoFocus
              style={{
                width: "100%", padding: "14px 16px", borderRadius: 12, border: "none",
                background: "rgba(255,255,255,0.15)", color: "#fff", fontSize: 16,
                outline: "none", boxSizing: "border-box", marginBottom: 12,
              }}
            />
            <button
              onClick={handleFullLogin}
              style={{
                width: "100%", padding: "14px 0", borderRadius: 12, border: "none",
                background: "#fff", color: "#000", fontSize: 16, fontWeight: 600, cursor: "pointer",
              }}
            >
              {t("lockScreen.unlockButton")}
            </button>
            <button
              onClick={() => { setShowFullLogin(false); setShowForgotPin(false); }}
              style={{ background: "none", border: "none", color: "rgba(255,255,255,0.6)", cursor: "pointer", fontSize: 14, marginTop: 12 }}
            >
              {t("lockScreen.backToPin")}
            </button>
          </div>
        ) : (
          /* ── PIN unlock view ── */
          <>
            {/* Clock */}
            <div style={{ fontSize: 96, fontWeight: 200, letterSpacing: -2, lineHeight: 1, marginBottom: 4 }}>
              {nowH}:{nowM}
            </div>
            <div style={{ fontSize: 18, opacity: 0.7, marginBottom: 40 }}>
              {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            </div>

            {/* User */}
            <div style={{
              width: 80, height: 80, borderRadius: "50%", margin: "0 auto 12px",
              background: "linear-gradient(135deg, var(--op-chart-1, #667eea) 0%, var(--op-chart-3, #764ba2) 100%)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 28, fontWeight: 700, color: "#fff",
            }}>
              {initials}
            </div>
            <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 4 }}>
              {user.firstName} {user.lastName}
            </div>
            <div style={{ fontSize: 14, opacity: 0.5, marginBottom: 32 }}>
              {t("lockScreen.pinPlaceholder")}
            </div>

            {/* PIN dots */}
            <div style={{ display: "flex", gap: 12, justifyContent: "center", marginBottom: 32 }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} style={{
                  width: 14, height: 14, borderRadius: "50%",
                  background: pin.length > i ? "#fff" : "rgba(255,255,255,0.25)",
                  transition: "background 0.15s",
                }} />
              ))}
            </div>

            {error && <div style={{ color: "var(--op-danger, #ff6b6b)", fontSize: 13, marginBottom: 16 }}>{error}</div>}

            {/* Numpad */}
            <div style={{ maxWidth: 260, margin: "0 auto" }}>
              {NUMBERS.map((row, ri) => (
                <div key={ri} style={{ display: "flex", gap: 12, marginBottom: 12, justifyContent: "center" }}>
                  {row.map((key) =>
                    key === "" ? <div key="empty" style={{ width: 72, height: 72 }} /> : (
                      <button
                        key={key}
                        onClick={() => handlePinKey(key)}
                        disabled={key !== "⌫" && pin.length >= 6}
                        style={{
                          width: 72, height: 72, borderRadius: "50%", border: "none",
                          background: key === "⌫" ? "transparent" : "rgba(255,255,255,0.12)",
                          color: "#fff", fontSize: key === "⌫" ? 20 : 28, fontWeight: 300,
                          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                          transition: "background 0.15s",
                          opacity: key !== "⌫" && pin.length >= 6 ? 0.3 : 1,
                        }}
                        onMouseDown={(e) => {
                          if (key !== "⌫") {
                            (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.25)";
                          }
                        }}
                        onMouseUp={(e) => {
                          if (key !== "⌫") {
                            (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.12)";
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (key !== "⌫") {
                            (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.12)";
                          }
                        }}
                      >
                        {key}
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>

            {/* Forgot PIN + Sign out */}
            <div style={{ display: "flex", justifyContent: "center", gap: 24, marginTop: 8 }}>
              <button
                onClick={() => setShowForgotPin(true)}
                style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 14 }}
              >
                {t("lockScreen.forgotPin")}
              </button>
              <button
                onClick={() => { forceUnlock(); logout(); }}
                style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 14 }}
              >
                {t("lockScreen.signOutLink")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
