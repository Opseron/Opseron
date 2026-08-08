/**
 * PlanBillingStep — Mocked for now. Stripe integration pending.
 * Shows plan cards but skips real payment, auto-proceeds on "Continue".
 */
import React, { useState } from "react";

export interface Plan {
  id: string;
  name: string;
  monthlyPricePerSeat: number;
  annualPricePerSeat: number;
  maxModules: number | null;
  maxSeats: number | null;
  moduleEntitlements: string[];
  features: string[];
}

const T = {
  brand:   "var(--op-accent)",
  brandDk: "var(--op-info)",
  brandLt: "var(--op-accent-lt)",
  navy:    "var(--op-text)",
  success: "var(--op-success)",
  bg:      "var(--op-bg)",
  surface: "var(--op-white)",
  border:  "var(--op-border-light)",
  borderMd:"var(--op-border)",
  text:    "var(--op-brand-dk)",
  textSub: "var(--op-gray-700)",
  muted:   "var(--op-muted)" };

const MOCK_PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    monthlyPricePerSeat: 2900,
    annualPricePerSeat: 2400,
    maxModules: 4,
    maxSeats: 10,
    moduleEntitlements: ["crm", "leads", "hr", "tickets", "config", "reports"],
    features: ["Up to 10 seats", "4 core modules", "Email support", "5 GB storage"] },
  {
    id: "growth",
    name: "Growth",
    monthlyPricePerSeat: 5900,
    annualPricePerSeat: 4900,
    maxModules: 10,
    maxSeats: 50,
    moduleEntitlements: ["crm", "leads", "quotations", "marketing", "finance", "hr", "tickets", "knowledge", "projects", "commerce", "vendors", "presales", "reports", "config", "developer", "compliance"],
    features: ["Up to 50 seats", "10 modules", "Priority support", "50 GB storage"] },
  {
    id: "enterprise",
    name: "Enterprise",
    monthlyPricePerSeat: 9900,
    annualPricePerSeat: 8200,
    maxModules: null,
    maxSeats: null,
    moduleEntitlements: [],
    features: ["Unlimited seats", "All modules", "Dedicated support", "Unlimited storage"] },
  ];

export function PlanBillingStep({
  selectedModules: _selectedModules,
  selectedTier = "free",
  selectedDomainMode = "subdomain",
  customDomain = "",
  onSelectionChange,
  onNext,
  onBack }: {
  selectedModules: string[];
  selectedTier?: "free" | "paid";
  selectedDomainMode?: "custom" | "subdomain";
  customDomain?: string;
  onSelectionChange?: (next: { tier: "free" | "paid"; domainMode: "custom" | "subdomain"; customDomain: string }) => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const [selectedPlan, setSelectedPlan] = useState<Plan>(selectedTier === "paid" ? MOCK_PLANS[2] : MOCK_PLANS[0]);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [domainMode, setDomainMode] = useState<"custom" | "subdomain">(selectedDomainMode);
  const [domainInput, setDomainInput] = useState(customDomain);
  const [domainError, setDomainError] = useState("");

  const _price = billingCycle === "annual" ? selectedPlan.annualPricePerSeat : selectedPlan.monthlyPricePerSeat;

  const isPaid = selectedPlan.id !== "starter";
  const fqdn = /^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
  const reserved = new Set(["opseron.com", "opseron.local", "opseron.test"]);
  const normalizeDomain = (value: string) =>
    value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div style={{ marginBottom: "1.25rem" }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: T.navy, margin: "0 0 4px" }}>Plan &amp; Billing</h3>
        <p style={{ fontSize: 13, color: T.muted, margin: 0 }}>
          Choose your plan. Payment setup will be completed after onboarding.
        </p>
      </div>

      {/* Mock notice */}
      <div style={{
        marginBottom: 16, padding: "10px 14px", borderRadius: 8,
        background: "var(--op-badge-amber-bg)", border: "1px solid var(--op-warning-bg)",
        fontSize: 12, color: "var(--op-warning)", display: "flex", alignItems: "center", gap: 8 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2L1 21h22L12 2zm1 14h-2v-2h2v2zm0-4h-2V9h2v4z" fill="#713F12"/>
        </svg>
        Payment integration coming soon — select a plan and continue for now.
      </div>

      {/* Billing toggle */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <span style={{ fontSize: 13, color: T.textSub, fontWeight: 500 }}>Billing:</span>
        {(["monthly", "annual"] as const).map(cycle => (
          <button key={cycle} type="button" onClick={() => setBillingCycle(cycle)} style={{
            padding: "5px 14px", borderRadius: 20, fontSize: 13, cursor: "pointer", fontWeight: 500,
            border: `2px solid ${billingCycle === cycle ? T.brand : T.border}`,
            background: billingCycle === cycle ? T.brandLt : "#fff",
            color: billingCycle === cycle ? T.brandDk : T.textSub,
            transition: "all 140ms" }}>
            {cycle === "monthly" ? "Monthly" : "Annual (save ~17%)"}
          </button>
        ))}
      </div>

      {/* Plan cards */}
      <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20, flex: 1 }}>
        {MOCK_PLANS.map(plan => {
          const isSelected = selectedPlan.id === plan.id;
          const p = billingCycle === "annual" ? plan.annualPricePerSeat : plan.monthlyPricePerSeat;
          return (
            <button key={plan.id} type="button" onClick={() => setSelectedPlan(plan)} style={{
              display: "flex", flexDirection: "column", alignItems: "flex-start",
              padding: "16px", borderRadius: 10, cursor: "pointer", textAlign: "left",
              border: `2px solid ${isSelected ? T.brand : T.border}`,
              background: isSelected ? T.brandLt : T.surface,
              transition: "all 140ms", position: "relative" }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: isSelected ? T.brandDk : T.navy, marginBottom: 4 }}>{plan.name}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: isSelected ? T.brand : T.textSub, marginBottom: 2 }}>
                ${(p / 100).toFixed(0)}
                <span style={{ fontSize: 12, fontWeight: 500, color: T.muted }}>/seat/mo</span>
              </div>
              <div style={{ fontSize: 11, color: T.muted, marginBottom: 10 }}>
                {plan.maxSeats === null ? "Unlimited seats" : `Up to ${plan.maxSeats} seats`}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
                {plan.features.map(f => (
                  <div key={f} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: T.textSub }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={T.success} strokeWidth="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    {f}
                  </div>
                ))}
              </div>
              {isSelected && (
                <div style={{ position: "absolute", top: 10, right: 10, color: T.brand }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="slds-card op-section-card" style={{ marginBottom: 12 }}>
        <div className="slds-card__header op-section-card__header" style={{ padding: "0.75rem 1rem" }}>
          <strong style={{ fontSize: "var(--slds-font-size-large)" }}>Domain setup</strong>
        </div>
        <div className="slds-card__body op-section-card__body" style={{ padding: "0.75rem 1rem" }}>
          {!isPaid ? (
            <p style={{ margin: 0, fontSize: "var(--slds-font-size-medium)", color: "var(--op-muted)" }}>
              {`onboarding.domain.free_subdomain_assigned`}
            </p>
          ) : (
            <>
              <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}>
                <button type="button" className="op-btn op-btn--secondary slds-button slds-button_neutral" onClick={() => setDomainMode("custom")}>
                  {`onboarding.domain.option_custom`}
                </button>
                <button type="button" className="op-btn op-btn--secondary slds-button slds-button_neutral" onClick={() => setDomainMode("subdomain")}>
                  {`onboarding.domain.option_subdomain`}
                </button>
              </div>
              {domainMode === "custom" && (
                <div className="slds-form-element op-form-group">
                  <label className="slds-form-element__label op-form-label" htmlFor="customDomainInput">Custom domain</label>
                  <div className="slds-form-element__control">
                    <input
                      id="customDomainInput"
                      className="slds-input op-input"
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      placeholder="erp.example.com"
                    />
                  </div>
                  {domainError && <p className="slds-form-element__help slds-has-error">{domainError}</p>}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: `1px solid ${T.border}` }}>
        <button type="button" onClick={onBack} style={{
          height: 34, padding: "0 16px", borderRadius: 6, fontSize: 13, fontWeight: 600,
          background: "#fff", color: T.textSub, border: `1px solid ${T.borderMd}`, cursor: "pointer" }}>
          ← Back
        </button>
        <button type="button" onClick={() => {
          const normalized = normalizeDomain(domainInput);
          if (isPaid && domainMode === "custom") {
            if (reserved.has(normalized)) {
              setDomainError("onboarding.domain.error_reserved_domain");
              return;
            }
            if (!fqdn.test(normalized)) {
              setDomainError("onboarding.domain.error_invalid_domain");
              return;
            }
            setDomainError("");
          }
          onSelectionChange?.({
            tier: isPaid ? "paid" : "free",
            domainMode,
            customDomain: normalized });
          onNext();
        }} style={{
          height: 34, padding: "0 20px", borderRadius: 6, fontSize: 13, fontWeight: 700,
          background: T.brand, color: "#fff", border: "none", cursor: "pointer" }}>
          Continue with {selectedPlan.name} →
        </button>
      </div>
    </div>
  );
}