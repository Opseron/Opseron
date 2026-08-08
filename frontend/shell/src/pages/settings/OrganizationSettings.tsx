import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@shared/contexts/AuthContext";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

export default function OrganizationSettings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [_uploadingLogo, setUploadingLogo] = useState(false);

  const { data: tenant, isLoading } = useQuery({
    queryKey: ["tenant"],
    queryFn: () => api.get("/api/auth/tenants/current").then(r => r.data),
    enabled: !!user });
  const { data: domains = [] } = useQuery({
    queryKey: ["tenant-domains"],
    queryFn: () => api.get("/api/auth/tenants/domains").then((r) => r.data as Array<{
      id: string;
      domain: string;
      domain_status: string;
      domain_verification_method: string;
      domain_verified_at: string | null;
    }>),
    enabled: !!user });

  const [form, setForm] = useState({
    name: "", timezone: "UTC", currency: "USD",
    website: "", phone: "", address: "", logoUrl: "" });
  const [newDomain, setNewDomain] = useState("");
  const [domainMethod, setDomainMethod] = useState<"dns_txt" | "file">("dns_txt");

  React.useEffect(() => {
    if (tenant) {
      setForm({
        name: tenant.name ?? "",
        timezone: tenant.timezone ?? "UTC",
        currency: tenant.currency ?? "USD",
        website: tenant.website ?? "",
        phone: tenant.phone ?? "",
        address: tenant.address ?? "",
        logoUrl: tenant.logoUrl ?? "" });
      const url = tenant.logoUrl;
      if (url && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(url)) {
        api.get(`/api/files/${url}/download`).then(r => {
          setLogoPreview(r.data.downloadUrl || null);
        }).catch(() => setLogoPreview(null));
      } else {
        setLogoPreview(url || null);
      }
    }
  }, [tenant]);

  const uploadFile = async (file: File) => {
    setUploadingLogo(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => { const result = reader.result as string; resolve(result.split(",")[1] ?? result); };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const { data: uploadData } = await api.post("/api/files/upload", {
        entityType: "avatar",
        entityId: "org-logo",
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        fileContent: base64,
      });
      const { fileId, downloadUrl } = uploadData as { fileId: string; downloadUrl?: string };
      if (downloadUrl) setLogoPreview(downloadUrl);
      return fileId;
    } catch (err) {
      // Genuine error path: surface logo upload failures for debugging
      // eslint-disable-next-line no-console -- error reporting hook for failed uploads
      console.error("Logo upload failed:", err);
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(apiError ?? t("settings.org.logoUploadFailed", "Logo upload failed. Please try again."));
      throw err;
    } finally {
      setUploadingLogo(false);
    }
  };

  const updateTenant = useMutation({
    mutationFn: async (data: typeof form) => {
      let finalLogoUrl = data.logoUrl;
      if (finalLogoUrl && finalLogoUrl.startsWith("data:")) {
        const fileInput = fileRef.current;
        if (fileInput && fileInput.files && fileInput.files[0]) {
          finalLogoUrl = await uploadFile(fileInput.files[0]);
        }
      }
      return api.patch("/api/auth/tenants/current", { ...data, logoUrl: finalLogoUrl }).then(r => r.data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant"] });
      toast.success(t("settings.org.saved", "Organization settings saved"));
    },
    onError: () => toast.error(t("settings.org.saveFailed", "Failed to save organization settings")) });
  const addDomain = useMutation({
    mutationFn: () => api.post("/api/auth/tenants/domains", { domain: newDomain, verificationMethod: domainMethod }),
    onSuccess: () => {
      setNewDomain("");
      qc.invalidateQueries({ queryKey: ["tenant-domains"] });
      toast.success(t("settings.org.domainAdded", "Domain added"));
    },
    onError: () => toast.error(t("settings.org.domainAddFailed", "Failed to add domain")) });
  const reverifyDomain = useMutation({
    mutationFn: (id: string) => api.post(`/api/auth/tenants/domains/${id}/reverify`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-domains"] });
      toast.success(t("settings.org.domainReverifyQueued", "Domain re-verification started"));
    },
    onError: () => toast.error(t("settings.org.domainReverifyFailed", "Failed to re-verify domain")) });
  const removeDomain = useMutation({
    mutationFn: (id: string) => api.delete(`/api/auth/tenants/domains/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-domains"] });
      toast.success(t("settings.org.domainRemoved", "Domain removed"));
    },
    onError: () => toast.error(t("settings.org.domainRemoveFailed", "Failed to remove domain")) });

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error(t("settings.org.logoTooLarge", "Logo must be under 10 MB")); return; }
    const reader = new FileReader();
    reader.onload = ev => {
      const dataUrl = ev.target?.result as string;
      setLogoPreview(dataUrl);
      setForm(f => ({ ...f, logoUrl: dataUrl }));
    };
    reader.readAsDataURL(file);
  }

  const currencies = [
    "MAD", "USD", "EUR", "GBP", "AED", "SAR", "QAR", "KWD", "BHD", "OMR",
    "DZD", "TND", "EGP", "LYD", "MRU",
    "NGN", "KES", "GHS", "XOF", "XAF", "ZAR", "MUR", "SZL", "BWP", "NAD",
    "ETB", "TZS", "UGX", "RWF", "BIF", "DJF", "KMF", "STN", "CVE",
    "SGD", "JPY", "AUD", "CAD", "CHF", "CNY", "INR", "BRL", "ZAR",
  ];
  const timezones = [
    "Africa/Casablanca", "Africa/Algiers", "Africa/Tunis", "Africa/Cairo",
    "Africa/Tripoli", "Africa/Nouakchott",
    "Asia/Dubai", "Asia/Riyadh", "Asia/Kuwait", "Asia/Bahrain", "Asia/Qatar",
    "Asia/Muscat", "Asia/Beirut", "Asia/Amman", "Asia/Baghdad",
    "UTC", "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Madrid",
    "Europe/Rome", "Europe/Amsterdam",
    "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
    "America/Toronto", "America/Sao_Paulo",
    "Asia/Singapore", "Asia/Tokyo", "Asia/Shanghai", "Asia/Kolkata", "Australia/Sydney",
  ];

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "3rem auto" }} />;
  const storageUsedBytes = Number(tenant?.storageUsedBytes ?? 0);
  const maxStorageBytes = tenant?.maxStorageBytes ? Number(tenant.maxStorageBytes) : null;
  const storagePct = maxStorageBytes ? Math.min(100, Math.round((storageUsedBytes / maxStorageBytes) * 100)) : 0;

  return (
    <div className="op-page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "1rem 1.25rem", background: "#fff", border: "1px solid var(--op-border)", borderRadius: "4px", boxShadow: "0 1px 2px rgba(0,0,0,0.05)", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)", margin: 0 }}>{t("settings.org.title", "Organization Settings")}</h1>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "0.125rem 0 0" }}>{t("settings.subtitles.organization", "Company details and branding")}</p>
        </div>
      </div>

      <div style={{ maxWidth: "52rem" }}>
        <div className="op-section-card slds-card">
          <div className="op-section-card__header slds-card__header"><h3 className="op-section-card__title">{t("settings.org.profile", "Organization Profile")}</h3></div>
          <div className="op-section-card__body">
            <form onSubmit={e => { e.preventDefault(); updateTenant.mutate(form); }} style={{ display: "grid", gap: "1rem" }} className="slds-form">

              {/* Logo upload */}
              <div className="op-form-group slds-form-element">
                <label className="op-form-label slds-form-element__label">{t("settings.org.logo", "Organization Logo")}</label>
                <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                  <div
                    onClick={() => fileRef.current?.click()}
                    style={{
                      width: 72, height: 72, borderRadius: 10,
                      border: "2px dashed var(--op-border)",
                      background: "var(--op-surface-raised)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      cursor: "pointer", overflow: "hidden", flexShrink: 0 }}
                  >
                    {logoPreview
                      ? <img src={logoPreview} alt="Logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                      : <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-text-muted)" strokeWidth="1.5">
                          <rect x="3" y="3" width="18" height="18" rx="3"/>
                          <circle cx="8.5" cy="8.5" r="1.5"/>
                          <path d="M21 15l-5-5L5 21"/>
                        </svg>
                    }
                  </div>
<div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
                    <button type="button" className="op-btn op-btn--neutral op-btn--sm" onClick={() => fileRef.current?.click()}>
                      {logoPreview ? t("settings.org.changeLogo", "Change Logo") : t("settings.org.uploadLogo", "Upload Logo")}
                    </button>
                    {logoPreview && (
                      <button type="button" className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }}
                        onClick={() => { setLogoPreview(null); setForm(f => ({ ...f, logoUrl: "" })); }}>
                        {t("actions.remove", "Remove")}
                      </button>
                    )}
                    <span style={{ fontSize: "0.75rem", color: "var(--op-text-muted)" }}>{t("settings.org.logoHint", "PNG, JPG or SVG · max 10 MB")}</span>
                  </div>
                </div>
                <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleLogoChange} />
              </div>

              <div className="op-form-field">
                <label className="op-form-field__label">{t("onboarding.organization.orgName", "Organization Name")} <span style={{ color: "var(--op-danger-500)" }}>*</span></label>
                <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
<div className="op-form-grid op-grid--2">
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("onboarding.organization.currency", "Default Currency")}</label>
                  <select className="op-select" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                    {currencies.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("onboarding.organization.timezone", "Default Timezone")}</label>
                  <select className="op-select" value={form.timezone} onChange={e => setForm(f => ({ ...f, timezone: e.target.value }))}>
                    {timezones.map(tz => <option key={tz} value={tz}>{tz}</option>)}
                  </select>
                </div>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("onboarding.organization.website", "Website")}</label>
                <input className="op-input" type="url" value={form.website} onChange={e => setForm(f => ({ ...f, website: e.target.value }))} placeholder="https://example.com" />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("onboarding.organization.phone", "Phone")}</label>
                <input className="op-input" type="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("onboarding.organization.address", "Address")}</label>
                <textarea className="op-input" value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} rows={3} />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="op-btn op-btn--primary" disabled={updateTenant.isPending}>
                  {updateTenant.isPending ? t("actions.saving", "Saving…") : t("settings.save", "Save Changes")}
                </button>
              </div>
            </form>
          </div>
        </div>
        <div className="op-section-card" style={{ marginTop: "1rem" }}>
          <div className="op-section-card__header"><h3 className="op-section-card__title">{t("settings.tier_status_section", "Tier status")}</h3></div>
          <div className="op-section-card__body">
            <p>{t("settings.org.currentTier", "Current tier")}: <strong>{tenant?.tier ?? "free"}</strong></p>
            <p>{t("settings.org.subscriptionStatus", "Subscription")}: <strong>{tenant?.subscriptionStatus ?? "unknown"}</strong></p>
            <div style={{ marginTop: "0.75rem" }}>
              <div style={{ marginBottom: "0.25rem" }}>
                {t("settings.org.storageUsage", "Storage usage")}: {storagePct}% ({Math.round(storageUsedBytes / (1024 * 1024))} MB)
              </div>
              <div style={{ height: "0.5rem", background: "var(--op-border-light)", borderRadius: "9999px", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${storagePct}%`, background: "var(--op-accent)" }} />
              </div>
            </div>
            <p style={{ marginTop: "0.75rem" }}>
              {t("settings.org.userUsage", "Users")}: {tenant?.activeUserCount ?? 0}/{tenant?.maxUsers ?? t("settings.org.unlimited", "unlimited")}
            </p>
          </div>
        </div>
        <div className="op-section-card" style={{ marginTop: "1rem" }}>
          <div className="op-section-card__header"><h3 className="op-section-card__title">{t("settings.org.domainManagement", "Domain management")}</h3></div>
          <div className="op-section-card__body">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 12rem 8rem", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <input className="op-input" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="erp.example.com" />
              <select className="op-select" value={domainMethod} onChange={(e) => setDomainMethod((e.target.value as "dns_txt" | "file"))}>
                <option value="dns_txt">DNS TXT</option>
                <option value="file">File</option>
              </select>
              <button type="button" className="op-btn op-btn--primary" onClick={() => addDomain.mutate()} disabled={!newDomain || addDomain.isPending}>
                {t("settings.org.addDomain", "Add domain")}
              </button>
            </div>
            <div style={{ display: "grid", gap: "0.5rem" }}>
              {domains.map((d) => (
                <article key={d.id} className="op-section-card" style={{ padding: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                    <div>
                      <strong>{d.domain}</strong>
                      <p style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{d.domain_status} · {d.domain_verification_method}</p>
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      {(d.domain_status === "failed" || d.domain_status === "pending_verification") && (
                        <button type="button" className="op-btn op-btn--neutral" onClick={() => reverifyDomain.mutate(d.id)}>
                          {t("settings.org.reverify", "Re-verify")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="op-btn op-btn--ghost" style={{ color: "var(--op-danger-500)" }}
                        onClick={() => {
                          if (!window.confirm(t("domain.confirm_remove_domain", "Remove this domain?"))) return;
                          removeDomain.mutate(d.id);
                        }}
                      >
                        {t("settings.org.removeDomain", "Remove")}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

