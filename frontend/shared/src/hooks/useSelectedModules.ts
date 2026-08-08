import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

export function useSelectedModules() {
  return useQuery({
    queryKey: ["onboarding"],
    queryFn: () =>
      api.get("/api/auth/tenants/onboarding").then((r) => {
        const modules = r.data?.onboardingData?.selectedModules;
        return (modules?.length ? modules : null) as string[] | null;
      }),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}
