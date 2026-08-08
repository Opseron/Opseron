/**
 * Shared esbuild config for all Opseron microservices.
 * Each service calls this via: node ../../shared/build.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { build as esbuild } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";
import { rm } from "node:fs/promises";

globalThis.require = createRequire(import.meta.url);

const callerDir = process.cwd();

// Resolve the monorepo root (two levels up from services/shared/)
const sharedDir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"));
const repoRoot  = path.resolve(sharedDir, "../..");

// Workspace package aliases — maps package names to their source entry points.
// This is necessary in Docker where pnpm's virtual store doesn't create the
// node_modules symlinks that esbuild relies on for workspace: protocol packages.
// Sub-path exports (e.g. @workspace/db/schema) need their own alias entries.
const workspaceAlias = {
  "@Opseron/kafka-client":    path.join(repoRoot, "packages/kafka-client/src/index.ts"),
  "@Opseron/schema-registry": path.join(repoRoot, "packages/schema-registry/src/index.ts"),
  "@workspace/db/schema":        path.join(repoRoot, "lib/db/src/schema/index.ts"),
  "@workspace/db":               path.join(repoRoot, "lib/db/src/index.ts"),
  "@workspace/api-client-react": path.join(repoRoot, "lib/api-client-react/src/index.ts"),
};

async function buildService() {
  const distDir = path.resolve(callerDir, "dist");
  await rm(distDir, { recursive: true, force: true });

  // Support both src/server.ts (consolidated services) and src/index.ts (original services)
  const entrySrc = path.resolve(callerDir, "src/server.ts");
  const entryIdx = path.resolve(callerDir, "src/index.ts");
  const entry = fs.existsSync(entrySrc) ? entrySrc : entryIdx;

  await esbuild({
    entryPoints: [entry],
    platform: "node",
    bundle: true,
    format: "esm",
    outdir: distDir,
    outExtension: { ".js": ".mjs" },
    logLevel: "info",
    alias: workspaceAlias,
    external: [
      // Native / binary modules that can't be bundled
      "*.node", "sharp", "better-sqlite3", "canvas", "bcrypt", "fsevents",
      "pg-native", "bufferutil", "utf-8-validate", "thread-stream",
      // @opentelemetry — transitive deps of @Opseron/shared not hoisted by pnpm
      "@opentelemetry/*",
      // Additional packages that resolve at runtime from node_modules
      "drizzle-zod",
    ],
    sourcemap: "linked",
    plugins: [esbuildPluginPino({ transports: ["pino-pretty"] })],
    banner: {
      js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';
var require = __bannerCrReq(import.meta.url);
globalThis.require = require;
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);`,
    },
  });
}

buildService().catch((err) => {
  console.error(err);
  process.exit(1);
});
