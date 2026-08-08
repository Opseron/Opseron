import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useAuth } from "@shared/contexts/AuthContext";
import api from "@shared/lib/apiClient";

export type UIComplexityMode = "standard" | "advanced";

interface UIComplexityContextValue {
  mode: UIComplexityMode;
  setMode: (mode: UIComplexityMode) => void;
  isAdvanced: boolean;
}

const UIComplexityContext = createContext<UIComplexityContextValue>({
  mode: "standard",
  setMode: () => {},
  isAdvanced: false });

export function UIComplexityProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [mode, setModeState] = useState<UIComplexityMode>(() => {
    return (localStorage.getItem("uiComplexityMode") as UIComplexityMode) ?? "standard";
  });

  // Load preference from server on login
  useEffect(() => {
    if (!user) return;
    api.get("/api/auth/users/me/preferences")
      .then((res) => {
        const serverMode = res.data?.uiComplexityMode as UIComplexityMode | undefined;
        if (serverMode === "standard" || serverMode === "advanced") {
          setModeState(serverMode);
          localStorage.setItem("uiComplexityMode", serverMode);
        }
      })
      .catch(() => {/* use local fallback */});
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setMode = useCallback((newMode: UIComplexityMode) => {
    setModeState(newMode);
    localStorage.setItem("uiComplexityMode", newMode);
    // Persist to server
    api.patch("/api/auth/users/me/preferences", { uiComplexityMode: newMode }).catch(() => {});
  }, []);

  return (
    <UIComplexityContext.Provider value={{ mode, setMode, isAdvanced: mode === "advanced" }}>
      {children}
    </UIComplexityContext.Provider>
  );
}

export function useUIComplexity() {
  return useContext(UIComplexityContext);
}
