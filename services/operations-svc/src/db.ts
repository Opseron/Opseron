import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.js";
import { createPool } from "@Opseron/shared/db/connection.js";

const DATABASE_URL = process.env["OPERATIONS_DATABASE_URL"] || process.env["DATABASE_URL"];
if (!DATABASE_URL) throw new Error("No OPERATIONS_DATABASE_URL configured");

export const pool = createPool(DATABASE_URL, 10);
export const db = drizzle(pool, { schema });
