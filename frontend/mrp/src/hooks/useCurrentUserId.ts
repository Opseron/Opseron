import { useState, useEffect } from "react";
import { customFetch } from "@workspace/api-client-react";

interface MeResponse {
  id: string;
}

let userIdPromise: Promise<string | null> | null = null;

function fetchUserId(): Promise<string | null> {
  if (!userIdPromise) {
    userIdPromise = customFetch<MeResponse>("/api/auth/me")
      .then((me) => me?.id ?? null)
      .catch(() => null);
  }
  return userIdPromise;
}

export function useCurrentUserId(): string | null {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchUserId().then((id) => {
      if (!cancelled) setUserId(id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return userId;
}
