import React from "react";
import { useLocation } from "react-router-dom";
import { trackDropOff, trackFeatureClick, trackModuleUsage } from "./analytics";

function inferModuleFromPath(pathname: string): string {
  const first = pathname.split("/").filter(Boolean)[0];
  return first ?? "home";
}

export function useUsageTracking(): void {
  const location = useLocation();

  React.useEffect(() => {
    const module = inferModuleFromPath(location.pathname);
    trackModuleUsage(module, location.pathname);
    return () => {
      trackDropOff(location.pathname, module);
    };
  }, [location.pathname]);

  React.useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const tracked = target.closest("[data-track-feature]") as HTMLElement | null;
      if (!tracked) return;
      const feature = tracked.dataset.trackFeature;
      if (!feature) return;
      const module = tracked.dataset.trackModule ?? inferModuleFromPath(location.pathname);
      trackFeatureClick(feature, module);
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [location.pathname]);
}
