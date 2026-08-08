#!/usr/bin/env node
/**
 * gen-dockerfile-copies.mjs
 *
 * Generates the COPY package.json block for docker/service.Dockerfile and
 * docker/frontend.Dockerfile from the live workspace structure.
 *
 * Run after adding a new service or frontend:
 *   node scripts/gen-dockerfile-copies.mjs
 *
 * The script prints the COPY block to stdout so you can review it before
 * pasting, or pipe it directly:
 *   node scripts/gen-dockerfile-copies.mjs --write
 *   (--write patches the Dockerfiles in-place)
 */

import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const WRITE = process.argv.includes("--write");

// ── Collect all package.json paths relative to ROOT ──────────────────────────
function collectManifests(dirs) {
  const results = [];
  for (const dir of dirs) {
    const abs = join(ROOT, dir);
    if (!existsSync(abs)) continue;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgPath = join(dir, entry.name, "package.json");
      if (existsSync(join(ROOT, pkgPath))) results.push(pkgPath);
    }
  }
  return results;
}

const _SERVICE_DIRS = ["services", "packages", "lib"];
const _FRONTEND_DIRS = ["frontend", "lib"];

const serviceManifests = [
  "services/shared/package.json",
  ...collectManifests(["packages", "lib"]).filter(
    (p) => !p.startsWith("lib/integrations")
  ),
  ...collectManifests(["services"]).filter(
    (p) => p !== "services/shared/package.json"
  ),
];

const frontendManifests = [
  ...collectManifests(["lib"]).filter((p) => !p.startsWith("lib/integrations")),
  ...collectManifests(["frontend"]),
];

// ── Format as aligned COPY instructions ──────────────────────────────────────
function formatCopies(manifests) {
  const maxLen = Math.max(...manifests.map((p) => p.length));
  return manifests
    .map((p) => `COPY ${p.padEnd(maxLen + 1)} ${p}`)
    .join("\n");
}

const serviceBlock = formatCopies(serviceManifests);
const frontendBlock = formatCopies(frontendManifests);

if (!WRITE) {
  console.log("# ── service.Dockerfile COPY block ──");
  console.log(serviceBlock);
  console.log("\n# ── frontend.Dockerfile COPY block ──");
  console.log(frontendBlock);
  process.exit(0);
}

// ── Patch Dockerfiles in-place ────────────────────────────────────────────────
const MARKER_START = "# @generated:copies:start";
const MARKER_END = "# @generated:copies:end";

function patch(filePath, newBlock) {
  const abs = join(ROOT, filePath);
  let content = readFileSync(abs, "utf8");
  const start = content.indexOf(MARKER_START);
  const end = content.indexOf(MARKER_END);
  if (start === -1 || end === -1) {
    console.error(
      `ERROR: markers not found in ${filePath}. Add:\n  ${MARKER_START}\n  ${MARKER_END}`
    );
    process.exit(1);
  }
  const before = content.slice(0, start + MARKER_START.length);
  const after = content.slice(end);
  writeFileSync(abs, `${before}\n${newBlock}\n${after}`, "utf8");
  console.log(`Patched ${filePath}`);
}

patch("docker/service.Dockerfile", serviceBlock);
patch("docker/frontend.Dockerfile", frontendBlock);
