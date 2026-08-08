import { useEffect, useState } from "react";

type Density = "default" | "compact";

export function useDensity() {
  const [density, setDensity] = useState<Density>(() => {
    if (typeof document === "undefined") return "default";
    return (document.documentElement.getAttribute("data-density") as Density) ?? "default";
  });

  useEffect(() => {
    const el = document.documentElement;
    const observer = new MutationObserver(() => {
      const d = el.getAttribute("data-density") as Density | null;
      if (d) setDensity(d);
    });
    observer.observe(el, { attributes: true, attributeFilter: ["data-density"] });
    return () => observer.disconnect();
  }, []);

  return density;
}
