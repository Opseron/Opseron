import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { Users, Building2, AlertCircle, CheckCircle2, X } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

interface AccountRecord {
  id: string;
  companyName: string;
  industry?: string | null;
  website?: string | null;
  sizeTier?: string | null;
  createdAt?: string | null;
}

interface AccountDuplicate {
  account1: AccountRecord;
  account2: AccountRecord;
  distance: number;
}

interface ContactRecord {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  createdAt?: string | null;
}

interface ContactDuplicate {
  contact1: ContactRecord;
  contact2: ContactRecord;
  matchReason: "email" | "name";
}

// ── API helpers ────────────────────────────────────────────────────────────────

async function fetchAccountDuplicates(): Promise<{ duplicates: AccountDuplicate[] }> {
  const data = await customFetch<{ duplicates: AccountDuplicate[] }>("/api/crm/accounts/duplicates");
  return data;
}

async function fetchContactDuplicates(): Promise<{ duplicates: ContactDuplicate[] }> {
  const data = await customFetch<{ duplicates: ContactDuplicate[] }>("/api/crm/contacts/duplicates");
  return data;
}

async function mergeAccounts(body: { primaryId: string; duplicateId: string }) {
  const data = await customFetch("/api/crm/accounts/merge", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  return data;
}

async function mergeContacts(body: { primaryId: string; duplicateId: string }) {
  const data = await customFetch("/api/crm/contacts/merge", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  return data;
}

// ── Merge Dialog ───────────────────────────────────────────────────────────────

interface MergeDialogProps {
  pair: AccountDuplicate | ContactDuplicate;
  type: "account" | "contact";
  onClose: () => void;
  onMerge: (primaryId: string, duplicateId: string) => void;
  isPending: boolean;
}

function MergeDialog({ pair, type, onClose, onMerge, isPending }: MergeDialogProps) {
  useTranslation();
  const [primaryId, setPrimaryId] = useState(type === "account" ? (pair as AccountDuplicate).account1.id : (pair as ContactDuplicate).contact1.id);
  
  const isAccount = type === "account";
  const accPair = pair as AccountDuplicate;
  const contPair = pair as ContactDuplicate;
  const primary = isAccount 
    ? (primaryId === accPair.account1.id ? accPair.account1 : accPair.account2)
    : (primaryId === contPair.contact1.id ? contPair.contact1 : contPair.contact2);
  const duplicate = isAccount
    ? (primaryId === accPair.account1.id ? accPair.account2 : accPair.account1)
    : (primaryId === contPair.contact1.id ? contPair.contact2 : contPair.contact1);

  return (
    <div className="op-overlay" onClick={onClose}>
      <div 
        className="op-section-card" 
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: 800, maxHeight: "90vh", overflow: "auto" }}
      >
        <div className="op-section-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3>Merge {isAccount ? "Account" : "Contact"}</h3>
          <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm" style={{ padding: "var(--space-1)" }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ marginBottom: "var(--space-6)" }}>
          <p style={{ color: "var(--op-muted)", marginBottom: "var(--space-4)" }}>
            Select which {isAccount ? "account" : "contact"} to keep as the primary record. 
            The other will be deleted and its linked records will be reassigned.
          </p>
        </div>

        {/* Side-by-side comparison */}
        <div className="op-grid--2" style={{ gap: "var(--space-6)", marginBottom: "var(--space-6)" }}>
          {/* Primary candidate */}
          <div 
            className="op-section-card"
            style={{
              padding: "var(--space-5)",
              border: `2px solid ${primaryId === (isAccount ? accPair.account1.id : contPair.contact1.id) ? "var(--op-accent)" : "var(--op-border)"}`,
              background: primaryId === (isAccount ? accPair.account1.id : contPair.contact1.id) ? "var(--op-accent-lt)" : "var(--op-surface)",
              cursor: "pointer",
              transition: "all 0.2s",
            }}
            onClick={() => setPrimaryId(isAccount ? accPair.account1.id : contPair.contact1.id)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-4)" }}>
              <input
                type="radio"
                name="merge-primary"
                checked={primaryId === (isAccount ? accPair.account1.id : contPair.contact1.id)}
                onChange={() => setPrimaryId(isAccount ? accPair.account1.id : contPair.contact1.id)}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontWeight: 600 }}>Keep This One</span>
            </div>
            
            {isAccount ? (
              <div>
                <div style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-3)" }}>
                  {(pair as AccountDuplicate).account1.companyName}
                </div>
                <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                  {(pair as AccountDuplicate).account1.industry && (
                    <div>Industry: {(pair as AccountDuplicate).account1.industry}</div>
                  )}
                  {(pair as AccountDuplicate).account1.website && (
                    <div>Website: {(pair as AccountDuplicate).account1.website}</div>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-3)" }}>
                  {(pair as ContactDuplicate).contact1.firstName} {(pair as ContactDuplicate).contact1.lastName}
                </div>
                <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                  {(pair as ContactDuplicate).contact1.email && (
                    <div>Email: {(pair as ContactDuplicate).contact1.email}</div>
                  )}
                  {(pair as ContactDuplicate).contact1.phone && (
                    <div>Phone: {(pair as ContactDuplicate).contact1.phone}</div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Duplicate candidate */}
          <div 
            className="op-section-card"
            style={{
              padding: "var(--space-5)",
              border: `2px solid ${primaryId === (isAccount ? accPair.account2.id : contPair.contact2.id) ? "var(--op-accent)" : "var(--op-border)"}`,
              background: primaryId === (isAccount ? accPair.account2.id : contPair.contact2.id) ? "var(--op-accent-lt)" : "var(--op-surface)",
              cursor: "pointer",
              transition: "all 0.2s",
            }}
            onClick={() => setPrimaryId(isAccount ? accPair.account2.id : contPair.contact2.id)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-4)" }}>
              <input
                type="radio"
                name="merge-primary"
                checked={primaryId === (isAccount ? accPair.account2.id : contPair.contact2.id)}
                onChange={() => setPrimaryId(isAccount ? accPair.account2.id : contPair.contact2.id)}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontWeight: 600 }}>Keep This One</span>
            </div>
            
            {isAccount ? (
              <div>
                <div style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-3)" }}>
                  {(pair as AccountDuplicate).account2.companyName}
                </div>
                <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                  {(pair as AccountDuplicate).account2.industry && (
                    <div>Industry: {(pair as AccountDuplicate).account2.industry}</div>
                  )}
                  {(pair as AccountDuplicate).account2.website && (
                    <div>Website: {(pair as AccountDuplicate).account2.website}</div>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-3)" }}>
                  {(pair as ContactDuplicate).contact2.firstName} {(pair as ContactDuplicate).contact2.lastName}
                </div>
                <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                  {(pair as ContactDuplicate).contact2.email && (
                    <div>Email: {(pair as ContactDuplicate).contact2.email}</div>
                  )}
                  {(pair as ContactDuplicate).contact2.phone && (
                    <div>Phone: {(pair as ContactDuplicate).contact2.phone}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Match reason */}
        <div style={{ padding: "var(--space-3)", background: "var(--op-warning-bg)", borderRadius: "var(--radius-sm)", marginBottom: "var(--space-6)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)" }}>
            <AlertCircle size={16} color="var(--op-warning)" />
            <span>
              {isAccount 
                ? `Matched by name similarity (distance: ${(pair as AccountDuplicate).distance})`
                : `Matched by ${(pair as ContactDuplicate).matchReason === "email" ? "email" : "name"}`
              }
            </span>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "flex-end" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose} disabled={isPending}>
            Cancel
          </button>
          <button 
            className="op-btn op-btn--danger op-btn--sm"
            onClick={() => onMerge(primaryId, duplicate.id)}
            disabled={isPending}
          >
            {isPending ? "Merging..." : `Merge into ${isAccount ? (primary as AccountRecord).companyName : (primary as ContactRecord).firstName}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function DuplicatesPage() {
  useTranslation();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"account" | "contact">("account");
  const [selectedPair, setSelectedPair] = useState<AccountDuplicate | ContactDuplicate | null>(null);

  const { data: accountData, isLoading: loadingAccounts } = useQuery<{ duplicates: AccountDuplicate[] }>({
    queryKey: ["account-duplicates"],
    queryFn: fetchAccountDuplicates,
  });

  const { data: contactData, isLoading: loadingContacts } = useQuery<{ duplicates: ContactDuplicate[] }>({
    queryKey: ["contact-duplicates"],
    queryFn: fetchContactDuplicates,
  });

  const mergeAccountMutation = useMutation({
    mutationFn: (body: { primaryId: string; duplicateId: string }) => mergeAccounts(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["account-duplicates"] });
      setSelectedPair(null);
    },
  });

  const mergeContactMutation = useMutation({
    mutationFn: (body: { primaryId: string; duplicateId: string }) => mergeContacts(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contact-duplicates"] });
      setSelectedPair(null);
    },
  });

  const duplicates = activeTab === "account" 
    ? (accountData?.duplicates ?? []) 
    : (contactData?.duplicates ?? []);
  const isLoading = activeTab === "account" ? loadingAccounts : loadingContacts;
  const mergeMutation = activeTab === "account" ? mergeAccountMutation : mergeContactMutation;

  return (
    <ListPageLayout
      title="Duplicate Records"
      subtitle="Find and merge duplicate accounts and contacts"
      icon={Users}
      isLoading={false}
    >
      {/* Tabs */}
      <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-6)", borderBottom: "1px solid var(--op-border)", paddingBottom: "var(--space-3)" }}>
        <button
          className={`op-btn op-btn--sm ${activeTab === "account" ? "op-btn--primary" : "op-btn--ghost"}`}
          onClick={() => setActiveTab("account")}
        >
          <Building2 size={16} style={{ marginRight: "var(--space-2)" }} />
          Accounts ({accountData?.duplicates.length ?? 0})
        </button>
        <button
          className={`op-btn op-btn--sm ${activeTab === "contact" ? "op-btn--primary" : "op-btn--ghost"}`}
          onClick={() => setActiveTab("contact")}
        >
          <Users size={16} style={{ marginRight: "var(--space-2)" }} />
          Contacts ({contactData?.duplicates.length ?? 0})
        </button>
      </div>

      {/* Content */}
      {isLoading ? (
        <div style={{ padding: "3rem", textAlign: "center" }}>
          <div className="op-spinner" />
        </div>
      ) : duplicates.length === 0 ? (
        <div style={{ padding: "3rem", textAlign: "center" }}>
          <CheckCircle2 size={48} color="var(--op-success)" style={{ marginBottom: "1rem" }} />
          <h3 style={{ marginBottom: "0.5rem" }}>No duplicates found</h3>
          <p style={{ color: "var(--op-muted)" }}>
            Great! All {activeTab === "account" ? "accounts" : "contacts"} are unique.
          </p>
        </div>
      ) : (
        <div className="op-grid--1" style={{ gap: "var(--space-4)" }}>
          {duplicates.map((pair, index) => (
            <div
              key={index}
              className="op-section-card"
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto 1fr",
                alignItems: "center",
                gap: "var(--space-6)",
              }}
            >
              {/* Record 1 */}
              <div>
                {activeTab === "account" ? (
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: "var(--space-1)" }}>
                      {(pair as AccountDuplicate).account1.companyName}
                    </div>
                    <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                      {(pair as AccountDuplicate).account1.industry}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: "var(--space-1)" }}>
                      {(pair as ContactDuplicate).contact1.firstName} {(pair as ContactDuplicate).contact1.lastName}
                    </div>
                    <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                      {(pair as ContactDuplicate).contact1.email}
                    </div>
                  </div>
                )}
              </div>

              {/* Merge arrow */}
              <div style={{ textAlign: "center", color: "var(--op-muted)" }}>
                <div style={{ fontSize: "var(--text-xs)", marginBottom: "var(--space-1)" }}>
                  {(pair as AccountDuplicate).distance !== undefined 
                    ? `Similarity: ${100 - (pair as AccountDuplicate).distance * 20}%`
                    : `Matched by ${(pair as ContactDuplicate).matchReason}`
                  }
                </div>
                <div style={{ fontSize: "var(--text-xl)" }}>→</div>
              </div>

              {/* Record 2 */}
              <div>
                {activeTab === "account" ? (
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: "var(--space-1)" }}>
                      {(pair as AccountDuplicate).account2.companyName}
                    </div>
                    <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                      {(pair as AccountDuplicate).account2.industry}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: "var(--space-1)" }}>
                      {(pair as ContactDuplicate).contact2.firstName} {(pair as ContactDuplicate).contact2.lastName}
                    </div>
                    <div style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                      {(pair as ContactDuplicate).contact2.email}
                    </div>
                  </div>
                )}
              </div>

              {/* Merge button */}
              <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", marginTop: "var(--space-3)", paddingTop: "var(--space-3)", borderTop: "1px solid var(--op-border)" }}>
                <button
                  className="op-btn op-btn--primary op-btn--sm"
                  onClick={() => setSelectedPair(pair)}
                >
                  Review & Merge
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Merge Dialog */}
      {selectedPair && (
        <MergeDialog
          pair={selectedPair}
          type={activeTab}
          onClose={() => setSelectedPair(null)}
          onMerge={(primaryId, duplicateId) => {
            if (activeTab === "account") {
              mergeAccountMutation.mutate({ primaryId, duplicateId });
            } else {
              mergeContactMutation.mutate({ primaryId, duplicateId });
            }
          }}
          isPending={mergeMutation.isPending}
        />
      )}
    </ListPageLayout>
  );
}
