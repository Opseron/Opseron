import { Router } from "express";
import { z } from "zod";
import { invoiceProcessingAgent } from "../erpAgents/invoiceProcessingAgent.js";
import { paymentReconciliationAgent } from "../erpAgents/paymentReconciliationAgent.js";
import { budgetAlertAgent } from "../erpAgents/budgetAlertAgent.js";
import { collectionsAgent } from "../erpAgents/collectionsAgent.js";
import { expenseAuditAgent } from "../erpAgents/expenseAuditAgent.js";

const erpAgentsRouter = Router();

const ProcessInvoiceSchema = z.object({
  invoiceId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
});

const ReconcileSchema = z.object({
  bankStatementLineId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
});

const BudgetAlertSchema = z.object({
  budgetId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
});

const CollectSchema = z.object({
  customerId: z.string().min(1),
  invoiceId: z.string().optional(),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
});

const AuditExpenseSchema = z.object({
  reportId: z.string().min(1),
  tenantId: z.string().min(1),
  userId: z.string().min(1),
});

erpAgentsRouter.post("/process-invoice", async (req, res) => {
  try {
    const parsed = ProcessInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { invoiceId, tenantId, userId } = parsed.data;

    const result = await invoiceProcessingAgent.process({ invoiceId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[ERP] Invoice processing error:", error);
    res.status(500).json({
      error: "Invoice processing failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

erpAgentsRouter.post("/reconcile", async (req, res) => {
  try {
    const parsed = ReconcileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { bankStatementLineId, tenantId, userId } = parsed.data;

    const result = await paymentReconciliationAgent.reconcile({ bankStatementLineId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[ERP] Payment reconciliation error:", error);
    res.status(500).json({
      error: "Payment reconciliation failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

erpAgentsRouter.post("/budget-alert", async (req, res) => {
  try {
    const parsed = BudgetAlertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { budgetId, tenantId, userId } = parsed.data;

    const result = await budgetAlertAgent.analyze({ budgetId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[ERP] Budget alert error:", error);
    res.status(500).json({
      error: "Budget alert analysis failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

erpAgentsRouter.post("/collect", async (req, res) => {
  try {
    const parsed = CollectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { customerId, invoiceId, tenantId, userId } = parsed.data;

    const result = await collectionsAgent.run({ customerId, invoiceId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[ERP] Collections error:", error);
    res.status(500).json({
      error: "Collections analysis failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

erpAgentsRouter.post("/audit-expense", async (req, res) => {
  try {
    const parsed = AuditExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { reportId, tenantId, userId } = parsed.data;

    const result = await expenseAuditAgent.audit({ reportId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[ERP] Expense audit error:", error);
    res.status(500).json({
      error: "Expense audit failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

export default erpAgentsRouter;
