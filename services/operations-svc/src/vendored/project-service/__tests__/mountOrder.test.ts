/**
 * Tests for the outer project router mount order — P3.6.4 re-audit claim #1.
 *
 * The re-audit found the /:id/<suffix> sub-routers were mounted AFTER the
 * catch-all projectsRouter (index.ts:23-30), leaving gantt/budget shadowed by
 * projectsRouter's own single-segment /:id handlers. This test locks in the
 * corrected order: every sub-router (including each two-segment /:id/* mount)
 * must be registered BEFORE the catch-all projectsRouter so requests like
 * GET /:id/gantt resolve through the sub-router, never the catch-all.
 */

import { describe, it, expect, beforeAll } from "vitest";

type LayerInfo = { name: string; routePath: string | null };

let layers: LayerInfo[] = [];

beforeAll(async () => {
  const prevOps = process.env["OPERATIONS_DATABASE_URL"];
  const prevDb = process.env["DATABASE_URL"];
  process.env["OPERATIONS_DATABASE_URL"] = "postgres://u:p@localhost:5432/nodb";
  process.env["DATABASE_URL"] = "postgres://u:p@localhost:5432/nodb";
  try {
    const mod = await import("../../../routes/projects/index.js");
    const router = (mod as { default: import("express").Router }).default;
    layers = (router as unknown as { stack: import("express").Layer[] }).stack.map((layer) => ({
      name: layer.name,
      routePath: layer.route ? JSON.stringify((layer.route as { path: unknown }).path) : null,
    }));
  } finally {
    if (prevOps === undefined) delete process.env["OPERATIONS_DATABASE_URL"];
    else process.env["OPERATIONS_DATABASE_URL"] = prevOps;
    if (prevDb === undefined) delete process.env["DATABASE_URL"];
    else process.env["DATABASE_URL"] = prevDb;
  }
});

describe("project router mount order (P3.6.4 claim #1 regression)", () => {
  it("registers the expected number of router-middleware layers", () => {
    const routerLayers = layers.filter((l) => l.name === "router");
    // search, time-entries, gantt, budget, resources, risks, change-requests,
    // dependencies, burn-snapshots, task-comments, milestones, tasks, then the
    // catch-all projectsRouter → 13 router mounts.
    expect(routerLayers.length).toBe(13);
  });

  it("mounts every /:id/<suffix> sub-router BEFORE the catch-all projectsRouter", () => {
    const routerIndexes = layers
      .map((l, i) => ({ ...l, i }))
      .filter((l) => l.name === "router");
    // The catch-all projectsRouter is the LAST router middleware in index.ts.
    const lastRouter = routerIndexes[routerIndexes.length - 1]!;
    const subRouters = routerIndexes.slice(0, -1);
    expect(subRouters.length).toBe(12);
    for (const sub of subRouters) {
      expect(sub.i).toBeLessThan(lastRouter.i);
    }
  });

  it("keeps the /milestones/upcoming route before the catch-all (no /:id shadowing)", () => {
    const routeIndexes = layers.map((l, i) => ({ ...l, i })).filter((l) => l.routePath);
    const upcoming = routeIndexes.find((l) => l.routePath === '"/milestones/upcoming"');
    const lastRouter = layers
      .map((l, i) => ({ ...l, i }))
      .filter((l) => l.name === "router")
      .at(-1)!;
    expect(upcoming).toBeDefined();
    expect(upcoming!.i).toBeLessThan(lastRouter.i);
  });
});
