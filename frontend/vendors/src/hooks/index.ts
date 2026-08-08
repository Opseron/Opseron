/**
 * Re-exports all vendor hooks from the shared API client.
 */
export {
  vendorsKeys,
  useVendors,
  useVendor,
  useCreateVendor,
  useUpdateVendor,
  useDeleteVendor,
  useVendorProducts,
  useAddVendorProduct,
  useUpdateVendorProduct,
  useDeleteVendorProduct,
  useVendorContacts,
  useAddVendorContact,
  useVendorRfqs,
  useVendorPurchaseOrders,
  useVendorEvaluationHistory,
  useVendorActivity,
  useSearchVendorProducts,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, vendorsKeys } from "@workspace/api-client-react";

export function useAddVendorProduct_withToast(vendorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>(`/api/vendors/${vendorId}/products`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: vendorsKeys.products(vendorId) }); toast.success("Product added"); },
    onError: () => toast.error("Failed to add product"),
  });
}

export function useSearchProducts(q: string) {
  return useQuery({
    queryKey: vendorsKeys.search(q),
    queryFn: () => customFetch<unknown>(`/api/vendors/products/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 1,
  });
}
