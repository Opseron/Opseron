import { drizzle } from "drizzle-orm/node-postgres";
import * as collabSchema from "./schema/collab/index.js";
import * as emailSchema from "./schema/email/index.js";
import * as notificationSchema from "./schema/notifications/index.js";
import * as hrSchema from "./schema/hr/index.js";
import * as userSchema from "./schema/users/index.js";
import { createPool } from "@Opseron/shared/db/connection.js";

const DATABASE_URL = process.env["PEOPLE_DATABASE_URL"] || process.env["DATABASE_URL"];
if (!DATABASE_URL) throw new Error("No PEOPLE_DATABASE_URL configured");

export const pool = createPool(DATABASE_URL, 10);
export const db = drizzle(pool, {
  schema: { ...collabSchema, ...emailSchema, ...notificationSchema, ...hrSchema, ...userSchema },
});
