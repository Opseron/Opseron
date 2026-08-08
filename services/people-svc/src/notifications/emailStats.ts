/**
 * P3.6.9 wave 2 — email delivery stats derived from the `email_messages` ledger.
 *
 * Replaces the hardcoded dashboard numbers (98.5% / 42.0% / 39 / 24) with real
 * counts computed from rows written by the notify pipeline. Pure functions so
 * they are trivially unit-testable without a DB.
 */

export interface EmailStatsRow {
  status?: string | null;
  error?: string | null;
  sentAt?: Date | string | null;
  deliveredAt?: Date | string | null;
  trackingId?: string | null;
}

export interface EmailOpenRow {
  trackingId?: string | null;
}

export interface EmailStats {
  total: number;
  delivered: number;
  failed: number;
  deliveryRate: number;
  openRate: number;
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return parseFloat(((part / whole) * 100).toFixed(1));
}

export function deriveEmailStats(messages: EmailStatsRow[], opens: EmailOpenRow[] = []): EmailStats {
  const delivered = messages.filter((m) => m.status === "sent" || toDate(m.deliveredAt) !== null).length;
  const failed = messages.filter((m) => m.status === "failed").length;
  const deliveryRate = pct(delivered, delivered + failed);
  const openedTrackingIds = new Set(opens.map((o) => o.trackingId ?? "").filter(Boolean));
  const trackedDelivered = messages.filter(
    (m) => (m.status === "sent" || toDate(m.deliveredAt) !== null) && Boolean(m.trackingId),
  );
  const opened = trackedDelivered.filter((m) => openedTrackingIds.has(m.trackingId ?? "")).length;
  const openRate = pct(opened, trackedDelivered.length);
  return { total: messages.length, delivered, failed, deliveryRate, openRate };
}

export interface EmailTrendPoint {
  day: string;
  rate: number;
  value: number;
}

export function deriveEmailTrend(messages: EmailStatsRow[], months: number = 6): EmailTrendPoint[] {
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const now = new Date();
  const points: EmailTrendPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const inMonth = messages.filter((m) => {
      const d = toDate(m.deliveredAt ?? m.sentAt);
      return d !== null && d >= start && d < end;
    });
    const stats = deriveEmailStats(inMonth);
    points.push({
      day: `${MONTHS[start.getMonth()]}-${String(start.getFullYear() % 100).padStart(2, "0")}`,
      rate: stats.deliveryRate,
      value: stats.deliveryRate,
    });
  }
  return points;
}
