import { customFetch } from "@workspace/api-client-react";
import React from "react";
import { useQueries } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ModuleDashboard } from "@shared/components/ModuleDashboard";
import { useHrEmployees, employeeDisplayName } from "../lib/useHrEmployees";

interface HeadcountResult {
  total: number;
  active: number;
  value: string;
}

interface OpenPositionsResult {
  count: number;
  value: string;
}

interface TurnoverResult {
  rate: number;
  value: string;
  terminated: number;
  voluntary: number;
  involuntary: number;
}

interface DepartmentBarsResult {
  bars: Array<{ label: string; value: number }>;
}

interface UpcomingReview {
  id: string;
  employeeId: string;
  reviewPeriod?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  status?: string;
  overallRating?: number | null;
  createdAt?: string;
}

async function fetchHeadcount(): Promise<HeadcountResult> {
  return customFetch("/api/hr/stats/headcount");
}

async function fetchOpenJobPostings(): Promise<OpenPositionsResult> {
  return customFetch("/api/hr/stats/open-positions");
}

async function fetchPendingLeave(): Promise<unknown[]> {
  return customFetch("/api/hr/leave/pending");
}

async function fetchTurnover(): Promise<TurnoverResult> {
  return customFetch("/api/hr/stats/turnover");
}

async function fetchDepartmentBars(): Promise<DepartmentBarsResult> {
  return customFetch("/api/hr/stats/by-department");
}

async function fetchUpcomingReviews(): Promise<UpcomingReview[]> {
  const data = await customFetch("/api/hr/performance/upcoming-reviews?limit=10");
  const payload = data as UpcomingReview[] | { items?: UpcomingReview[]; data?: UpcomingReview[] } | undefined;
  return Array.isArray(payload) ? payload : (payload?.items ?? payload?.data ?? []);
}

function HeadcountBarChart({ data }: { data: DepartmentBarsResult | undefined }) {
  const bars = data?.bars ?? [];
  if (bars.length === 0) {
    return (
      <div className="op-section-card" style={{ textAlign: "center", padding: "var(--op-space-8)" }}>
        <p style={{ color: "var(--op-muted)" }}>No headcount data available</p>
      </div>
    );
  }
  const max = Math.max(...bars.map(d => d.value), 1);
  return (
    <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
      <div style={{ fontWeight: 600, marginBottom: "var(--op-space-3)" }}>Headcount by Department</div>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
        {bars.map((dept, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)" }}>
            <div style={{ width: "120px", fontSize: "var(--op-text-xs)", color: "var(--op-muted)", textAlign: "right", flexShrink: 0 }}>
              {dept.label}
            </div>
            <div style={{ flex: 1, background: "var(--op-bg)", borderRadius: "var(--op-radius-sm)", height: "20px", overflow: "hidden" }}>
              <div
                style={{
                  width: `${Math.round((dept.value / max) * 100)}%`,
                  height: "100%",
                  background: "var(--op-accent)",
                  borderRadius: "var(--op-radius-sm)",
                  transition: "width 0.3s ease",
                }}
                title={`${dept.label}: ${dept.value}`}
              />
            </div>
            <div style={{ width: "32px", fontSize: "var(--op-text-xs)", fontWeight: 600, flexShrink: 0 }}>
              {dept.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UpcomingReviewsFeed({ items, isError }: { items: UpcomingReview[]; isError: boolean }) {
  const { data: employees } = useHrEmployees();
  const empMap = new Map((employees ?? []).map(e => [e.id, e]));

  if (isError) {
    return <div className="op-section-card" style={{ padding: "var(--op-space-4)", color: "var(--op-danger)", fontSize: "var(--op-text-sm)" }}>Failed to load upcoming reviews</div>;
  }
  if (items.length === 0) {
    return <div className="op-section-card" style={{ padding: "var(--op-space-4)", color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No upcoming reviews</div>;
  }
  return (
    <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
        {items.map((review) => {
          const period = review.reviewPeriod ?? (review.periodStart || review.periodEnd
            ? `${review.periodStart ?? "?"} → ${review.periodEnd ?? "?"}`
            : "Review");
          const when = review.createdAt;
          return (
            <div
              key={review.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "var(--op-space-2) 0",
                borderBottom: "1px solid var(--op-border)",
                fontSize: "var(--op-text-sm)",
              }}
            >
              <div>
                <span style={{ fontWeight: 500 }}>{employeeDisplayName(empMap.get(review.employeeId))}</span>
                <span style={{ color: "var(--op-muted)", marginLeft: "var(--op-space-2)" }}>{period}</span>
              </div>
              {when && (
                <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>
                  {new Date(when).toLocaleDateString()}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function HrDashboard() {
  const navigate = useNavigate();

  const [headcountQ, jobsQ, leaveQ, turnoverQ, deptQ, reviewsQ] = useQueries({
    queries: [
      { queryKey: ["hr", "stats-headcount"], queryFn: fetchHeadcount, staleTime: 60_000 },
      { queryKey: ["hr", "stats-open-jobs"], queryFn: fetchOpenJobPostings, staleTime: 60_000 },
      { queryKey: ["hr", "leave-pending"], queryFn: fetchPendingLeave, staleTime: 30_000 },
      { queryKey: ["hr", "stats-turnover"], queryFn: fetchTurnover, staleTime: 60_000 },
      { queryKey: ["hr", "stats-by-department"], queryFn: fetchDepartmentBars, staleTime: 60_000 },
      { queryKey: ["hr", "upcoming-reviews"], queryFn: fetchUpcomingReviews, staleTime: 30_000 },
    ],
  });

  const isLoading = headcountQ.isLoading || jobsQ.isLoading || leaveQ.isLoading || turnoverQ.isLoading;

  const headcount = headcountQ.data?.total ?? headcountQ.data?.active ?? "—";
  const openJobs = jobsQ.data?.count ?? "—";
  const pendingLeave = Array.isArray(leaveQ.data) ? leaveQ.data.length : 0;
  const turnover = turnoverQ.data?.rate ?? "—";

  const kpis = [
    {
      label: "Headcount",
      value: headcountQ.isError ? "—" : headcount,
      href: "/hr",
      color: "var(--op-accent)",
    },
    {
      label: "Open Job Postings",
      value: jobsQ.isError ? "—" : openJobs,
      href: "/hr/recruitment-board",
      color: "var(--op-success)",
    },
    {
      label: "Pending Leave Requests",
      value: leaveQ.isError ? "—" : pendingLeave,
      href: "/hr/leave",
      color: "var(--op-warning)",
    },
    {
      label: "Turnover Rate",
      value: turnoverQ.isError ? "—" : `${turnover}%`,
      href: "/hr",
      color: "var(--op-danger)",
    },
  ];

  const quickActions = [
    {
      label: "New Employee",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      ),
      onClick: () => navigate("/hr/employees/new"),
    },
    {
      label: "View Leave",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      ),
      onClick: () => navigate("/hr/leave"),
    },
    {
      label: "My Profile",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
        </svg>
      ),
      onClick: () => navigate("/hr/me"),
    },
  ];

  return (
    <ModuleDashboard
      title="HR"
      kpis={kpis}
      isLoading={isLoading}
      quickActions={quickActions}
      chart={<HeadcountBarChart data={deptQ.data} />}
      activityFeed={
        <UpcomingReviewsFeed items={reviewsQ.data ?? []} isError={reviewsQ.isError} />
      }
    />
  );
}
