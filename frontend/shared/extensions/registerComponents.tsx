import React from "react";
import { registerExtensionComponent, getExtensionComponent } from "./registry";
import { CreditCard, FileText, Lightbulb, Mail } from "lucide-react";

/* ── Slack ─────────────────────────────────────────────── */

const SlackChannelCard: React.FC<Record<string, unknown>> = () => (
  <div style={{ padding: "12px 0", fontSize: 13, color: "var(--op-secondary)" }}>
    <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ color: "var(--op-chart-5)", fontSize: 16 }}>#</span>
      Slack Channel
    </div>
    <div style={{ padding: "8px 10px", background: "var(--op-bg)", borderRadius: 4, fontSize: 12 }}>
      <div style={{ color: "var(--op-text)", marginBottom: 4 }}>#general</div>
      <div style={{ color: "var(--op-muted)", fontSize: 11 }}>Send notifications to this channel</div>
    </div>
  </div>
);

const SlackSettings: React.FC = () => (
  <div style={{ padding: 16 }}>
    <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600, color: "var(--op-text)" }}>Slack Settings</h4>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ fontSize: 12, color: "var(--op-muted)" }}>Bot Token</label>
      <input style={{ height: 32, padding: "0 10px", border: "1px solid var(--op-border)", borderRadius: 4, fontSize: 13 }} />
      <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>Status: Not connected</div>
      <button className="op-btn op-btn--primary op-btn--xs" style={{ width: "fit-content" }}>Connect</button>
    </div>
  </div>
);

/* ── Stripe ────────────────────────────────────────────── */

const StripeBillingCard: React.FC<Record<string, unknown>> = (props) => (
  <div style={{ padding: "12px 0", fontSize: 13 }}>
    <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
      <CreditCard size={16} /> Stripe Billing
    </div>
    <div style={{ padding: "8px 10px", background: "var(--op-bg)", borderRadius: 4, fontSize: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ color: "var(--op-muted)" }}>Customer</span>
        <span style={{ color: "var(--op-text)" }}>{String((props as Record<string, unknown>).accountId ?? "—")}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ color: "var(--op-muted)" }}>Status</span>
        <span style={{ color: "var(--op-success)" }}>Active</span>
      </div>
    </div>
  </div>
);

const StripeRevenueWidget: React.FC = () => (
  <div style={{ padding: 16, border: "1px solid var(--op-border)", borderRadius: 8, marginBottom: 12 }}>
    <div style={{ fontSize: 12, color: "var(--op-muted)", marginBottom: 4 }}>Stripe Revenue</div>
    <div style={{ fontSize: 24, fontWeight: 700, color: "var(--op-text)" }}>$12,847</div>
    <div style={{ fontSize: 11, color: "var(--op-success)", marginTop: 2 }}>+18% vs last month</div>
  </div>
);

/* ── GitHub ────────────────────────────────────────────── */

const GitHubIssueCard: React.FC<Record<string, unknown>> = () => (
  <div style={{ padding: "12px 0", fontSize: 13 }}>
    <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
      <FileText size={16} /> GitHub Issues
    </div>
    <div style={{ padding: "8px 10px", background: "var(--op-bg)", borderRadius: 4 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, fontSize: 12 }}>
        <span style={{ color: "var(--op-text)" }}>opseron/backend</span>
        <span style={{ padding: "1px 5px", borderRadius: 10, background: "var(--op-info-bg)", color: "var(--op-info)", fontSize: 10, fontWeight: 600 }}>#42</span>
        <span style={{ color: "var(--op-muted)", marginLeft: "auto" }}>Open</span>
      </div>
      <div style={{ fontSize: 11, color: "var(--op-secondary)" }}>Fix data sync timing issue</div>
    </div>
  </div>
);

const GitHubSettings: React.FC = () => (
  <div style={{ padding: 16 }}>
    <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>GitHub Settings</h4>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ fontSize: 12, color: "var(--op-muted)" }}>Personal Access Token</label>
      <input type="password" style={{ height: 32, padding: "0 10px", border: "1px solid var(--op-border)", borderRadius: 4, fontSize: 13 }} />
      <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>Status: Not connected</div>
      <button className="op-btn op-btn--primary op-btn--xs" style={{ width: "fit-content" }}>Connect</button>
    </div>
  </div>
);

/* ── OpenAI ─────────────────────────────────────────────── */

const OpenAISummaryCard: React.FC<Record<string, unknown>> = () => (
  <div style={{ padding: "12px 0", fontSize: 13 }}>
    <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
      <Lightbulb size={16} /> AI Summary
    </div>
    <div style={{ padding: "8px 10px", background: "var(--op-bg)", borderRadius: 4, fontSize: 12, lineHeight: 1.5, color: "var(--op-secondary)" }}>
      This record relates to a prospective customer in the healthcare sector. Key action items include scheduling a follow-up demo and preparing pricing documentation.
    </div>
  </div>
);

const OpenAISettings: React.FC = () => (
  <div style={{ padding: 16 }}>
    <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>OpenAI Settings</h4>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ fontSize: 12, color: "var(--op-muted)" }}>API Key</label>
      <input type="password" style={{ height: 32, padding: "0 10px", border: "1px solid var(--op-border)", borderRadius: 4, fontSize: 13 }} />
      <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>Model: gpt-4o</div>
      <button className="op-btn op-btn--primary op-btn--xs" style={{ width: "fit-content" }}>Connect</button>
    </div>
  </div>
);

/* ── Gmail ──────────────────────────────────────────────── */

const GmailThreadCard: React.FC<Record<string, unknown>> = () => (
  <div style={{ padding: "12px 0", fontSize: 13 }}>
    <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
      <Mail size={16} /> Recent Emails
    </div>
    <div style={{ padding: "8px 10px", background: "var(--op-bg)", borderRadius: 4 }}>
      <div style={{ fontSize: 12, color: "var(--op-text)", marginBottom: 2 }}>Q1 Proposal Review</div>
      <div style={{ fontSize: 11, color: "var(--op-muted)" }}>from: sarah@acme.com · 2h ago</div>
    </div>
  </div>
);

const GmailSettings: React.FC = () => (
  <div style={{ padding: 16 }}>
    <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>Gmail Settings</h4>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ fontSize: 12, color: "var(--op-muted)" }}>OAuth Client ID</label>
      <input style={{ height: 32, padding: "0 10px", border: "1px solid var(--op-border)", borderRadius: 4, fontSize: 13 }} />
      <button className="op-btn op-btn--primary op-btn--xs" style={{ width: "fit-content" }}>Connect Gmail</button>
    </div>
  </div>
);

/* ── Register all components ────────────────────────────── */

const _reg = (id: string, comp: React.ComponentType<Record<string, unknown>>) =>
  registerExtensionComponent(id, comp as React.ComponentType<unknown>);

_reg("slack.channel-card", SlackChannelCard);
_reg("slack.settings", SlackSettings);
_reg("stripe.billing-card", StripeBillingCard);
_reg("stripe.revenue-widget", StripeRevenueWidget);
_reg("github.issue-card", GitHubIssueCard);
_reg("github.settings", GitHubSettings);
_reg("openai.summary-card", OpenAISummaryCard);
_reg("openai.settings", OpenAISettings);
_reg("gmail.thread-card", GmailThreadCard);
_reg("gmail.settings", GmailSettings);

export function getSettingsComponent(id: string): React.ComponentType<Record<string, unknown>> | undefined {
  return getExtensionComponent(`${id}.settings`) as React.ComponentType<Record<string, unknown>> | undefined;
}
