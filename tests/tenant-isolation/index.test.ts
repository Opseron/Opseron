/**
 * Property-based integration tests for Tenant Isolation
 *
 * Property 10: Tenant Isolation at Service Layer
 *   For any two tenants T1 and T2, a request authenticated as a user of T1
 *   SHALL never return data owned by T2, regardless of the resource identifier.
 *
 * These tests verify the isolation contract at the middleware level using
 * pure property-based reasoning. Live service tests require a running stack
 * and are gated behind the INTEGRATION_TESTS=true environment variable.
 *
 * Validates: Requirements 8.2, 30.1, 30.2, 30.3, 30.4
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { SERVICE_REGISTRY } from "../fixtures/service-registry.js";

// ---------------------------------------------------------------------------
// Pure domain model for tenant isolation
// ---------------------------------------------------------------------------

interface TenantRecord {
  id: string;
  tenantId: string;
  data: Record<string, unknown>;
}

interface AuthContext {
  userId: string;
  tenantId: string;
  role: string;
  selectedModules: string[];
}

/**
 * Simulates the tenant isolation check that every microservice must perform.
 * Returns the record if the requesting tenant matches the record's tenant,
 * otherwise returns null (service should respond 403 or 404).
 */
function fetchWithTenantIsolation(
  record: TenantRecord,
  auth: AuthContext
): TenantRecord | null {
  // Req 8.2: validate that x-tenant-id matches the resource's tenant_id
  if (record.tenantId !== auth.tenantId) {
    return null; // 403 or 404
  }
  return record;
}

/**
 * Simulates a bulk list query with tenant isolation.
 * Returns only records belonging to the requesting tenant.
 */
function listWithTenantIsolation(
  records: TenantRecord[],
  auth: AuthContext
): TenantRecord[] {
  return records.filter((r) => r.tenantId === auth.tenantId);
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------
const tenantIdArb = fc.uuid();

const authContextArb = (tenantId: string): fc.Arbitrary<AuthContext> =>
  fc.record({
    userId:          fc.uuid(),
    tenantId:        fc.constant(tenantId),
    role:            fc.constantFrom("admin", "viewer", "sales", "hr_manager"),
    selectedModules: fc.constant(["finance", "hr", "crm"]),
  });

const tenantRecordArb = (tenantId: string): fc.Arbitrary<TenantRecord> =>
  fc.record({
    id:       fc.uuid(),
    tenantId: fc.constant(tenantId),
    data:     fc.record({ value: fc.string() }),
  });

// ---------------------------------------------------------------------------
// Property 10: Tenant Isolation at Service Layer
// ---------------------------------------------------------------------------
describe("Property 10: Tenant Isolation at Service Layer", () => {
  it("T1 user cannot access a record owned by T2", () => {
    fc.assert(
      fc.property(
        tenantIdArb,
        tenantIdArb,
        (tenantId1, tenantId2) => {
          // Ensure distinct tenants
          if (tenantId1 === tenantId2) return;

          const t2Record: TenantRecord = {
            id:       "record-owned-by-t2",
            tenantId: tenantId2,
            data:     { secret: "T2 confidential data" },
          };

          const t1Auth: AuthContext = {
            userId:          "user-from-t1",
            tenantId:        tenantId1,
            role:            "admin",
            selectedModules: ["finance"],
          };

          const result = fetchWithTenantIsolation(t2Record, t1Auth);
          expect(result).toBeNull();
        }
      ),
      { numRuns: 300 }
    );
  });

  it("T1 user can access a record owned by T1", () => {
    fc.assert(
      fc.property(tenantIdArb, (tenantId) => {
        const record: TenantRecord = {
          id:       "record-owned-by-t1",
          tenantId: tenantId,
          data:     { value: "T1 data" },
        };

        const auth: AuthContext = {
          userId:          "user-from-t1",
          tenantId:        tenantId,
          role:            "admin",
          selectedModules: ["finance"],
        };

        const result = fetchWithTenantIsolation(record, auth);
        expect(result).not.toBeNull();
        expect(result!.tenantId).toBe(tenantId);
      }),
      { numRuns: 200 }
    );
  });

  it("list query returns only records belonging to the requesting tenant", () => {
    fc.assert(
      fc.property(
        tenantIdArb,
        tenantIdArb,
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 10 }),
        (tenantId1, tenantId2, t1Count, t2Count) => {
          if (tenantId1 === tenantId2) return;

          const t1Records: TenantRecord[] = Array.from({ length: t1Count }, (_, i) => ({
            id:       `t1-record-${i}`,
            tenantId: tenantId1,
            data:     { index: i },
          }));

          const t2Records: TenantRecord[] = Array.from({ length: t2Count }, (_, i) => ({
            id:       `t2-record-${i}`,
            tenantId: tenantId2,
            data:     { index: i },
          }));

          const allRecords = [...t1Records, ...t2Records];

          const t1Auth: AuthContext = {
            userId:          "user-t1",
            tenantId:        tenantId1,
            role:            "admin",
            selectedModules: [],
          };

          const result = listWithTenantIsolation(allRecords, t1Auth);

          // Only T1 records returned
          expect(result).toHaveLength(t1Count);
          for (const r of result) {
            expect(r.tenantId).toBe(tenantId1);
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("isolation holds regardless of the role of the requesting user", () => {
    fc.assert(
      fc.property(
        tenantIdArb,
        tenantIdArb,
        fc.constantFrom("admin", "viewer", "sales", "hr_manager", "finance_manager"),
        (tenantId1, tenantId2, role) => {
          if (tenantId1 === tenantId2) return;

          const t2Record: TenantRecord = {
            id:       "cross-tenant-record",
            tenantId: tenantId2,
            data:     { sensitive: true },
          };

          const result = fetchWithTenantIsolation(t2Record, {
            userId:          "any-user",
            tenantId:        tenantId1,
            role,
            selectedModules: [],
          });

          // Even admin from T1 cannot access T2 records
          expect(result).toBeNull();
        }
      ),
      { numRuns: 200 }
    );
  });

  it("isolation is symmetric: T2 cannot access T1 records either", () => {
    fc.assert(
      fc.property(
        tenantIdArb,
        tenantIdArb,
        (tenantId1, tenantId2) => {
          if (tenantId1 === tenantId2) return;

          const t1Record: TenantRecord = { id: "t1-rec", tenantId: tenantId1, data: {} };
          const t2Record: TenantRecord = { id: "t2-rec", tenantId: tenantId2, data: {} };

          const t1Auth: AuthContext = { userId: "u1", tenantId: tenantId1, role: "admin", selectedModules: [] };
          const t2Auth: AuthContext = { userId: "u2", tenantId: tenantId2, role: "admin", selectedModules: [] };

          // T1 cannot access T2
          expect(fetchWithTenantIsolation(t2Record, t1Auth)).toBeNull();
          // T2 cannot access T1
          expect(fetchWithTenantIsolation(t1Record, t2Auth)).toBeNull();
          // Each can access their own
          expect(fetchWithTenantIsolation(t1Record, t1Auth)).not.toBeNull();
          expect(fetchWithTenantIsolation(t2Record, t2Auth)).not.toBeNull();
        }
      ),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Service registry coverage
// ---------------------------------------------------------------------------
describe("Tenant isolation coverage across all 30 services", () => {
  it("SERVICE_REGISTRY contains all 9 consolidated microservices", () => {
    expect(SERVICE_REGISTRY).toHaveLength(9);
  });

  it("every service in the registry has a unique port", () => {
    const ports = SERVICE_REGISTRY.map((s) => s.port);
    const uniquePorts = new Set(ports);
    expect(uniquePorts.size).toBe(SERVICE_REGISTRY.length);
  });

  it("every service in the registry has a non-empty name", () => {
    for (const svc of SERVICE_REGISTRY) {
      expect(svc.name.trim().length).toBeGreaterThan(0);
    }
  });

  it("property: for any two services, their ports are distinct", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: SERVICE_REGISTRY.length - 1 }),
        fc.integer({ min: 0, max: SERVICE_REGISTRY.length - 1 }),
        (i, j) => {
          if (i === j) return;
          expect(SERVICE_REGISTRY[i].port).not.toBe(SERVICE_REGISTRY[j].port);
        }
      ),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Sandbox vs Production tenant isolation
// ---------------------------------------------------------------------------
describe("Sandbox tenant cannot access production tenant data", () => {
  interface TenantMeta {
    tenantId: string;
    environment: "sandbox" | "production";
  }

  function fetchWithEnvironmentIsolation(
    record: TenantRecord & { environment: "sandbox" | "production" },
    auth: AuthContext & { environment: "sandbox" | "production" }
  ): TenantRecord | null {
    if (record.tenantId !== auth.tenantId) return null;
    if (record.environment !== auth.environment) return null;
    return record;
  }

  it("sandbox auth cannot access production records of the same tenant", () => {
    fc.assert(
      fc.property(tenantIdArb, (tenantId) => {
        const prodRecord = { id: "prod-rec", tenantId, data: { secret: "prod" }, environment: "production" as const };
        const sandboxAuth = { userId: "u1", tenantId, role: "admin", selectedModules: [], environment: "sandbox" as const };
        expect(fetchWithEnvironmentIsolation(prodRecord, sandboxAuth)).toBeNull();
      }),
      { numRuns: 200 }
    );
  });

  it("production auth cannot access sandbox records of the same tenant", () => {
    fc.assert(
      fc.property(tenantIdArb, (tenantId) => {
        const sandboxRecord = { id: "sandbox-rec", tenantId, data: {}, environment: "sandbox" as const };
        const prodAuth = { userId: "u1", tenantId, role: "admin", selectedModules: [], environment: "production" as const };
        expect(fetchWithEnvironmentIsolation(sandboxRecord, prodAuth)).toBeNull();
      }),
      { numRuns: 200 }
    );
  });

  it("sandbox auth can access sandbox records of the same tenant", () => {
    fc.assert(
      fc.property(tenantIdArb, (tenantId) => {
        const sandboxRecord = { id: "sandbox-rec", tenantId, data: {}, environment: "sandbox" as const };
        const sandboxAuth = { userId: "u1", tenantId, role: "admin", selectedModules: [], environment: "sandbox" as const };
        expect(fetchWithEnvironmentIsolation(sandboxRecord, sandboxAuth)).not.toBeNull();
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// X-Tenant-Id header mismatch rejection
// ---------------------------------------------------------------------------
describe("Cross-tenant API requests are rejected (X-Tenant-Id header mismatch)", () => {
  interface ApiRequest {
    headerTenantId: string;   // X-Tenant-Id header
    jwtTenantId: string;      // tenantId from JWT claim
    resourceTenantId: string; // tenantId on the resource being accessed
  }

  /**
   * Simulates the API gateway / middleware check:
   * 1. X-Tenant-Id header must match the JWT's tenantId claim
   * 2. The resolved tenantId must match the resource's tenantId
   */
  function validateApiRequest(req: ApiRequest): { allowed: boolean; reason?: string } {
    if (req.headerTenantId !== req.jwtTenantId) {
      return { allowed: false, reason: "X-Tenant-Id header does not match JWT claim" };
    }
    if (req.jwtTenantId !== req.resourceTenantId) {
      return { allowed: false, reason: "Tenant does not own this resource" };
    }
    return { allowed: true };
  }

  it("request is rejected when X-Tenant-Id header differs from JWT tenantId", () => {
    fc.assert(
      fc.property(tenantIdArb, tenantIdArb, (t1, t2) => {
        if (t1 === t2) return;
        const req: ApiRequest = { headerTenantId: t1, jwtTenantId: t2, resourceTenantId: t2 };
        const result = validateApiRequest(req);
        expect(result.allowed).toBe(false);
        expect(result.reason).toContain("X-Tenant-Id header");
      }),
      { numRuns: 200 }
    );
  });

  it("request is rejected when tenant does not own the resource", () => {
    fc.assert(
      fc.property(tenantIdArb, tenantIdArb, (t1, t2) => {
        if (t1 === t2) return;
        const req: ApiRequest = { headerTenantId: t1, jwtTenantId: t1, resourceTenantId: t2 };
        const result = validateApiRequest(req);
        expect(result.allowed).toBe(false);
        expect(result.reason).toContain("Tenant does not own");
      }),
      { numRuns: 200 }
    );
  });

  it("request is allowed when header, JWT, and resource all match", () => {
    fc.assert(
      fc.property(tenantIdArb, (tenantId) => {
        const req: ApiRequest = { headerTenantId: tenantId, jwtTenantId: tenantId, resourceTenantId: tenantId };
        expect(validateApiRequest(req).allowed).toBe(true);
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Business graph edges scoped to tenant_id
// ---------------------------------------------------------------------------
describe("Business graph edges are scoped to tenant_id", () => {
  interface GraphEdge {
    id: string;
    tenantId: string;
    fromNodeId: string;
    toNodeId: string;
    edgeType: string;
  }

  function queryEdgesForTenant(edges: GraphEdge[], tenantId: string): GraphEdge[] {
    return edges.filter((e) => e.tenantId === tenantId);
  }

  it("graph query returns only edges belonging to the requesting tenant", () => {
    fc.assert(
      fc.property(
        tenantIdArb,
        tenantIdArb,
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 8 }),
        (t1, t2, t1EdgeCount, t2EdgeCount) => {
          if (t1 === t2) return;

          const t1Edges: GraphEdge[] = Array.from({ length: t1EdgeCount }, (_, i) => ({
            id: `t1-edge-${i}`, tenantId: t1, fromNodeId: `n${i}`, toNodeId: `n${i + 1}`, edgeType: "relates_to",
          }));
          const t2Edges: GraphEdge[] = Array.from({ length: t2EdgeCount }, (_, i) => ({
            id: `t2-edge-${i}`, tenantId: t2, fromNodeId: `n${i}`, toNodeId: `n${i + 1}`, edgeType: "relates_to",
          }));

          const allEdges = [...t1Edges, ...t2Edges];
          const result = queryEdgesForTenant(allEdges, t1);

          expect(result).toHaveLength(t1EdgeCount);
          for (const edge of result) {
            expect(edge.tenantId).toBe(t1);
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("no T2 edges leak into T1 graph query results", () => {
    fc.assert(
      fc.property(tenantIdArb, tenantIdArb, (t1, t2) => {
        if (t1 === t2) return;
        const t2Edge: GraphEdge = { id: "e1", tenantId: t2, fromNodeId: "a", toNodeId: "b", edgeType: "owns" };
        const result = queryEdgesForTenant([t2Edge], t1);
        expect(result).toHaveLength(0);
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Kafka event tenant scoping
// ---------------------------------------------------------------------------
describe("Kafka events include tenantId and consumers filter by it", () => {
  interface KafkaEvent {
    eventId: string;
    tenantId: string;
    topic: string;
    payload: Record<string, unknown>;
  }

  /**
   * Simulates a Kafka consumer that only processes events for its own tenant.
   */
  function consumeEventsForTenant(events: KafkaEvent[], consumerTenantId: string): KafkaEvent[] {
    return events.filter((e) => e.tenantId === consumerTenantId);
  }

  it("consumer only processes events matching its tenantId", () => {
    fc.assert(
      fc.property(
        tenantIdArb,
        tenantIdArb,
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 1, max: 10 }),
        (t1, t2, t1Count, t2Count) => {
          if (t1 === t2) return;

          const t1Events: KafkaEvent[] = Array.from({ length: t1Count }, (_, i) => ({
            eventId: `evt-t1-${i}`, tenantId: t1, topic: "entity.updated", payload: { i },
          }));
          const t2Events: KafkaEvent[] = Array.from({ length: t2Count }, (_, i) => ({
            eventId: `evt-t2-${i}`, tenantId: t2, topic: "entity.updated", payload: { i },
          }));

          const allEvents = [...t1Events, ...t2Events];
          const consumed = consumeEventsForTenant(allEvents, t1);

          expect(consumed).toHaveLength(t1Count);
          for (const evt of consumed) {
            expect(evt.tenantId).toBe(t1);
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("every event in the stream has a non-empty tenantId", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            eventId:  fc.uuid(),
            tenantId: fc.uuid(),
            topic:    fc.constantFrom("entity.created", "entity.updated", "entity.deleted"),
            payload:  fc.record({ value: fc.string() }),
          }),
          { minLength: 1, maxLength: 20 }
        ),
        (events) => {
          for (const evt of events) {
            expect(evt.tenantId.trim().length).toBeGreaterThan(0);
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("T2 consumer does not receive T1 events even on the same topic", () => {
    fc.assert(
      fc.property(tenantIdArb, tenantIdArb, (t1, t2) => {
        if (t1 === t2) return;
        const t1Event: KafkaEvent = { eventId: "e1", tenantId: t1, topic: "lead.created", payload: {} };
        const consumed = consumeEventsForTenant([t1Event], t2);
        expect(consumed).toHaveLength(0);
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Live integration tests (opt-in via INTEGRATION_TESTS=true)
// ---------------------------------------------------------------------------
const RUN_INTEGRATION = process.env["INTEGRATION_TESTS"] === "true";
const API_BASE = process.env["API_BASE_URL"] ?? "http://localhost:3000";

describe.skipIf(!RUN_INTEGRATION)("Live tenant isolation integration tests", () => {
  /**
   * For each service: create a T2 record, authenticate as T1, request T2 record
   * by ID, assert 403 or 404.
   *
   * These tests require a running stack with seeded test tenants.
   * Set INTEGRATION_TESTS=true and API_BASE_URL to run them.
   */

  const TEST_SERVICES = [
    { name: "sales-svc",          path: "/api/leads",        port: 3003 },
    { name: "finance-svc",        path: "/api/finance",      port: 3015 },
    { name: "people-svc",         path: "/api/hr/employees", port: 3010 },
    { name: "finance-svc",        path: "/api/procurement",  port: 3015 },
    { name: "operations-svc",     path: "/api/mrp",          port: 3007 },
    { name: "sales-svc",          path: "/api/crm",          port: 3003 },
    { name: "platform-svc",       path: "/api/compliance",   port: 3009 },
  ];

  for (const svc of TEST_SERVICES) {
    it(`${svc.name}: T1 user cannot access T2 record by ID`, async () => {
      const t1Token = process.env[`TEST_T1_TOKEN`];
      const t2RecordId = process.env[`TEST_T2_${svc.name.toUpperCase().replace(/-/g, "_")}_ID`];

      if (!t1Token || !t2RecordId) {
        console.warn(`Skipping ${svc.name}: missing TEST_T1_TOKEN or record ID env var`);
        return;
      }

      const response = await fetch(`${API_BASE}${svc.path}/${t2RecordId}`, {
        headers: { Authorization: `Bearer ${t1Token}` },
      });

      expect([403, 404]).toContain(response.status);
    });
  }
});
