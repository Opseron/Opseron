import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const CATALOG_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",      route: "/catalog" },
  { label: "Products",       route: "/catalog/products" },
  { label: "SKUs",           route: "/catalog/skus" },
  { label: "Pricing Tiers",  route: "/catalog/pricing-tiers" },
  { label: "Volume Pricing", route: "/catalog/volume-pricing" },
  { label: "Bundles",        route: "/catalog/bundles" },
  { label: "Import",         route: "/catalog/bulk-import" },
  { label: "Bulk Export",    route: "/catalog/bulk-export" },
];

const ProductsList   = React.lazy(() => import("./pages/ProductsList"));
const ProductDetail  = React.lazy(() => import("./pages/ProductDetail"));
const SkusList       = React.lazy(() => import("./pages/SkusList"));
const PricingTiers   = React.lazy(() => import("./pages/PricingTiers"));
const BulkImport        = React.lazy(() => import("./pages/BulkImport"));
const BulkExport        = React.lazy(() => import("./pages/BulkExport"));
const BundleBuilder     = React.lazy(() => import("./pages/BundleBuilder"));
const PricingTierEditor = React.lazy(() => import("./pages/PricingTierEditor"));
const VariantFormPage   = React.lazy(() => import("./pages/VariantFormPage"));


const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export default function App() {
  useRegisterModuleNav("catalog", CATALOG_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<Navigate to="products" replace />} />
              <Route path="products"       element={<ProductsList />} />
              <Route path="products/:id"                        element={<ProductDetail />} />
              <Route path="products/:id/variants/new"           element={<VariantFormPage />} />
              <Route path="products/:id/variants/:variantId"    element={<VariantFormPage />} />
              <Route path="skus"           element={<SkusList />} />
              <Route path="pricing-tiers"  element={<PricingTiers />} />
              <Route path="bundles"        element={<BundleBuilder />} />
              <Route path="volume-pricing" element={<PricingTierEditor />} />
              <Route path="bulk-import"    element={<BulkImport />} />
              <Route path="bulk-export"    element={<BulkExport />} />
            </Routes>
          </React.Suspense>
        </main>
      </div>
    </QueryClientProvider>
  );
}
