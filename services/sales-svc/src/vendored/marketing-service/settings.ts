/**
 * Absorbed per ADR-001, freeze owner: sales-svc, decommissioned 2026-08-01.
 * Source: services/marketing-service/src/app.ts (legacy service decommissioned)
 * GET/PATCH /settings backed by config-service (/settings/marketing).
 */
import { Router, Request, Response } from "express";

const router = Router();

const MARKETING_SETTINGS_DEFAULTS = {
  defaultSenderName: "",
  defaultSenderEmail: "",
  unsubscribeFooterEnabled: true,
  leadScoringModel: "simple",
  emailTrackingEnabled: true,
  utmAutoTagging: true,
  campaignApprovalRequired: false,
  maxEmailsPerDayPerContact: 3,
};

router.get("/settings", async (req: Request, res: Response) => {
  const tid = req.headers["x-tenant-id"] as string ?? "default";
  try {
    const r = await fetch(`${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/settings/marketing`, {
      headers: { "x-tenant-id": tid },
    });
    if (r.ok) {
      const body = await r.json() as { value: Record<string, unknown> };
      return res.json({ ...MARKETING_SETTINGS_DEFAULTS, ...body.value });
    }
  } catch {
    // config-service unreachable — fall back to defaults
  }
  return res.json(MARKETING_SETTINGS_DEFAULTS);
});

router.patch("/settings", async (req: Request, res: Response) => {
  const tid = req.headers["x-tenant-id"] as string ?? "default";
  try {
    const r = await fetch(`${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/settings/marketing`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-tenant-id": tid },
      body: JSON.stringify({ value: req.body }),
    });
    if (r.ok) {
      const body = await r.json() as { value: Record<string, unknown> };
      return res.json({ ...MARKETING_SETTINGS_DEFAULTS, ...body.value });
    }
  } catch {
    // config-service unreachable — fall back to defaults
  }
  return res.json({ ...MARKETING_SETTINGS_DEFAULTS, ...req.body });
});

export { router as vendoredMarketingSettingsRouter };
