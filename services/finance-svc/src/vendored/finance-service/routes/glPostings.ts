import { Router } from "express";
import { pool } from "../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const glPostingsRouter = Router();

// NOTE: This module is READ-ONLY. finance_gl_postings is a denormalized report
// projection; all posting flows MUST go through /journal-entries, which validates
// double-entry balance, checks the fiscal-period lock, and enforces the journal
// lifecycle state machine before anything is marked posted. POST /gl-postings is
// intentionally not exposed — callers that need to record a GL posting should
// create (and submit/approve/post) a journal entry instead.

glPostingsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { accountId, partyType, partyId, startDate, endDate, limit = "200" } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM finance_gl_postings WHERE tenant_id=$1 AND ($2::uuid IS NULL OR account_id=$2) AND ($3::text IS NULL OR party_type=$3) AND ($4::uuid IS NULL OR party_id=$4) AND ($5::date IS NULL OR posting_date >= $5) AND ($6::date IS NULL OR posting_date <= $6) ORDER BY posting_date DESC LIMIT $7`,
    [tenantId, accountId ?? null, partyType ?? null, partyId ?? null, startDate ?? null, endDate ?? null, Math.min(parseInt(limit, 10) || 200, 500)],
  );
  res.json(result.rows);
});