import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

interface CurrencyRate {
  code: string;
  name: string;
  symbol: string;
  rate: number; // relative to USD
}

interface CurrencySwitcherProps {
  quoteId: string;
  value: string;
  /** Called after successful conversion with the new currency code */
  onConverted?: (currency: string) => void;
}

function fetchCurrencies(): Promise<CurrencyRate[]> {
  return api.get("/api/currencies").then(r => r.data);
}

function convertCurrency(quoteId: string, targetCurrency: string): Promise<unknown> {
  return api.post(`/api/quotations/${quoteId}/convert-currency`, { targetCurrency }).then(r => r.data);
}

export default function CurrencySwitcher({ quoteId, value, onConverted }: CurrencySwitcherProps) {
  const qc = useQueryClient();

  const { data: currencies = [], isLoading } = useQuery<CurrencyRate[]>({
    queryKey: ["currencies"],
    queryFn: fetchCurrencies,
    staleTime: 5 * 60 * 1000, // 5 min
  });

  const convert = useMutation({
    mutationFn: (targetCurrency: string) => convertCurrency(quoteId, targetCurrency),
    onSuccess: (_data, targetCurrency) => {
      qc.invalidateQueries({ queryKey: ["quotations", quoteId] });
      toast.success(`Converted to ${targetCurrency}`);
      onConverted?.(targetCurrency);
    },
    onError: () => toast.error("Currency conversion failed"),
  });

  const current = currencies.find(c => c.code === value);

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const target = e.target.value;
    if (target && target !== value) {
      convert.mutate(target);
    }
  }

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
      <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>Currency</span>
      <select
        className="op-input"
        style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem", minWidth: "7rem" }}
        value={value}
        onChange={handleChange}
        disabled={isLoading || convert.isPending}
        title={current ? `1 USD = ${current.rate} ${current.code}` : undefined}
      >
        {isLoading ? (
          <option value={value}>{value}</option>
        ) : (
          currencies.map(c => (
            <option key={c.code} value={c.code}>
              {c.symbol} {c.code} — {c.name}
            </option>
          ))
        )}
      </select>
      {convert.isPending && (
        <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>Converting…</span>
      )}
    </div>
  );
}
