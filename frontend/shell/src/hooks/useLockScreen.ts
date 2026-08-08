import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "@shared/lib/apiClient";

const PREF_EVENT = "op:lock-screen:pref-updated";
const LOCK_STATE_KEY = "op:lock-screen:locked";

type PrefPayload = { autoLockMinutes: number | null };

export function emitLockScreenPrefUpdated(payload: PrefPayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PREF_EVENT, { detail: payload }));
}

export function useLockScreen() {
  const [isLocked, setIsLocked] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(LOCK_STATE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [autoLockMinutes, setAutoLockMinutes] = useState<number | null>(null);
  const [lastActivityAt, setLastActivityAt] = useState<number>(0);
  const activityRef = useRef<number>(0);

  const refreshPreferences = useCallback(async () => {
    try {
      const { data } = await api.get("/api/users/me/preferences");
      const value = data?.lockScreen?.autoLockMinutes;
      setAutoLockMinutes(typeof value === "number" ? value : null);
    } catch {
      setAutoLockMinutes(null);
    }
  }, []);

  useEffect(() => {
    const onPrefUpdate = (event: Event) => {
      const detail = (event as CustomEvent<PrefPayload>).detail;
      setAutoLockMinutes(typeof detail?.autoLockMinutes === "number" ? detail.autoLockMinutes : null);
      void refreshPreferences();
    };
    window.addEventListener(PREF_EVENT, onPrefUpdate);
    return () => window.removeEventListener(PREF_EVENT, onPrefUpdate);
  }, [refreshPreferences]);

  const lock = useCallback(() => {
    setIsLocked(true);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(LOCK_STATE_KEY, "true");
      } catch {
        // ignore localStorage errors
      }
    }
  }, []);

  const forceUnlock = useCallback(() => {
    setIsLocked(false);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(LOCK_STATE_KEY);
      } catch {
        // ignore localStorage errors
      }
    }
    const now = Date.now();
    activityRef.current = now;
    setLastActivityAt(now);
  }, []);

  const unlock = useCallback(async (pin: string): Promise<boolean> => {
    try {
      const { data } = await api.post("/api/auth/lock-screen/verify-pin", { pin });
      const valid = data?.valid === true;
      if (valid) {
        forceUnlock();
      }
      return valid;
    } catch {
      return false;
    }
  }, [forceUnlock]);

  useEffect(() => {
    if (autoLockMinutes === null) return;
    const activityEvents = ['mousemove', 'keydown', 'click', 'touchstart', 'wheel'];
    const updateActivity = () => {
      const now = Date.now();
      if (!isLocked) {
        activityRef.current = now;
        setLastActivityAt(now);
      }
    };
    activityEvents.forEach(event => {
      window.addEventListener(event, updateActivity, { passive: true });
    });
    const id = window.setInterval(() => {
      if (isLocked) return;
      if (Date.now() - activityRef.current > autoLockMinutes * 60 * 1000) {
        lock();
      }
    }, 30_000);
    return () => {
      window.clearInterval(id);
      activityEvents.forEach(event => {
        window.removeEventListener(event, updateActivity);
      });
    };
  }, [autoLockMinutes, isLocked, lock]);

  return useMemo(
    () => ({ isLocked, lock, unlock, autoLockMinutes, lastActivityAt, forceUnlock }),
    [autoLockMinutes, forceUnlock, isLocked, lastActivityAt, lock, unlock],
  );
}
