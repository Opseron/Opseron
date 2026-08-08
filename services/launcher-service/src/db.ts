import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.js";
import { createPool } from "@Opseron/shared/db/connection.js";

const DATABASE_URL =
  process.env["LAUNCHER_DATABASE_URL"] ||
  process.env["NEON_DATABASE_URL"] ||
  process.env["DATABASE_URL"];

if (!DATABASE_URL) throw new Error("No database URL configured for launcher-service");

export const pool = createPool(DATABASE_URL, 5);
export const db = drizzle(pool, { schema });
