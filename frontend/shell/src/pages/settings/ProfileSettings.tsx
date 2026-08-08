import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@shared/contexts/AuthContext";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { SUPPORTED_LANGUAGES, setLanguage } from "@shared/src/i18n";

export default function ProfileSettings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  // Track whether we've seeded the form from the server once — prevents
  // the profile re-fetch from overwriting in-progress edits or resetting
  // the language the user just changed.
  const profileSeeded = useRef(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const { data: profile, isLoading } = useQuery({
    queryKey: ["users", "me"],
    queryFn: () => api.get("/api/users/me").then(r => r.data),
    enabled: !!user,
    // Don't retry on 400 — it means the tenant header is still missing
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 400 || status === 401) return false;
      return failureCount < 2;
    },
    // Give the tenant ID a moment to settle before the first fetch
    staleTime: 0 });

  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", jobTitle: "", timezone: "UTC", avatarUrl: "", preferredLanguage: "en", preferredLocale: "en-US" });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });

  React.useEffect(() => {
    // Only seed the form once from the server — subsequent profile invalidations
    // (e.g. after a save) should not reset fields the user may be editing,
    // and must not overwrite the language the user just selected.
    if (profile && !profileSeeded.current) {
      profileSeeded.current = true;
      const lang = profile.preferredLanguage ?? "en";
      const rawAvatarUrl: string = profile.avatarUrl ?? "";

      // avatarUrl may be a fileId (UUID) stored from the new upload flow,
      // or a legacy full URL. Detect by checking if it looks like a UUID.
      const isFileId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawAvatarUrl);

      setForm({
        firstName: profile.firstName && !profile.firstName.includes("@")
          ? profile.firstName
          : (user?.firstName ?? profile.firstName ?? ""),
        lastName: profile.lastName || user?.lastName || "",
        phone: profile.phone ?? "",
        jobTitle: profile.jobTitle ?? profile.title ?? "",
        timezone: profile.timezone ?? "UTC",
        avatarUrl: rawAvatarUrl,
        preferredLanguage: lang,
        preferredLocale: profile.preferredLocale ?? "en-US" });

      if (isFileId) {
        // Resolve the fileId to a fresh presigned GET URL
        api.get(`/api/files/${rawAvatarUrl}/download`)
          .then(r => {
            const url = (r.data as { downloadUrl: string }).downloadUrl;
            setAvatarPreview(url);
          })
          .catch(() => setAvatarPreview(null));
      } else {
        setAvatarPreview(rawAvatarUrl || null);
      }

      // Apply the persisted language from the DB on first load only,
      // but only if the user hasn't already set a language in localStorage.
      // localStorage is the user's explicit choice and must not be overridden.
      if (!localStorage.getItem("i18n_language")) {
        setLanguage(lang);
      }
    }
  }, [profile, user?.firstName, user?.lastName]);

  const updateProfile = useMutation({
    mutationFn: (data: typeof form) => api.patch("/api/users/me", data).then(r => r.data),
    onSuccess: (data) => {
      // Do NOT reset profileSeeded — we don't want the form to re-seed and
      // overwrite what the user may currently be editing.
      qc.invalidateQueries({ queryKey: ["users", "me"] });
      if (data.avatarUrl) {
        const isFileId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.avatarUrl);
        if (isFileId) {
          api.get(`/api/files/${data.avatarUrl}/download`).then(r => {
            setAvatarPreview(r.data.downloadUrl || null);
          }).catch(() => setAvatarPreview(null));
        } else {
          setAvatarPreview(data.avatarUrl);
        }
      }
      if (data.preferredLanguage) {
        setLanguage(data.preferredLanguage);
      }
      toast.success(t("settings.profile.saved", "Profile updated successfully"));
    },
    onError: () => toast.error(t("settings.profile.saveFailed", "Failed to update profile")) });

  const changePassword = useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string }) =>
      api.post("/api/auth/change-password", data).then(r => r.data),
    onSuccess: () => {
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      toast.success(t("settings.profile.passwordChanged", "Password changed successfully"));
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? t("settings.profile.passwordChangeFailed", "Failed to change password");
      toast.error(msg);
    } });

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile.mutate(form);
  };

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t("settings.profile.photoTooLarge", "Photo must be under 2 MB"));
      return;
    }

    setAvatarUploading(true);

    try {
      // Convert file to base64
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => { const result = reader.result as string; resolve(result.split(",")[1] ?? result); };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });

      // Upload directly via file-service (server-side S3 upload)
      const { data: uploadData } = await api.post("/api/files/upload", {
        entityType: "avatar",
        entityId: user?.id ?? "unknown",
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        fileContent: base64,
      });

      const { fileId, downloadUrl } = uploadData as { fileId: string; downloadUrl?: string };

      if (downloadUrl) {
        setAvatarPreview(downloadUrl);
      } else {
        // Fallback: resolve download URL from fileId
        const { data: downloadData } = await api.get(`/api/files/${fileId}/download`);
        const publicUrl: string = (downloadData as { downloadUrl: string }).downloadUrl;
        setAvatarPreview(publicUrl);
      }

      setForm(f => ({ ...f, avatarUrl: fileId }));
      toast.success(t("settings.profile.photoUploaded", "Photo uploaded — save your profile to apply"));
    } catch {
      setAvatarPreview(form.avatarUrl || null);
      toast.error(t("settings.profile.photoUploadFailed", "Photo upload failed, please try again"));
    } finally {
      setAvatarUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error(t("settings.profile.passwordMismatch", "New passwords do not match"));
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      toast.error(t("settings.profile.passwordTooShort", "Password must be at least 8 characters"));
      return;
    }
    changePassword.mutate({ currentPassword: passwordForm.currentPassword, newPassword: passwordForm.newPassword });
  };

  const _timezones = [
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

  if (isLoading) return <div className="op-spinner" style={{ margin: "3rem auto" }} />;

  // The user-service auto-creates profiles with email local-part as firstName.
  // Fall back to the auth user's name (from /api/auth/me) which has the real name.
  const displayFirstName = profile?.firstName && !profile.firstName.includes("@")
    ? profile.firstName
    : (user?.firstName ?? profile?.firstName ?? "");
  const displayLastName = profile?.lastName ?? user?.lastName ?? "";
  const initials = `${displayFirstName[0] ?? ""}${displayLastName[0] ?? ""}`.toUpperCase() || "?";

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      {/* Avatar + identity card */}
      <div className="op-section-card">
        <div className="op-section-card__body" style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
          {/* Avatar */}
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div
              onClick={() => fileRef.current?.click()}
              style={{
                width: "5rem", height: "5rem", borderRadius: "9999px",
                background: avatarPreview ? "transparent" : "var(--op-primary-500)",
                color: "#fff",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "1.75rem", fontWeight: 700,
                border: "3px solid var(--op-border)",
                cursor: "pointer", overflow: "hidden" }}
            >
              {avatarPreview
                ? <img src={avatarPreview} alt="Avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                : initials
              }
            </div>
            {/* camera overlay */}
            <div
              onClick={() => fileRef.current?.click()}
              style={{
                position: "absolute", bottom: 0, right: 0,
                width: 22, height: 22, borderRadius: "50%",
                background: "var(--op-primary-600, var(--op-text))",
                border: "2px solid #fff",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer" }}
            >
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
                <path d="M1 5.5A1.5 1.5 0 012.5 4h.382l.724-1.447A1 1 0 014.5 2h7a1 1 0 01.894.553L13.118 4H13.5A1.5 1.5 0 0115 5.5v7A1.5 1.5 0 0113.5 14h-11A1.5 1.5 0 011 12.5v-7z" stroke="white" strokeWidth="1.2"/>
                <circle cx="8" cy="9" r="2.5" stroke="white" strokeWidth="1.2"/>
              </svg>
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleAvatarChange} />
          {/* Name / role / email */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)" }}>
              {displayFirstName} {displayLastName}
            </div>
            <div style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)", marginTop: "0.125rem" }}>
              {profile?.jobTitle || "Administrator"}
            </div>
            <div style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>
              {profile?.email}
            </div>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0 }}>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => fileRef.current?.click()} disabled={avatarUploading}>
              {avatarUploading
                ? t("actions.uploading", "Uploading…")
                : avatarPreview
                  ? t("settings.profile.changePhoto", "Change Photo")
                  : t("settings.profile.uploadPhoto", "Upload Photo")}
            </button>
            {avatarPreview && !avatarUploading && (
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }}
                onClick={() => { setAvatarPreview(null); setForm(f => ({ ...f, avatarUrl: "" })); }}>
                {t("actions.remove", "Remove")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Profile form */}
      <div className="op-section-card">
        <div className="op-section-card__body">
          <form onSubmit={handleProfileSubmit} style={{ display: "grid", gap: "1rem" }}>
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                  {t("settings.profile.firstName", "FIRST NAME")}
                </label>
                <input className="op-input" value={form.firstName}
                  onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} required />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                  {t("settings.profile.lastName", "LAST NAME")}
                </label>
                <input className="op-input" value={form.lastName}
                  onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} required />
              </div>
            </div>

            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                  {t("settings.profile.title", "TITLE")}
                </label>
                <input className="op-input" value={form.jobTitle}
                  onChange={e => setForm(f => ({ ...f, jobTitle: e.target.value }))}
                  placeholder={t("settings.profile.titlePlaceholder", "e.g. System Administrator")} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                  {t("common.phone", "PHONE")}
                </label>
                <input className="op-input" type="tel" value={form.phone}
                  onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="+1 555 000 0000" />
              </div>
            </div>

            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                  {t("common.email", "EMAIL ADDRESS")}
                </label>
                <input className="op-input" value={profile?.email ?? ""} disabled style={{ opacity: 0.7 }} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                  {t("settings.profile.role", "ROLE")}
                </label>
                <input className="op-input" value={profile?.role ? String(profile.role).replace(/_/g, " ") : ""} disabled style={{ opacity: 0.7, textTransform: "capitalize" }} />
              </div>
            </div>

            <div>
              <button type="submit" className="op-btn op-btn--primary" disabled={updateProfile.isPending}>
                {updateProfile.isPending ? t("actions.saving", "Saving…") : t("settings.save", "Save Changes")}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Language & Locale */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.profile.languageLocale", "Language & Locale")}</h3>
        </div>
        <div className="op-section-card__body">
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", maxWidth: "36rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                {t("settings.language", "LANGUAGE")}
              </label>
              <select
                className="op-input"
                value={form.preferredLanguage}
                onChange={e => {
                  const lang = e.target.value;
                  const supported = SUPPORTED_LANGUAGES.find(l => l.code === lang);
                  const newForm = {
                    ...form,
                    preferredLanguage: lang,
                    preferredLocale: supported?.locale ?? form.preferredLocale };
                  setForm(newForm);
                  // Apply immediately so the UI switches right away
                  setLanguage(lang);
                  // Sync to auth service DB so it persists across server restarts
                  api.patch("/api/auth/users/me/language", { preferredLanguage: lang }).catch(() => {});
                  // Only auto-save once the form has been seeded from the server
                  // (firstName will be non-empty). Prevents a 400 on first render.
                  if (profileSeeded.current && newForm.firstName) {
                    updateProfile.mutate(newForm);
                  }
                }}
              >
                {SUPPORTED_LANGUAGES.map(l => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label" style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)" }}>
                {t("settings.locale", "LOCALE")}
              </label>
              <select
                className="op-input"
                value={form.preferredLocale}
                onChange={e => setForm(f => ({ ...f, preferredLocale: e.target.value }))}
              >
                {SUPPORTED_LANGUAGES.map(l => (
                  <option key={l.locale} value={l.locale}>{l.locale}</option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ marginTop: "1rem" }}>
            <button
              type="button"
              className="op-btn op-btn--primary"
              disabled={updateProfile.isPending}
              onClick={() => updateProfile.mutate(form)}
            >
              {updateProfile.isPending ? t("actions.saving", "Saving…") : t("settings.profile.saveLanguage", "Save Language Settings")}
            </button>
          </div>
        </div>
      </div>

      {/* Change password */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("settings.changePassword", "Change Password")}</h3>
        </div>
        <div className="op-section-card__body">
          <form onSubmit={handlePasswordSubmit} style={{ display: "grid", gap: "1rem", maxWidth: "28rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.profile.currentPassword", "Current Password")}</label>
              <input className="op-input" type="password" value={passwordForm.currentPassword}
                onChange={e => setPasswordForm(f => ({ ...f, currentPassword: e.target.value }))}
                required autoComplete="current-password" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.profile.newPassword", "New Password")}</label>
              <input className="op-input" type="password" value={passwordForm.newPassword}
                onChange={e => setPasswordForm(f => ({ ...f, newPassword: e.target.value }))}
                required minLength={8} autoComplete="new-password" />
              <span className="form-hint">{t("settings.profile.passwordHint", "Minimum 8 characters")}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.profile.confirmPassword", "Confirm New Password")}</label>
              <input className="op-input" type="password" value={passwordForm.confirmPassword}
                onChange={e => setPasswordForm(f => ({ ...f, confirmPassword: e.target.value }))}
                required autoComplete="new-password" />
            </div>
            <div>
              <button type="submit" className="op-btn op-btn--primary" disabled={changePassword.isPending}>
                {changePassword.isPending ? t("actions.saving", "Changing…") : t("settings.changePassword", "Change Password")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}