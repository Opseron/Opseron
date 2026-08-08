import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import ProductConfigurator from "../components/ProductConfigurator";

export default function ProductConfiguratorPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const quotationId = id ?? "";

  return (
    <ProductConfigurator
      quotationId={quotationId}
      onClose={() => navigate(-1)}
    />
  );
}
