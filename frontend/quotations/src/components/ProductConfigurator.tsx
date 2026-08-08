import React, { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useBundles, useConfigureBundle } from "../hooks";
import api from "@shared/lib/apiClient";
import { CPQRuleViolationAlert, type CPQViolation } from "./CPQRuleViolationAlert";
import { CPQRecommendationCard, type CPQRecommendation } from "./CPQRecommendationCard";

interface BundleComponent {
  id: string;
  componentName: string;
  priceContribution: string;
  defaultQuantity: number;
  isOptional: boolean;
}

interface Bundle {
  id: string;
  name: string;
  description?: string;
  basePrice: string;
  currency: string;
  components: BundleComponent[];
}

interface CpqRule {
  id: string;
  ruleType: "required_option" | "incompatible_option" | "conditional_pricing";
  sourceOptionId: string;
  targetOptionId?: string;
  priceAdjustment?: string;
  priceAdjustmentType?: string;
  errorMessage?: string;
}

interface SimulateResult {
  violations: CPQViolation[];
  recommendations: Array<{ ruleId: string; message: string; targetOptionId: string | null }>;
  adjustedPrice: number;
}

interface Props {
  quotationId: string;
  onClose: () => void;
}

function useCpqRules(productId: string) {
  return useQuery<CpqRule[]>({
    queryKey: ["cpq-rules", productId],
    queryFn: () => api.get("/api/quotations/cpq-rules", { params: { productId } }).then(r => r.data),
    enabled: !!productId,
  });
}

function useSendForSignature(quotationId: string) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/api/quotations/${quotationId}/send-for-signature`).then(r => r.data),
    onSuccess: (data: { signingUrl: string }) => {
      qc.invalidateQueries({ queryKey: ["quotations", quotationId] });
      toast.success(t("quotations.productConfigurator.signingLinkGenerated", "Signing link generated"));
      window.open(data.signingUrl, "_blank", "noopener,noreferrer");
    },
    onError: () => toast.error(t("quotations.productConfigurator.failedToSendForSignature", "Failed to send for signature")),
  });
}

function useSimulate() {
  return useMutation<SimulateResult, Error, { lineItems: unknown[]; productConfig: Record<string, unknown> }>({
    mutationFn: (data) => api.post("/api/cpq-rules/simulate", data).then(r => r.data),
  });
}

export default function ProductConfigurator({ quotationId, onClose }: Props) {
  const { t: _t } = useTranslation("quotations");
  const t = (key: string, fallback?: string) => _t(`productConfigurator.${key}`, fallback ?? key);
  const { t: tCommon } = useTranslation();
  const { data: bundles = [] } = useBundles();
  const configure = useConfigureBundle(quotationId);
  const sendForSignature = useSendForSignature(quotationId);
  const simulate = useSimulate();

  const [selectedBundleId, setSelectedBundleId] = useState("");
  const [componentSelections, setComponentSelections] = useState<Record<string, { selected: boolean; quantity: number }>>({});
  const [discountPercent, setDiscountPercent] = useState(0);
  const [simulateResult, setSimulateResult] = useState<SimulateResult | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedBundle: Bundle | undefined = (bundles as Bundle[]).find(b => b.id === selectedBundleId);
  const { data: cpqRules = [] } = useCpqRules(selectedBundleId);

  // Reset selections when bundle changes
  useEffect(() => {
    if (selectedBundle) {
      const initial: Record<string, { selected: boolean; quantity: number }> = {};
      for (const comp of selectedBundle.components) {
        initial[comp.id] = { selected: !comp.isOptional, quantity: comp.defaultQuantity };
      }
      Promise.resolve().then(() => {
        setComponentSelections(initial);
        setSimulateResult(null);
      });
    }
  }, [selectedBundleId, selectedBundle]);

  // Build line items from current selections for simulate call
  const buildLineItems = useCallback(() => {
    if (!selectedBundle) return [];
    return selectedBundle.components
      .filter(c => componentSelections[c.id]?.selected)
      .map(c => ({
        productId: c.id,
        quantity: componentSelections[c.id]?.quantity ?? c.defaultQuantity,
        unitPrice: parseFloat(c.priceContribution),
      }));
  }, [selectedBundle, componentSelections]);

  // Debounced simulate call on every selection change
  useEffect(() => {
    if (!selectedBundle) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setIsSimulating(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const lineItems = buildLineItems();
        const result = await simulate.mutateAsync({
          lineItems,
          productConfig: { bundleId: selectedBundleId, discountPercent },
        });
        setSimulateResult(result);
      } catch {
        // Fallback to local validation if simulate fails
        setSimulateResult(null);
      } finally {
        setIsSimulating(false);
      }
    }, 400);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [componentSelections, discountPercent, selectedBundleId]);

  // Local CPQ validation as fallback (used when simulate result is unavailable)
  const localErrors: string[] = React.useMemo(() => {
    if (simulateResult || !selectedBundle || cpqRules.length === 0) return [];
    const errors: string[] = [];
    const selectedIds = new Set(
      selectedBundle.components.filter(c => componentSelections[c.id]?.selected).map(c => c.id)
    );
    for (const rule of cpqRules) {
      if (rule.ruleType === "required_option") {
        if (selectedIds.has(rule.sourceOptionId) && rule.targetOptionId && !selectedIds.has(rule.targetOptionId)) {
          errors.push(rule.errorMessage ?? `Option "${rule.sourceOptionId}" requires "${rule.targetOptionId}"`);
        }
      } else if (rule.ruleType === "incompatible_option") {
        if (selectedIds.has(rule.sourceOptionId) && rule.targetOptionId && selectedIds.has(rule.targetOptionId)) {
          errors.push(rule.errorMessage ?? `Options "${rule.sourceOptionId}" and "${rule.targetOptionId}" cannot be selected together`);
        }
      }
    }
    return errors;
  }, [simulateResult, componentSelections, cpqRules, selectedBundle]);

  // Price calculations
  const basePrice = selectedBundle ? parseFloat(selectedBundle.basePrice) : 0;
  const componentTotal = selectedBundle
    ? selectedBundle.components.reduce((sum, comp) => {
        const sel = componentSelections[comp.id];
        if (!sel?.selected) return sum;
        return sum + parseFloat(comp.priceContribution) * sel.quantity;
      }, 0)
    : 0;
  const subtotal = basePrice + componentTotal;
  const discountAmount = subtotal * (discountPercent / 100);
  const localFinalPrice = subtotal - discountAmount;

  // Use server-adjusted price when available, otherwise local calculation
  const serverAdjustedPrice = simulateResult?.adjustedPrice ?? null;
  const priceImpact = serverAdjustedPrice !== null ? serverAdjustedPrice - localFinalPrice : null;
  const displayFinalPrice = serverAdjustedPrice !== null ? serverAdjustedPrice - discountAmount : localFinalPrice;

  const violations: CPQViolation[] = simulateResult?.violations ?? [];
  const hasErrors = violations.some(v => !v.severity || v.severity === "error") || localErrors.length > 0;

  // Map recommendations from simulate to CPQRecommendation shape
  const recommendations: CPQRecommendation[] = (simulateResult?.recommendations ?? []).map(r => ({
    ruleId: r.ruleId,
    description: r.message,
    productId: r.targetOptionId ?? undefined,
    productName: r.targetOptionId
      ? selectedBundle?.components.find(c => c.id === r.targetOptionId)?.componentName
      : undefined,
  }));

  function handleApplyRecommendation(rec: CPQRecommendation) {
    if (!rec.productId || !selectedBundle) return;
    const comp = selectedBundle.components.find(c => c.id === rec.productId);
    if (!comp) return;
    setComponentSelections(prev => ({
      ...prev,
      [rec.productId!]: { selected: true, quantity: prev[rec.productId!]?.quantity ?? comp.defaultQuantity },
    }));
    toast.success(_t("productConfigurator.addedToConfig", { name: comp.componentName }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBundle || hasErrors) return;
    const selectedComponents = selectedBundle.components
      .filter(c => componentSelections[c.id]?.selected)
      .map(c => ({ componentId: c.id, quantity: componentSelections[c.id]?.quantity ?? c.defaultQuantity }));
    await configure.mutateAsync({ bundleId: selectedBundleId, selectedComponents, discountPercent });
    onClose();
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="op-section-card" style={{ width: "660px", maxHeight: "88vh", overflow: "auto" }}>
        <div className="card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="card-title">{t("title", "Product Configurator")}</span>
          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
            {isSimulating && (
              <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", border: "2px solid var(--op-accent)", borderTopColor: "transparent", animation: "spin 0.6s linear infinite" }} />
                {t("validating", "Validating…")}
              </span>
            )}
            <button
              type="button"
              className="op-btn op-btn--secondary"
              style={{ fontSize: "0.8125rem" }}
              onClick={() => sendForSignature.mutate()}
              disabled={sendForSignature.isPending}
              title={t("sendForSignature", "Send quote for e-signature")}
            >
              {sendForSignature.isPending ? t("sending", "Sending…") : t("eSign", "E-sign")}
            </button>
            <button className="op-btn op-btn--secondary" onClick={onClose}>{_t("actions.close", "Close")}</button>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <div>
              <label className="op-form-label">{t("selectBundle", "Select Bundle")}</label>
              <select className="op-input" value={selectedBundleId} onChange={e => setSelectedBundleId(e.target.value)} required>
                <option value="">{t("chooseBundle", "— Choose a bundle —")}</option>
                {(bundles as Bundle[]).map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            {/* Real-time CPQ violation alerts */}
            {violations.length > 0 && (
              <CPQRuleViolationAlert violations={violations} />
            )}

            {/* Fallback local errors when simulate is unavailable */}
            {violations.length === 0 && localErrors.length > 0 && (
              <CPQRuleViolationAlert
                violations={localErrors.map(msg => ({ message: msg, severity: "error" as const }))}
              />
            )}

            {/* Recommendation cards */}
            {recommendations.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                <p style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-muted)", margin: 0 }}>
                  {t("recommendations", "Recommendations")}
                </p>
                {recommendations.map((rec, i) => (
                  <CPQRecommendationCard
                    key={rec.ruleId ?? i}
                    rec={rec}
                    onApply={rec.productId ? handleApplyRecommendation : undefined}
                  />
                ))}
              </div>
            )}

            {selectedBundle && (
              <>
                <div>
                  <label className="op-form-label">{t("componentsLabel", "Components")}</label>
                  <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                    {selectedBundle.components.map(comp => {
                      const sel = componentSelections[comp.id] ?? { selected: !comp.isOptional, quantity: comp.defaultQuantity };
                      return (
                        <div key={comp.id} style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", padding: "var(--space-2)", border: "1px solid var(--op-border)", borderRadius: "var(--radius-md)" }}>
                          <input
                            type="checkbox"
                            checked={sel.selected}
                            disabled={!comp.isOptional}
                            onChange={e => setComponentSelections(prev => ({ ...prev, [comp.id]: { ...sel, selected: e.target.checked } }))}
                          />
                          <span style={{ flex: 1 }}>{comp.componentName}</span>
                          <input
                            type="number"
                            min="1"
                            value={sel.quantity}
                            disabled={!sel.selected}
                            onChange={e => setComponentSelections(prev => ({ ...prev, [comp.id]: { ...sel, quantity: parseInt(e.target.value) || 1 } }))}
                            style={{ width: "60px" }}
                            className="op-input"
                          />
                          <span className="text-muted text-sm" style={{ minWidth: "80px", textAlign: "right" }}>
                            +${(parseFloat(comp.priceContribution) * sel.quantity).toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="op-form-label">{t("discountPercent", "Discount %")}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={discountPercent}
                    onChange={e => setDiscountPercent(parseFloat(e.target.value) || 0)}
                    className="op-input"
                    style={{ width: "120px" }}
                  />
                </div>

                {/* Price breakdown with impact preview */}
                <div style={{ background: "var(--op-bg-subtle)", padding: "var(--space-3)", borderRadius: "var(--radius-md)", display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span className="text-muted text-sm">{t("basePrice", "Base Price")}</span>
                    <span>${basePrice.toFixed(2)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span className="text-muted text-sm">{tCommon("componentsLabel", "Components")}</span>
                    <span>+${componentTotal.toFixed(2)}</span>
                  </div>
                  {discountPercent > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", color: "var(--op-success)" }}>
                      <span className="text-sm">{tCommon("discountLabel", "Discount ({{percent}}%)", { percent: discountPercent })}</span>
                      <span>-${discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  {/* CPQ rule price impact row */}
                  {priceImpact !== null && priceImpact !== 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", color: priceImpact > 0 ? "var(--op-danger-600, var(--op-badge-red))" : "var(--op-success-600, var(--op-badge-green))" }}>
                      <span className="text-sm" style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
                        <span>{tCommon("cpqAdjustments", "CPQ Rule Adjustments")}</span>
                      </span>
                      <span style={{ fontWeight: 500 }}>
                        {priceImpact > 0 ? "+" : ""}${priceImpact.toFixed(2)}
                      </span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, borderTop: "1px solid var(--op-border)", paddingTop: "var(--space-1)", marginTop: "var(--space-1)" }}>
                    <span>{t("total", "Total")}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      {priceImpact !== null && priceImpact !== 0 && (
                        <span style={{ fontSize: "0.75rem", textDecoration: "line-through", color: "var(--op-muted)", fontWeight: 400 }}>
                          ${localFinalPrice.toFixed(2)}
                        </span>
                      )}
                      <span>${displayFinalPrice.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="card-footer" style={{ justifyContent: "flex-end", gap: "var(--space-3)" }}>
            <button type="button" className="op-btn op-btn--secondary" onClick={onClose}>{_t("actions.cancel", "Cancel")}</button>
            <button
              type="submit"
              className="op-btn op-btn--primary"
              disabled={!selectedBundleId || configure.isPending || hasErrors || isSimulating}
            >
              {configure.isPending ? t("adding", "Adding…") : t("addToQuote", "Add to Quote")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

