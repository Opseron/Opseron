import { defineConfig } from "drizzle-kit";
import { loadRepoEnv } from "../shared/src/drizzle/loadRepoEnv.ts";

loadRepoEnv(import.meta.url);


if (!process.env["LAUNCHER_DATABASE_URL"]) {
  throw new Error("LAUNCHER_DATABASE_URL is not set");
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  tablesFilter: ["launcher_*"],
  dbCredentials: {
    url: process.env["LAUNCHER_DATABASE_URL"] as string,
  },
});
