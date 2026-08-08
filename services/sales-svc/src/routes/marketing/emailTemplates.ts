import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingEmailTemplatesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const emailTemplatesRouter = Router();

const createTemplateSchema = z.object({
  name: z.string().min(1),
  category: z.enum(["newsletter", "promotional", "transactional", "event"]).optional(),
  html: z.string().optional(),
  textContent: z.string().optional(),
  mergeFields: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        defaultValue: z.string().optional(),
      }),
    )
    .optional(),
  thumbnailUrl: z.string().url().optional(),
});

const updateTemplateSchema = createTemplateSchema.partial();

// GET /email-templates
emailTemplatesRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const templates = await db
      .select()
      .from(marketingEmailTemplatesTable)
      .where(eq(marketingEmailTemplatesTable.tenantId, tenantId));

    return res.json(templates);
  } catch (err) {
    console.error("[marketing-service] GET /email-templates error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /email-templates
emailTemplatesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const userId = req.headers["x-user-id"] as string | undefined;

  try {
    const [template] = await db
      .insert(marketingEmailTemplatesTable)
      .values({
        tenantId,
        name: parsed.data.name,
        category: parsed.data.category,
        html: parsed.data.html,
        textContent: parsed.data.textContent,
        mergeFields: parsed.data.mergeFields,
        thumbnailUrl: parsed.data.thumbnailUrl,
        isSystem: false,
        createdBy: userId ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return res.status(201).json(template);
  } catch (err) {
    console.error("[marketing-service] POST /email-templates error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /email-templates/:id
emailTemplatesRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [template] = await db
      .select()
      .from(marketingEmailTemplatesTable)
      .where(
        and(
          eq(marketingEmailTemplatesTable.id, req.params.id as string),
          eq(marketingEmailTemplatesTable.tenantId, tenantId),
        ),
      );

    if (!template) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.json(template);
  } catch (err) {
    console.error("[marketing-service] GET /email-templates/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /email-templates/:id
emailTemplatesRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateTemplateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updates["name"] = parsed.data.name;
    if (parsed.data.category !== undefined) updates["category"] = parsed.data.category;
    if (parsed.data.html !== undefined) updates["html"] = parsed.data.html;
    if (parsed.data.textContent !== undefined) updates["textContent"] = parsed.data.textContent;
    if (parsed.data.mergeFields !== undefined) updates["mergeFields"] = parsed.data.mergeFields;
    if (parsed.data.thumbnailUrl !== undefined) updates["thumbnailUrl"] = parsed.data.thumbnailUrl;

    const [updated] = await db
      .update(marketingEmailTemplatesTable)
      .set(updates)
      .where(
        and(
          eq(marketingEmailTemplatesTable.id, req.params.id as string),
          eq(marketingEmailTemplatesTable.tenantId, tenantId),
          eq(marketingEmailTemplatesTable.isSystem, false), // system templates are read-only
        ),
      )
      .returning();

    if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] PATCH /email-templates/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /email-templates/:id
emailTemplatesRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [deleted] = await db
      .delete(marketingEmailTemplatesTable)
      .where(
        and(
          eq(marketingEmailTemplatesTable.id, req.params.id as string),
          eq(marketingEmailTemplatesTable.tenantId, tenantId),
          eq(marketingEmailTemplatesTable.isSystem, false), // system templates cannot be deleted
        ),
      )
      .returning();

    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.status(204).send();
  } catch (err) {
    console.error("[marketing-service] DELETE /email-templates/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /email-templates/:id/duplicate
emailTemplatesRouter.post("/:id/duplicate", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const userId = req.headers["x-user-id"] as string | undefined;

  try {
    const [original] = await db
      .select()
      .from(marketingEmailTemplatesTable)
      .where(
        and(
          eq(marketingEmailTemplatesTable.id, req.params.id as string),
          eq(marketingEmailTemplatesTable.tenantId, tenantId),
        ),
      );

    if (!original) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [duplicate] = await db
      .insert(marketingEmailTemplatesTable)
      .values({
        tenantId,
        name: `Copy of ${original.name}`,
        category: original.category,
        html: original.html,
        textContent: original.textContent,
        mergeFields: original.mergeFields,
        thumbnailUrl: original.thumbnailUrl,
        isSystem: false,
        createdBy: userId ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return res.status(201).json(duplicate);
  } catch (err) {
    console.error("[marketing-service] POST /email-templates/:id/duplicate error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /email-templates/:id/preview
// Renders the template HTML with merge fields substituted for a given contact.
// Body: { contactId?: string, contactData?: Record<string, string> }
// contactData takes precedence; if contactId is provided, the caller should
// pass resolved contact fields in contactData (service-to-service resolution
// is out of scope for this endpoint — the frontend resolves and passes data).
emailTemplatesRouter.get("/:id/preview", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [template] = await db
      .select()
      .from(marketingEmailTemplatesTable)
      .where(
        and(
          eq(marketingEmailTemplatesTable.id, req.params.id as string),
          eq(marketingEmailTemplatesTable.tenantId, tenantId),
        ),
      );

    if (!template) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    // contactData can be passed as query params for GET convenience
    // e.g. ?firstName=John&company=Acme
    const contactData: Record<string, string> = {};
    for (const [key, val] of Object.entries(req.query)) {
      if (key !== "contactId" && typeof val === "string") {
        contactData[key] = val;
      }
    }

    const mergeFields = (template.mergeFields ?? []) as {
      key: string;
      label: string;
      defaultValue?: string;
    }[];

    // Substitute merge tags: {{key}} → contactData[key] ?? defaultValue ?? ''
    let renderedHtml = template.html ?? "";
    let renderedText = template.textContent ?? "";

    for (const field of mergeFields) {
      const value = contactData[field.key] ?? field.defaultValue ?? "";
      const tag = new RegExp(`\\{\\{\\s*${field.key}\\s*\\}\\}`, "g");
      renderedHtml = renderedHtml.replace(tag, value);
      renderedText = renderedText.replace(tag, value);
    }

    return res.json({
      id: template.id,
      name: template.name,
      renderedHtml,
      renderedText,
      mergeFields,
    });
  } catch (err) {
    console.error("[marketing-service] GET /email-templates/:id/preview error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
