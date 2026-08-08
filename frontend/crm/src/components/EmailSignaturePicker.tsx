import React from "react";
import { useEmailSignatures } from "../hooks";
import type { EmailSignature } from "../api";

interface EmailSignaturePickerProps {
  value?: string;
  onChange?: (signature: EmailSignature | undefined) => void;
  compact?: boolean;
}

export function EmailSignaturePicker({ value, onChange, compact }: EmailSignaturePickerProps) {
  const { data, isLoading } = useEmailSignatures();
  const signatures = ((data ?? []) as unknown) as EmailSignature[] | undefined;

  const selectedId = value ?? signatures?.find(s => s.isDefault)?.id;

  React.useEffect(() => {
    if (!value && signatures && signatures.length > 0 && onChange) {
      const defaultSig = signatures.find(s => s.isDefault) ?? signatures[0];
      onChange(defaultSig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signatures]);

  if (isLoading) {
    return <span style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>Loading signatures…</span>;
  }

  if (!signatures || signatures.length === 0) {
    return (
      <span style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>
        No signatures — create one in Email Signatures.
      </span>
    );
  }

  return (
    <label style={compact ? undefined : { display: "flex", flexDirection: "column", gap: "0.25rem" }}>
      {!compact && (
        <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--op-muted)" }}>Signature</span>
      )}
      <select
        className="op-input"
        value={selectedId ?? ""}
        onChange={e => {
          const sig = signatures.find(s => s.id === e.target.value);
          onChange?.(sig);
        }}
        style={{ width: "100%" }}
        aria-label="Email signature"
      >
        {signatures.map(s => (
          <option key={s.id} value={s.id}>
            {s.name}
            {s.isDefault ? " (default)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
