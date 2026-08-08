import { defineConfig } from "drizzle-kit";
import { loadRepoEnv } from "../shared/src/drizzle/loadRepoEnv.ts";

loadRepoEnv(import.meta.url);

const SVC = "service";
const PREFIX = "SERVICE";

const url =
  process.env[`${PREFIX}_DATABASE_URL`] ||
  process.env["NEON_DATABASE_URL"] ||
  process.env["DATABASE_URL"];

if (!url) throw new Error(`No database URL for ${SVC}-service`);

const cleanUrl = url.replace(/[?&]channel_binding=require/, "").replace(/&&/, "&");

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: cleanUrl,
    ssl: cleanUrl.includes("neon.tech") ? { rejectUnauthorized: false } : false,
  },
});
