import React, { useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { authUrl, isAuthPublicPath } from "../lib/domain";

function isLoginPage(): boolean {
  if (typeof window === "undefined") return false;
  return isAuthPublicPath(window.location.pathname);
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user && !isLoginPage()) {
      const returnTo = encodeURIComponent(window.location.href);
      window.location.replace(authUrl(`/login?returnTo=${returnTo}`));
    }
  }, [loading, user]);

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh" }}>
        <div className="op-spinner" />
      </div>
    );
  }
  if (!user) return null; // redirect in progress via useEffect
  return <>{children}</>;
}
