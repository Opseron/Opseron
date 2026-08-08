import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.js";
import { createPool } from "@Opseron/shared/db/connection.js";

// Consolidated: operations-svc always runs as a single role (svc_operations /
// DATABASE_URL), matching services/operations-svc/src/db.ts. The legacy
// TICKET_DATABASE_URL (svc_ticket) no longer carries dedicated grants.
const DATABASE_URL =
  process.env["OPERATIONS_DATABASE_URL"] ||
  process.env["DATABASE_URL"];

if (!DATABASE_URL) throw new Error("No database URL configured for ticket-service");

export const pool = createPool(DATABASE_URL, 5);
export const db = drizzle(pool, { schema });
