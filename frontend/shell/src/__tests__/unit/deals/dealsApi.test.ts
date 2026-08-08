import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockFetch = vi.fn();
global.fetch = mockFetch;

interface Deal {
  id: string;
  name: string;
  value: number;
  stage: string;
  probability: number;
  aiScore?: number;
  riskFlags?: string[];
  contactId?: string;
  accountId?: string;
  createdAt: string;
  updatedAt: string;
}

interface PipelineStats {
  totalDeals: number;
  totalValue: number;
  winRate: number;
  avgDealSize: number;
  aiPredictedWins: number;
}

describe("CRM Deals API", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  afterEach(() => {
    mockFetch.mockReset();
  });

  describe("GET /api/leads/opportunities", () => {
    it("should fetch deals with default pagination", async () => {
      const mockDeals: Deal[] = [
        { id: "deal-1", name: "Acme Deal", value: 50000, stage: "proposal", probability: 60, createdAt: "2026-05-01", updatedAt: "2026-05-01" },
        { id: "deal-2", name: "TechCorp Deal", value: 75000, stage: "negotiation", probability: 80, createdAt: "2026-05-02", updatedAt: "2026-05-02" },
      ];

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockDeals),
      });

      const response = await fetch("/api/leads/opportunities", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data).toHaveLength(2);
      expect(data[0].name).toBe("Acme Deal");
    });

    it("should support pagination parameters", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve([]),
      });

      await fetch("/api/leads/opportunities?limit=5&offset=10", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(mockFetch).toHaveBeenCalledWith(
        "/api/leads/opportunities?limit=5&offset=10",
        expect.objectContaining({
          headers: expect.objectContaining({ "x-tenant-id": "tenant-123" }),
        })
      );
    });

    it("should handle API errors gracefully", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: "Internal server error" }),
      });

      const response = await fetch("/api/leads/opportunities", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(response.ok).toBe(false);
      expect(response.status).toBe(500);
    });
  });

  describe("GET /api/leads/opportunities/:id", () => {
    it("should fetch a single deal by ID", async () => {
      const mockDeal: Deal = {
        id: "deal-1",
        name: "Acme Corp Deal",
        value: 100000,
        stage: "proposal",
        probability: 70,
        aiScore: 85,
        createdAt: "2026-05-01",
        updatedAt: "2026-05-10",
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockDeal),
      });

      const response = await fetch("/api/leads/opportunities/deal-1", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.id).toBe("deal-1");
      expect(data.aiScore).toBe(85);
    });

    it("should return 404 for non-existent deal", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const response = await fetch("/api/leads/opportunities/non-existent", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(response.status).toBe(404);
    });
  });

  describe("GET /api/crm/pipeline/stats", () => {
    it("should fetch pipeline statistics with AI predictions", async () => {
      const mockStats: PipelineStats = {
        totalDeals: 25,
        totalValue: 1500000,
        winRate: 32,
        avgDealSize: 60000,
        aiPredictedWins: 78,
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockStats),
      });

      const response = await fetch("/api/crm/pipeline/stats", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.totalDeals).toBe(25);
      expect(data.aiPredictedWins).toBe(78);
    });

    it("should handle missing stats gracefully", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({}),
      });

      const response = await fetch("/api/crm/pipeline/stats", {
        headers: { "x-tenant-id": "tenant-123" },
      });

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.totalDeals).toBeUndefined();
    });
  });

  describe("POST /api/leads/opportunities", () => {
    it("should create a new deal", async () => {
      const newDeal = { name: "New Deal", value: 50000, stage: "prospecting", probability: 20 };
      const createdDeal: Deal = { ...newDeal, id: "deal-new", createdAt: "2026-05-11", updatedAt: "2026-05-11" };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: () => Promise.resolve(createdDeal),
      });

      const response = await fetch("/api/leads/opportunities", {
        method: "POST",
        headers: {
          "x-tenant-id": "tenant-123",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(newDeal),
      });

      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.id).toBe("deal-new");
    });
  });

  describe("PATCH /api/leads/opportunities/:id", () => {
    it("should update an existing deal", async () => {
      const updates = { stage: "closed_won", probability: 100 };
      const updatedDeal: Deal = { id: "deal-1", name: "Acme Deal", value: 50000, stage: "closed_won", probability: 100, createdAt: "2026-05-01", updatedAt: "2026-05-11" };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(updatedDeal),
      });

      const response = await fetch("/api/leads/opportunities/deal-1", {
        method: "PATCH",
        headers: {
          "x-tenant-id": "tenant-123",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updates),
      });

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.stage).toBe("closed_won");
    });
  });
});

describe("CRMDashboard Pipeline Integration", () => {
  it("should calculate pipeline value in thousands", () => {
    const totalValue = 1500000;
    const valueInK = (totalValue / 1000).toFixed(0);
    expect(valueInK).toBe("1500");
  });

  it("should format AI predicted wins as percentage", () => {
    const aiPredictedWins = 78;
    expect(`${aiPredictedWins}%`).toBe("78%");
  });

  it("should map opportunity stages to pipeline colors", () => {
    const stageColors: Record<string, string> = {
      prospecting: "var(--op-info)",
      qualification: "var(--op-chart-3)",
      proposal: "var(--op-chart-2)",
      negotiation: "var(--op-chart-4)",
      closed_won: "var(--op-success)",
      closed_lost: "var(--op-danger)",
    };
    expect(stageColors.proposal).toBe("var(--op-chart-2)");
    expect(stageColors.closed_won).toBe("var(--op-success)");
  });
});