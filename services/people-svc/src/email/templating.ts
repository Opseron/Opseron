import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { pool } from "../db.js";

type TemplateRow = {
  name: string; version: number; subject: string; html: string; created_at: string;
};

type RenderOptions = {
  locale?: string; tenantId?: string; trackingId?: string;
};

function resolveAssetRoot(subdir: string): string {
  const prodPath = path.resolve(process.cwd(), "email_assets", subdir);
  if (existsSync(prodPath)) return prodPath;
  return path.resolve(process.cwd(), "src", subdir);
}

const EMAIL_ROOT = resolveAssetRoot("emails");
const LEGACY_TEMPLATE_ROOT = resolveAssetRoot("templates");
const DEFAULT_LOCALE = "en";

let partialsRegistered = false;

function escapeHtml(value: unknown): string {
  const raw = String(value ?? "");
  return raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;").replaceAll("'", "&#39;");
}

function ensureSafeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "#";
    return parsed.toString();
  } catch { return "#"; }
}

function toText(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function readJson(filePath: string): Promise<Record<string, unknown>> {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw) as Record<string, unknown>;
}

function getByPath(obj: Record<string, unknown>, key: string): string {
  const value = key.split(".").reduce<unknown>((acc, part) => {
    if (typeof acc !== "object" || acc === null) return undefined;
    return (acc as Record<string, unknown>)[part];
  }, obj);
  if (typeof value === "string") return value;
  return key;
}

async function registerPartials(): Promise<void> {
  if (partialsRegistered) return;
  const partialDir = path.join(EMAIL_ROOT, "partials");
  const files = await fs.readdir(partialDir).catch(() => []);
  for (const file of files) {
    if (!file.endsWith(".hbs")) continue;
    const name = file.replace(/\.hbs$/, "");
    const content = await fs.readFile(path.join(partialDir, file), "utf8");
    Handlebars.registerPartial(name, content);
  }
  partialsRegistered = true;
}

export async function getTenantTheme(tenantId?: string): Promise<{ brandName: string; primaryColor: string; logoUrl: string }> {
  const defaultTheme = {
    brandName: process.env["EMAIL_FROM_NAME"] ?? "Opseron",
    primaryColor: "#2563eb",
    logoUrl: process.env["EMAIL_LOGO_URL"] ?? "https://app.opseron.com/Logo.png",
  };
  if (!tenantId) return defaultTheme;
  return defaultTheme;
}

async function getTemplateOverride(templateName: string): Promise<TemplateRow | null> {
  const { rows } = await pool.query<TemplateRow>(
    `SELECT name, version, subject, html, created_at
     FROM notification_email_templates
     WHERE name = $1 ORDER BY version DESC LIMIT 1`,
    [templateName],
  );
  return rows[0] ?? null;
}

async function loadTemplateFile(templateName: string): Promise<{ subject: string; body: string }> {
  const primaryPath = path.join(EMAIL_ROOT, "templates", `${templateName}.hbs`);
  const fallbackPath = path.join(LEGACY_TEMPLATE_ROOT, `${templateName}.hbs`);
  const raw = await fs.readFile(primaryPath, "utf8").catch(async () => fs.readFile(fallbackPath, "utf8"));
  const lines = raw.split(/\r?\n/);
  const first = lines[0]?.trim() ?? "";
  if (first.toLowerCase().startsWith("subject:")) {
    return { subject: first.slice("subject:".length).trim(), body: lines.slice(1).join("\n").trim() };
  }
  return { subject: templateName.replaceAll("_", " "), body: raw };
}

export function withTracking(html: string, trackingId: string, tenantId?: string): string {
  const apiBase = (process.env["PUBLIC_API_BASE_URL"] ?? "https://app.opseron.com").replace(/\/$/, "");
  const tenantParam = tenantId ? `?tenant=${encodeURIComponent(tenantId)}` : "";
  const pixel = `<img src="${apiBase}/api/notifications/email/open/${encodeURIComponent(trackingId)}${tenantParam}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />`;
  const trackedLinks = html.replace(/href="([^"]+)"/g, (_m, url: string) => {
    const decoded = url.replace(/&#x3D;/gi, "=").replace(/&amp;/gi, "&").replace(/&#39;/gi, "'").replace(/&quot;/gi, '"').replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
    const safe = ensureSafeUrl(decoded);
    const wrapped = `${apiBase}/api/notifications/email/click?id=${encodeURIComponent(trackingId)}&url=${encodeURIComponent(safe)}${tenantParam}`;
    return `href="${wrapped}"`;
  });
  return trackedLinks.includes("</body>") ? trackedLinks.replace("</body>", `${pixel}</body>`) : `${trackedLinks}${pixel}`;
}

export async function renderTemplate(
  templateName: string, data: Record<string, unknown>, options?: RenderOptions,
): Promise<{ html: string; subject: string; text: string }> {
  await registerPartials();
  const locale = options?.locale ?? DEFAULT_LOCALE;
  const localePath = path.join(EMAIL_ROOT, "locales", `${locale}.json`);
  const fallbackLocalePath = path.join(EMAIL_ROOT, "locales", `${DEFAULT_LOCALE}.json`);
  const messages = await readJson(localePath).catch(async () => readJson(fallbackLocalePath));
  const theme = await getTenantTheme(options?.tenantId);

  const previousHelper = Handlebars.helpers["t"];
  Handlebars.unregisterHelper("t");
  Handlebars.registerHelper("t", (key: string) => getByPath(messages, key));

  let bodyHtml: string;
  let subject: string;
  const dbOverride = await getTemplateOverride(templateName).catch(() => null);
  if (dbOverride) {
    subject = dbOverride.subject;
    bodyHtml = Handlebars.compile(dbOverride.html, { noEscape: false })({ ...data, theme });
  } else {
    const loaded = await loadTemplateFile(templateName);
    subject = Handlebars.compile(loaded.subject, { noEscape: false })({ ...data, theme });
    bodyHtml = Handlebars.compile(loaded.body, { noEscape: false })({ ...data, theme });
  }

  const layoutRaw = await fs.readFile(path.join(EMAIL_ROOT, "layouts", "base.hbs"), "utf8");
  const fullHtml = Handlebars.compile(layoutRaw, { noEscape: false })({ theme, locale, body: new Handlebars.SafeString(bodyHtml), year: new Date().getFullYear() });

  const trackedHtml = options?.trackingId ? withTracking(fullHtml, options.trackingId, options.tenantId) : fullHtml;
  const text = toText(trackedHtml);

  if (previousHelper) {
    Handlebars.unregisterHelper("t");
    Handlebars.registerHelper("t", previousHelper);
  }

  return { html: trackedHtml, subject: escapeHtml(subject), text };
}

export async function previewTemplate(
  templateName: string, mockData: Record<string, unknown>, options?: RenderOptions,
): Promise<string> {
  const rendered = await renderTemplate(templateName, mockData, options);
  return rendered.html;
}
