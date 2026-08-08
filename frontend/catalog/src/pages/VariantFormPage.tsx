import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import VariantForm from "../components/VariantForm";

export default function VariantFormPage() {
  const { id = "", variantId } = useParams<{ id: string; variantId?: string }>();
  const navigate = useNavigate();

  return (
    <VariantForm
      productId={id}
      variant={variantId ? { id: variantId, skuCode: "", stockStatus: "in_stock" } : null}
      onClose={() => navigate(-1)}
      onSaved={() => navigate(`/catalog/products/${id}`)}
    />
  );
}
