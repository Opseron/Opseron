import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

/**
 * Load the nearest `.env` walking up from the drizzle config file directory
 * (typically `services/<name>/`) until the monorepo root. Does not override
 * variables already set in the process environment.
 */
export function loadRepoEnv(callerImportMetaUrl: string): void {
  let dir = dirname(fileURLToPath(callerImportMetaUrl));
  for (let i = 0; i < 12; i++) {
    const envPath = resolve(dir, ".env");
    if (existsSync(envPath)) {
      config({ path: envPath });
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
}
