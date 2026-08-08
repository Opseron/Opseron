import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { X } from "lucide-react";

interface Variant {
  name: string;
  subjectLine: string;
  content: string;
}

interface ABTestSetupFormProps {
  campaignId: string;
}

export default function ABTestSetupForm({ campaignId }: ABTestSetupFormProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const [variants, setVariants] = useState<Variant[]>([
    { name: "Variant A", subjectLine: "", content: "" },
    { name: "Variant B", subjectLine: "", content: "" },
  ]);
  const [splitPct, setSplitPct] = useState(50);
  const [winnerMetric, setWinnerMetric] = useState<"open_rate" | "click_rate">("open_rate");
  const [winnerAfterHours, setWinnerAfterHours] = useState(24);

  const createTest = useMutation({
    mutationFn: () =>
      api
        .post(`/api/marketing/campaigns/${campaignId}/ab-test`, {
          variants: variants.map((v) => ({
            name: v.name,
            subjectLine: v.subjectLine || undefined,
            content: v.content || undefined,
          })),
          splitPct,
          winnerMetric,
          winnerAfterHours,
        })
        .then((r) => r.data),
    onSuccess: () => {
      toast.success("A/B test created successfully");
      qc.invalidateQueries({ queryKey: ["campaign-ab-test", campaignId] });
    },
    onError: () => toast.error("Failed to create A/B test"),
  });

  function updateVariant(idx: number, patch: Partial<Variant>) {
    setVariants((vs) => vs.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  }

  function addVariant() {
    const letter = String.fromCharCode(65 + variants.length); // A, B, C…
    setVariants((vs) => [...vs, { name: `Variant ${letter}`, subjectLine: "", content: "" }]);
  }

  function removeVariant(idx: number) {
    if (variants.length <= 2) return;
    setVariants((vs) => vs.filter((_, i) => i !== idx));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (variants.some((v) => !v.name.trim())) {
      toast.error("All variants must have a name");
      return;
    }
    createTest.mutate();
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Variants */}
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 14 }}>Variants</div>
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={addVariant}
            disabled={variants.length >= 5}
          >
            + Add Variant
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {variants.map((v, idx) => (
            <div
              key={idx}
              className="op-section-card"
              style={{ padding: 16, border: "1px solid var(--op-border)" }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <div className="op-form-group" style={{ flex: 1, marginBottom: 0, marginRight: 12 }}>
                  <label className="op-form-label" style={{ fontSize: 11 }}>
                    Variant Name
                  </label>
                  <input
                    className="op-input"
                    value={v.name}
                    onChange={(e) => updateVariant(idx, { name: e.target.value })}
                    placeholder="e.g. Variant A"
                    required
                  />
                </div>
                {variants.length > 2 && (
                  <button
                    type="button"
                    className="op-btn op-btn--ghost op-btn--sm"
                    onClick={() => removeVariant(idx)}
                    style={{ color: "var(--op-danger)", marginTop: 18 }}
                    aria-label={`Remove ${v.name}`}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="op-form-group" style={{ marginBottom: 10 }}>
                <label className="op-form-label" style={{ fontSize: 11 }}>
                  Subject Line (optional)
                </label>
                <input
                  className="op-input"
                  value={v.subjectLine}
                  onChange={(e) => updateVariant(idx, { subjectLine: e.target.value })}
                  placeholder="e.g. Don't miss out on our sale!"
                />
              </div>

              <div className="op-form-group" style={{ marginBottom: 0 }}>
                <label className="op-form-label" style={{ fontSize: 11 }}>
                  Content / Preview Text (optional)
                </label>
                <textarea
                  className="op-input"
                  rows={2}
                  value={v.content}
                  onChange={(e) => updateVariant(idx, { content: e.target.value })}
                  placeholder="Short description or preview text for this variant…"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Split percentage */}
      <div className="op-section-card" style={{ padding: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 12 }}>Test Split</div>
        <div className="op-form-group" style={{ marginBottom: 0 }}>
          <label className="op-form-label">
            Send {splitPct}% to test variants · {100 - splitPct}% gets the winner
          </label>
          <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={splitPct}
            onChange={(e) => setSplitPct(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--op-accent)" }}
          />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 11,
              color: "var(--op-muted)",
              marginTop: 4,
            }}
          >
            <span>10%</span>
            <span>50%</span>
            <span>90%</span>
          </div>
        </div>
      </div>

      {/* Winner criteria */}
      <div className="op-section-card" style={{ padding: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 12 }}>Winner Criteria</div>
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div className="op-form-group" style={{ marginBottom: 0 }}>
            <label className="op-form-label">Winner Metric</label>
            <select
              className="op-input"
              value={winnerMetric}
              onChange={(e) => setWinnerMetric(e.target.value as "open_rate" | "click_rate")}
            >
              <option value="open_rate">Open Rate</option>
              <option value="click_rate">Click Rate</option>
            </select>
          </div>
          <div className="op-form-group" style={{ marginBottom: 0 }}>
            <label className="op-form-label">Auto-pick Winner After (hours)</label>
            <input
              type="number"
              className="op-input"
              min={1}
              max={168}
              value={winnerAfterHours}
              onChange={(e) => setWinnerAfterHours(Number(e.target.value))}
            />
          </div>
        </div>
        <p style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 10, marginBottom: 0 }}>
          The variant with the highest {winnerMetric === "open_rate" ? "open rate" : "click rate"} after{" "}
          {winnerAfterHours}h will be automatically selected as the winner.
        </p>
      </div>

      <button
        type="submit"
        className="op-btn op-btn--primary"
        disabled={createTest.isPending}
        style={{ alignSelf: "flex-start" }}
      >
        {createTest.isPending ? t("actions.saving", "Creating…") : "Create A/B Test"}
      </button>
    </form>
  );
}

