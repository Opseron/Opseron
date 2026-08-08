import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@shared/components/layout/PageHeader";
import { upsertCustom, type ExtensionManifest } from "@shared/extensions";
import { useInstalledExtensions } from "@shared/extensions/useExtensions";
import { sanitizeHtml } from "@shared/utils/sanitizeHtml";
import { Save, Play, FileCode2, ArrowLeft } from "lucide-react";

const STARTER_MANIFEST: ExtensionManifest = {
  id: "acme.hello-world",
  name: "Hello World",
  version: "0.1.0",
  publisher: "Your Org",
  category: "Custom",
  source: "custom",
  description: "A starter custom extension that injects a card into the Account sidebar.",
  iconColor: "var(--op-accent)",
  icon: "Puzzle",
  contributes: {
    slots: [{ slot: "record.account.sidebar", component: "inline" }],
  },
};

const STARTER_CODE = `// Custom extension runtime.
// 'ctx' contains slot context (e.g. { accountId: "..." }).
// Return an HTML string to render. The platform sanitizes nothing — be careful.
function render(ctx) {
  return \`
    <div style="padding:12px;border:1px solid var(--op-border);border-radius:8px;background:var(--op-surface);">
      <div style="font-size:11px;text-transform:uppercase;color:var(--op-muted);letter-spacing:0.5px;font-weight:700">Hello Extension</div>
      <div style="font-size:13px;color:var(--op-text);margin-top:4px">
        Account: \${ctx.accountId ?? "n/a"}
      </div>
    </div>\`;
}`;

export default function ExtensionBuilder() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editingId = params.get("id");

  const { data: installedList = [] } = useInstalledExtensions();

  const existing = useMemo<ExtensionManifest | undefined>(() => {
    if (!editingId) return undefined;
    return installedList.find((e) => e.manifest.id === editingId)?.manifest;
  }, [editingId, installedList]);

  const [manifestJson, setManifestJson] = useState(
    JSON.stringify(existing ?? STARTER_MANIFEST, null, 2),
  );
  const [code, setCode] = useState(existing?.inlineCode ?? STARTER_CODE);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string>("");

  useEffect(() => { setError(null); }, [manifestJson, code]);

  function runPreview() {
    try {
      const fn = new Function("ctx", `${code}\nreturn typeof render === "function" ? render(ctx) : "";`);
      const out = fn({ accountId: "demo-account-123", recordId: "demo" });
      setPreview(typeof out === "string" ? out : "");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function save() {
    try {
      const manifest = JSON.parse(manifestJson) as ExtensionManifest;
      if (!manifest.id || !manifest.name || !manifest.version) {
        throw new Error("Manifest must include id, name, and version.");
      }
      upsertCustom({ ...manifest, source: "custom", inlineCode: code });
      navigate("/developer/extensions/custom");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div style={{ background: "var(--op-bg)", minHeight: "100%" }}>
      <PageHeader
        title={editingId
          ? t("extensions.builderEditTitle", "Edit Custom Extension")
          : t("extensions.builderTitle", "Build Custom Extension")}
        subtitle={t("extensions.builderSubtitle", "Author a JSON manifest plus runtime code, then publish it into your tenant.")}
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate(-1)}>
              <ArrowLeft size={14} style={{ marginRight: 4 }} /> {t("actions.back", "Back")}
            </button>
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={runPreview}>
              <Play size={14} style={{ marginRight: 4 }} /> {t("extensions.preview", "Preview")}
            </button>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={save}>
              <Save size={14} style={{ marginRight: 4 }} /> {t("actions.save", "Save")}
            </button>
          </div>
        }
      />

      <div className="grid-2" style={{ padding: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <Pane title={t("extensions.manifest", "Manifest (JSON)")} icon={<FileCode2 size={14} />}>
          <textarea
            value={manifestJson}
            onChange={(e) => setManifestJson(e.target.value)}
            spellCheck={false}
            style={editorStyle}
          />
        </Pane>
        <Pane title={t("extensions.runtimeCode", "Runtime code")} icon={<FileCode2 size={14} />}>
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            style={editorStyle}
          />
        </Pane>

        <div style={{ gridColumn: "1 / -1" }}>
          {error && (
            <div style={{
              padding: 10, borderRadius: 6,
              background: "var(--op-danger-bg)", color: "var(--op-danger)",
              fontSize: 13, marginBottom: 12, border: "1px solid var(--op-danger)",
            }}>{error}</div>
          )}
          <Pane title={t("extensions.previewPane", "Live preview")} icon={<Play size={14} />}>
            <div style={{ padding: 16, minHeight: 80 }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(preview || "") || `<div style="color:var(--op-muted);font-size:13px">${t("extensions.previewEmpty", "Click Preview to render.")}</div>` }} />
          </Pane>
        </div>
      </div>
    </div>
  );
}

const editorStyle: React.CSSProperties = {
  width: "100%", minHeight: 320, padding: 12,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: 12, lineHeight: 1.55,
  border: "1px solid var(--op-border)", borderRadius: 6,
  background: "var(--op-bg)", color: "var(--op-text)", resize: "vertical",
};

function Pane({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: 8 }}>
      <div style={{
        padding: "10px 14px", borderBottom: "1px solid var(--op-border)",
        display: "flex", alignItems: "center", gap: 8,
        fontSize: 12, fontWeight: 600, color: "var(--op-text)",
      }}>
        {icon} {title}
      </div>
      <div style={{ padding: 12 }}>{children}</div>
    </div>
  );
}