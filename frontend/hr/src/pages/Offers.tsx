import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSignature, X } from "lucide-react";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface Applicant {
  id: string;
  name: string;
  email: string;
  jobPostingId: string;
}

interface JobPosting {
  id: string;
  title: string;
  status: string;
}

interface Offer {
  id: string;
  applicantId: string;
  jobPostingId: string | null;
  offerDate: string | null;
  offerLetterUrl: string | null;
  baseSalary: string | null;
  currency: string;
  status: string;
  requiredApprovalLevel: number;
  approvalLevel: number;
  expiresAt: string | null;
  decision: string | null;
  createdAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  pending_approval: "op-badge--warning",
  approved: "op-badge--info",
  sent: "op-badge--primary",
  accepted: "op-badge--success",
  rejected: "op-badge--danger",
  withdrawn: "op-badge--neutral",
};

const TERMINAL = new Set(["accepted", "rejected", "withdrawn"]);

const EMPTY_OFFER = {
  applicantId: "",
  jobPostingId: "",
  baseSalary: "",
  currency: "USD",
  requiredApprovalLevel: "1",
  offerDate: "",
};

export default function Offers() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_OFFER);

  const { data: offers = [], isLoading, isError, refetch } = useQuery<Offer[]>({
    queryKey: ["hr-offers"],
    queryFn: () => api.get("/api/hr/offers").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.offers ?? []),
  });

  const { data: applicants = [] } = useQuery<Applicant[]>({
    queryKey: ["hr-applicants"],
    queryFn: () => api.get("/api/hr/applicants").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? []),
  });

  const { data: jobPostings = [] } = useQuery<JobPosting[]>({
    queryKey: ["hr-job-postings"],
    queryFn: () => api.get("/api/hr/job-postings").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.jobPostings ?? []),
  });

  const applicantById = new Map(applicants.map(a => [a.id, a]));
  const postingById = new Map(jobPostings.map(jp => [jp.id, jp]));

  const invalidate = () => qc.invalidateQueries({ queryKey: ["hr-offers"] });

  const createOffer = useMutation({
    mutationFn: (data: typeof EMPTY_OFFER) =>
      api.post("/api/hr/offers", {
        applicantId: data.applicantId,
        jobPostingId: data.jobPostingId || undefined,
        baseSalary: data.baseSalary || undefined,
        currency: data.currency,
        requiredApprovalLevel: Number(data.requiredApprovalLevel) || 1,
        offerDate: data.offerDate || undefined,
        status: "draft",
      }),
    onSuccess: () => {
      invalidate();
      toast.success(t("hr.offerCreated", "Offer created"));
      setForm(EMPTY_OFFER);
      setShowCreate(false);
    },
    onError: () => toast.error(t("hr.offerCreateError", "Failed to create offer")),
  });

  const action = useMutation({
    mutationFn: ({ id, act }: { id: string; act: string }) => api.post(`/api/hr/offers/${id}/${act}`),
    onSuccess: (res, vars) => {
      invalidate();
      if (vars.act === "accept") {
        const data = res.data as { hired?: { employeeNumber?: string } };
        if (data?.hired?.employeeNumber) {
          toast.success(t("hr.offerAcceptedEmployee", "Offer accepted — employee created") + ` (${data.hired.employeeNumber})`);
        } else {
          toast.success(t("hr.offerAccepted", "Offer accepted"));
        }
      } else {
        toast.success(t(`hr.offer_${vars.act}`, `Offer ${vars.act.replace(/_/g, " ")}`));
      }
    },
    onError: () => toast.error(t("hr.offerActionError", "Action failed")),
  });

  function runAction(id: string, act: string) {
    action.mutate({ id, act });
  }

  function offerSalary(o: Offer): string {
    if (!o.baseSalary) return "—";
    return `${o.currency ?? "USD"} ${Number(o.baseSalary).toLocaleString()}`;
  }

  const sorted = [...offers].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <div className="op-title-row">
            <FileSignature size={18} color="var(--op-accent)" />
            <h1 className="op-page-title">{t("hr.offers", "Offers")}</h1>
          </div>
          <p className="op-page-subtitle">{t("hr.offersSubtitle", "Create and manage employment offers")}</p>
        </div>
        <div className="op-header-actions">
          <span className="op-badge op-badge--neutral">{offers.length} offers</span>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>
            + {t("hr.newOffer", "New Offer")}
          </button>
        </div>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {isError && (
        <div className="op-alert op-alert--danger">
          {t("hr.offersLoadError", "Failed to load offers")}{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => refetch()}>
            {t("actions.retry", "Retry")}
          </button>
        </div>
      )}

      {!isLoading && !isError && (
        <div className="op-section-card">
          {sorted.length === 0 ? (
            <div className="op-empty" style={{ padding: "var(--op-space-12)" }}>
              <div className="op-empty-icon"><FileSignature size={26} strokeWidth={1.5} color="var(--op-accent)" /></div>
              <div className="op-empty-title">{t("hr.noOffers", "No offers yet")}</div>
              <div className="op-empty-desc">{t("hr.noOffersDesc", "Create your first offer for a candidate")}</div>
              <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: "var(--op-space-4)" }} onClick={() => setShowCreate(true)}>
                + {t("hr.newOffer", "New Offer")}
              </button>
            </div>
          ) : (
            <div className="op-table-wrapper">
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("hr.applicant", "Applicant")}</th>
                    <th>{t("hr.jobPosting", "Job Posting")}</th>
                    <th>{t("hr.offerSalary", "Base Salary")}</th>
                    <th>{t("hr.offerDate", "Offer Date")}</th>
                    <th>{t("common.status", "Status")}</th>
                    <th>{t("common.actions", "Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map(o => {
                    const applicant = applicantById.get(o.applicantId);
                    const posting = o.jobPostingId ? postingById.get(o.jobPostingId) : undefined;
                    const isTerminal = TERMINAL.has(o.status);
                    return (
                      <tr key={o.id}>
                        <td style={{ fontWeight: 600, color: "var(--op-accent)" }}>{applicant?.name ?? o.applicantId}</td>
                        <td style={{ color: "var(--op-muted)" }}>{posting?.title ?? "—"}</td>
                        <td style={{ color: "var(--op-muted)" }}>{offerSalary(o)}</td>
                        <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                          {o.offerDate ? format(new Date(o.offerDate), "MMM d, yyyy") : "—"}
                        </td>
                        <td>
                          <span className={`op-badge ${STATUS_BADGE[o.status] || "op-badge--neutral"}`}>
                            {o.status.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td>
                          {isTerminal ? (
                            <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                              {t("hr.terminalOffer", "No actions available")}
                            </span>
                          ) : (
                            <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                              {o.status === "draft" && (
                                <button className="op-btn op-btn--primary op-btn--xs" disabled={action.isPending} onClick={() => runAction(o.id, "submit")}>
                                  {t("hr.submit", "Submit")}
                                </button>
                              )}
                              {o.status === "pending_approval" && (
                                <button className="op-btn op-btn--primary op-btn--xs" disabled={action.isPending} onClick={() => runAction(o.id, "approve")}>
                                  {t("hr.approve", "Approve")}
                                </button>
                              )}
                              {o.status === "approved" && (
                                <button className="op-btn op-btn--primary op-btn--xs" disabled={action.isPending} onClick={() => runAction(o.id, "send")}>
                                  {t("hr.send", "Send")}
                                </button>
                              )}
                              {o.status === "sent" && (
                                <>
                                  <button className="op-btn op-btn--primary op-btn--xs" disabled={action.isPending} onClick={() => runAction(o.id, "accept")}>
                                    {t("hr.accept", "Accept")}
                                  </button>
                                  <button className="op-btn op-btn--danger op-btn--xs" disabled={action.isPending} onClick={() => runAction(o.id, "reject")}>
                                    {t("hr.reject", "Reject")}
                                  </button>
                                  <button className="op-btn op-btn--secondary op-btn--xs" disabled={action.isPending} onClick={() => runAction(o.id, "withdraw")}>
                                    {t("hr.withdraw", "Withdraw")}
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Offer Modal */}
      {showCreate && (
        <div className="op-overlay" onClick={() => setShowCreate(false)}>
          <div
            className="op-card"
            style={{ maxWidth: "32rem", width: "100%", maxHeight: "90vh", overflowY: "auto", margin: "2rem auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.newOffer", "New Offer")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setShowCreate(false)} aria-label="Close"><X size={14} /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); createOffer.mutate(form); }}>
              <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.applicant", "Applicant")} <span className="op-form-field__req">*</span></label>
                  <select className="op-select" required value={form.applicantId} onChange={e => setForm(f => ({ ...f, applicantId: e.target.value }))}>
                    <option value="">{t("hr.selectApplicant", "Select applicant…")}</option>
                    {applicants.map(a => (
                      <option key={a.id} value={a.id}>{a.name} ({a.email})</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.jobPosting", "Job Posting")}</label>
                  <select className="op-select" value={form.jobPostingId} onChange={e => setForm(f => ({ ...f, jobPostingId: e.target.value }))}>
                    <option value="">{t("common.none", "None")}</option>
                    {jobPostings.map(jp => (
                      <option key={jp.id} value={jp.id}>{jp.title} ({jp.status})</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-grid op-form-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.baseSalary", "Base Salary")}</label>
                    <input type="number" min={0} className="op-input" value={form.baseSalary} onChange={e => setForm(f => ({ ...f, baseSalary: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.currency", "Currency")}</label>
                    <select className="op-select" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                      <option value="MAD">MAD</option>
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.approvalLevel", "Required Approval Level")}</label>
                    <input type="number" min={1} className="op-input" value={form.requiredApprovalLevel} onChange={e => setForm(f => ({ ...f, requiredApprovalLevel: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.offerDate", "Offer Date")}</label>
                    <input type="date" className="op-input" value={form.offerDate} onChange={e => setForm(f => ({ ...f, offerDate: e.target.value }))} />
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", padding: "var(--op-space-4)", borderTop: "1px solid var(--op-border)" }}>
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowCreate(false)}>
                  {t("common.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createOffer.isPending}>
                  {createOffer.isPending ? t("actions.saving", "Saving…") : t("hr.createOffer", "Create Offer")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
