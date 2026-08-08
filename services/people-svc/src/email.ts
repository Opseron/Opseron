import nodemailer from "nodemailer";
import { db } from "./db.js";
import { emailQueueTable } from "./schema/notifications/index.js";
import { emailMessagesTable } from "./schema/email/index.js";
import { eq, and } from "drizzle-orm";

function createTransport() {
  const brevoApiKey = process.env["BREVO_API_KEY"];
  if (brevoApiKey) {
    return nodemailer.createTransport({
      host: "smtp-relay.brevo.com", port: 587, secure: false,
      auth: {
        user: process.env["BREVO_SMTP_LOGIN"] ?? process.env["BREVO_EMAIL"] ?? "",
        pass: brevoApiKey,
      },
    });
  }

  if (process.env["SMTP_HOST"]) {
    return nodemailer.createTransport({
      host: process.env["SMTP_HOST"],
      port: parseInt(process.env["SMTP_PORT"] ?? "587", 10),
      secure: process.env["SMTP_SECURE"] === "true",
      auth: {
        user: process.env["SMTP_USER"] ?? "",
        pass: process.env["SMTP_PASS"] ?? "",
      },
    });
  }

  return null;
}

export async function sendEmail(opts: {
  to: string; toName?: string; subject: string; html: string; text?: string;
  attachments?: { filename: string; base64: string }[];
}): Promise<{ success: boolean; error?: string }> {
  const transport = createTransport();
  if (!transport) {
    console.log(`[email-worker] No SMTP configured. Would send: To=${opts.to} Subject="${opts.subject}" Attachments=${opts.attachments?.length ?? 0}`);
    return { success: true };
  }

  try {
    await transport.sendMail({
      from: `${process.env["EMAIL_FROM_NAME"] ?? "Opseron"} <${process.env["EMAIL_FROM"] ?? "noreply@Opseron.io"}>`,
      to: opts.toName ? `${opts.toName} <${opts.to}>` : opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text ?? opts.html.replace(/<[^>]+>/g, ""),
      ...(opts.attachments && opts.attachments.length > 0
        ? { attachments: opts.attachments.map(a => ({ filename: a.filename, content: Buffer.from(a.base64, "base64") })) }
        : {}),
    });
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}

const BRAND_NAME = "Opseron";
const BRAND_COLOR = "#0F6FDE";
const BRAND_LIGHT = "#EBF5FF";
const DARK = "#0F172A";
const TEXT = "#334155";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const BG = "#F8FAFC";
const SUCCESS = "#059669";
const SUCCESS_LIGHT = "#ECFDF5";
const SUCCESS_BORDER = "#A7F3D0";
const DANGER = "#DC2626";
const DANGER_LIGHT = "#FEF2F2";
const DANGER_BORDER = "#FECACA";
const WARNING = "#D97706";
const WARNING_LIGHT = "#FFFBEB";
const WARNING_BORDER = "#FDE68A";
const INFO = BRAND_COLOR;
const INFO_LIGHT = BRAND_LIGHT;
const INFO_BORDER = "#BFDBFE";

type StatusType = "info" | "success" | "danger" | "warning";

const STATUS_COLORS: Record<StatusType, { accent: string; light: string; border: string; icon: string }> = {
  info:    { accent: INFO,    light: INFO_LIGHT,    border: INFO_BORDER,    icon: "&#9432;" },
  success: { accent: SUCCESS, light: SUCCESS_LIGHT, border: SUCCESS_BORDER, icon: "&#10003;" },
  danger:  { accent: DANGER,  light: DANGER_LIGHT,  border: DANGER_BORDER,  icon: "&#9888;" },
  warning: { accent: WARNING, light: WARNING_LIGHT, border: WARNING_BORDER, icon: "&#9888;" },
};

function layout(title: string, subtitle: string, status: StatusType, bodyHtml: string): string {
  const s = STATUS_COLORS[status];
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>${title}</title></head>
<body style="margin:0;padding:0;background:${BG};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:${DARK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#fff;border:1px solid ${BORDER};border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
  <tr><td style="padding:0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND_COLOR};">
      <tr><td style="padding:18px 28px;">
        <span style="font-size:18px;font-weight:700;color:#fff;letter-spacing:-0.02em;">${BRAND_NAME}</span>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${s.light};border-bottom:1px solid ${s.border};">
      <tr><td style="padding:16px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="width:32px;vertical-align:middle;font-size:16px;color:${s.accent};">&#${s.icon.replace("&#","").replace(";","")};</td>
            <td style="vertical-align:middle;">
              <div style="font-size:16px;font-weight:600;color:${DARK};line-height:1.3;">${title}</div>
              ${subtitle ? `<div style="font-size:13px;color:${MUTED};margin-top:2px;">${subtitle}</div>` : ""}
            </td>
          </tr>
        </table>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:28px;">${bodyHtml}</td></tr>
  <tr><td style="padding:0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};border-top:1px solid ${BORDER};">
      <tr><td style="padding:18px 28px;font-size:11px;line-height:1.6;color:${MUTED};">
        <div style="font-weight:600;color:${TEXT};margin-bottom:4px;">${BRAND_NAME}</div>
        <div>Business Operating System &middot; <a href="https://opseron.com" style="color:${BRAND_COLOR};text-decoration:none;">opseron.com</a></div>
        <div style="margin-top:6px;"><a href="https://opseron.com/unsubscribe" style="color:${BRAND_COLOR};text-decoration:none;">Unsubscribe</a> &middot; <a href="https://opseron.com/preferences" style="color:${BRAND_COLOR};text-decoration:none;">Email Preferences</a></div>
        <div style="margin-top:6px;">&copy; ${new Date().getFullYear()} ${BRAND_NAME}. AGPL-3.0 open source.</div>
      </td></tr>
    </table>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function p(text: string, opts?: { muted?: boolean; size?: string; bold?: boolean }): string {
  const color = opts?.muted ? MUTED : TEXT;
  const size = opts?.size ?? "14";
  const weight = opts?.bold ? "font-weight:600;" : "";
  return `<p style="margin:0 0 14px 0;font-size:${size}px;line-height:1.6;color:${color};${weight}">${text}</p>`;
}

function kv(key: string, value: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;">
    <tr><td style="font-size:13px;color:${MUTED};padding:6px 0;width:140px;vertical-align:top;">${key}</td>
    <td style="font-size:13px;color:${DARK};font-weight:500;padding:6px 0;vertical-align:top;">${value}</td></tr></table>`;
}

function stats(items: { label: string; value: string; color?: string }[]): string {
  const cols = items.map(it => {
    const c = it.color ?? DARK;
    return `<td style="text-align:center;padding:12px 8px;" align="center">
      <div style="font-size:22px;font-weight:700;color:${c};line-height:1.2;">${it.value}</div>
      <div style="font-size:11px;color:${MUTED};text-transform:uppercase;letter-spacing:0.05em;margin-top:4px;">${it.label}</div>
    </td>`;
  }).join('<td style="width:1px;background:${BORDER};">&nbsp;</td>');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${BORDER};border-radius:8px;overflow:hidden;margin:16px 0;">
    <tr><td style="padding:8px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cols}</tr></table></td></tr></table>`;
}

function ctaButton(href: string, label: string, color?: string): string {
  const bg = color ?? BRAND_COLOR;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
    <tr><td bgcolor="${bg}" style="border-radius:8px;">
      <a href="${href}" style="display:inline-block;padding:12px 28px;color:#fff;text-decoration:none;font-size:14px;font-weight:600;letter-spacing:-0.01em;">${label}</a>
    </td></tr></table>`;
}

function card(html: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${BORDER};border-radius:8px;overflow:hidden;margin:16px 0;">
    <tr><td style="padding:16px 18px;">${html}</td></tr></table>`;
}

export function buildEmailHtml(template: string, params: Record<string, string>): string {
  const templates: Record<string, (r: Record<string, string>) => string> = {
    password_reset: (r) => layout("Reset Your Password", `${BRAND_NAME} Security`, "info",
      `${r["firstName"] ? `<p>Hi <strong>${r["firstName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("We received a request to reset your password. Click the button below to create a new one.")}
      ${ctaButton(r["resetUrl"] ?? "#", "Reset Password")}
      ${p("This link expires in <strong>1 hour</strong>.", { muted: true, size: "12" })}
      ${p("If you didn't request this, you can safely ignore this email. Your password will remain unchanged.", { muted: true, size: "12" })}`
    ),
    invite_user: (r) => layout("You're Invited to Join", `${BRAND_NAME} Team Collaboration`, "info",
      `${r["firstName"] ? `<p>Hi <strong>${r["firstName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["inviterName"] ?? "Someone"}</strong> has invited you to join <strong>${r["orgName"] ?? "their organization"}</strong> on ${BRAND_NAME}.`)}
      ${card(`${kv("Organization", r["orgName"] ?? "N/A")}${kv("Invited by", r["inviterName"] ?? "N/A")}${kv("Role", r["role"] ?? "Team Member")}`)}
      ${ctaButton(r["inviteUrl"] ?? "#", "Accept Invitation")}
      ${p("This invitation expires in <strong>7 days</strong>.", { muted: true, size: "12" })}`
    ),
    onboarding_complete: (r) => layout("Welcome to " + BRAND_NAME, "Your workspace is ready", "success",
      `${r["firstName"] ? `<p>Hi <strong>${r["firstName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Your <strong>${r["orgName"] ?? "workspace"}</strong> has been set up and is ready to use.`)}
      ${stats([{ label: "Plan", value: r["planName"] ?? "Growth" }, { label: "Modules", value: r["moduleCount"] ?? "6" }, { label: "Team Seats", value: r["seatCount"] ?? "5" }])}
      ${ctaButton(r["dashboardUrl"] ?? "#", "Go to Dashboard")}
      ${p("Need help getting started? Visit our <a href='https://docs.opseron.com' style='color:" + BRAND_COLOR + "'>documentation</a> or contact support.", { muted: true, size: "12" })}`
    ),
    lead_assigned: (r) => layout("New Lead Assigned to You", "Sales Pipeline", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("A new lead has been assigned to your pipeline.")}
      ${card(`${kv("Lead", r["leadName"] ?? "Unknown")}${r["company"] ? kv("Company", r["company"]) : ""}${r["source"] ? kv("Source", r["source"]) : ""}${r["score"] ? kv("Score", r["score"]) : ""}`)}
      ${r["leadUrl"] ? ctaButton(r["leadUrl"], "View Lead") : ""}`
    ),
    lead_status_changed: (r) => layout("Lead Status Updated", "Pipeline Movement", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["leadName"] ?? "A lead"}</strong> has moved from <strong>${r["fromStatus"] ?? "N/A"}</strong> to <strong>${r["toStatus"] ?? "N/A"}</strong>.`)}
      ${r["leadUrl"] ? ctaButton(r["leadUrl"], "View Lead") : ""}`
    ),
    lead_score_qualified: (r) => layout("Lead Qualified", "Ready for Sales Handoff", "success",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["leadName"] ?? "A lead"}</strong> has reached a qualification score of <strong>${r["score"] ?? "N/A"}</strong>.`)}
      ${stats([{ label: "Score", value: r["score"] ?? "N/A", color: SUCCESS }])}
      ${r["leadUrl"] ? ctaButton(r["leadUrl"], "View Lead", SUCCESS) : ""}`
    ),
    lead_score_threshold: (r) => layout("Lead Ready for Sales", "Score Threshold Reached", "success",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["leadName"] ?? r["name"] ?? "A lead"}</strong> has reached a score of <strong>${r["score"] ?? "N/A"}</strong> and is ready for sales follow-up.`)}
      ${r["company"] ? card(kv("Company", r["company"])) : ""}
      ${r["leadUrl"] ? ctaButton(r["leadUrl"], "View Lead", SUCCESS) : ""}`
    ),
    deal_won: (r) => layout("Deal Won!", "Opportunity Closed Successfully", "success",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Congratulations! <strong>${r["opportunityName"] ?? "An opportunity"}</strong> has been marked as <strong>Won</strong>.`)}
      ${stats([{ label: "Value", value: `${r["currency"] ?? ""} ${r["value"] ?? "0"}`, color: SUCCESS }, { label: "Status", value: "Won", color: SUCCESS }])}
      ${r["opportunityUrl"] ? ctaButton(r["opportunityUrl"], "View Opportunity", SUCCESS) : ""}`
    ),
    deal_lost: (r) => layout("Deal Lost", "Opportunity Closed", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["opportunityName"] ?? "An opportunity"}</strong> has been marked as <strong>Lost</strong>.`)}
      ${r["reason"] ? card(kv("Reason", r["reason"])) : ""}
      ${r["opportunityUrl"] ? ctaButton(r["opportunityUrl"], "View Opportunity", MUTED) : ""}`
    ),
    deal_at_risk: (r) => layout("Deal At Risk", "No Activity Detected", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["dealName"] ?? "A deal"}</strong> has had no activity in <strong>${r["days"] ?? "several"} days</strong> and may be at risk.`)}
      ${card(`${r["stage"] ? kv("Stage", r["stage"]) : ""}${r["amount"] ? kv("Value", `${r["currency"] ?? ""} ${r["amount"]}`) : ""}${kv("Inactive", `${r["days"] ?? "?"} days`)}`)}
      ${r["dealUrl"] ? ctaButton(r["dealUrl"], "View Deal", DANGER) : ""}`
    ),
    deal_stage_changed: (r) => layout("Deal Stage Updated", "Pipeline Progress", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["dealName"] ?? "A deal"}</strong> has moved to <strong>${r["stage"] ?? "a new stage"}</strong>.`)}
      ${card(`${r["previousStage"] ? kv("From", r["previousStage"]) : ""}${kv("To", r["stage"] ?? "N/A")}${r["amount"] ? kv("Value", `${r["currency"] ?? ""} ${r["amount"]}`) : ""}`)}
      ${r["dealUrl"] ? ctaButton(r["dealUrl"], "View Deal") : ""}`
    ),
    quote_sent: (r) => layout("Quotation Ready for Review", `Quote ${r["quoteNumber"] ?? ""}`, "info",
      `${p("customerName") ? `<p>Hi <strong>${p("customerName")}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("Your quotation is ready for review. Please find the details below.")}
      ${card(`${kv("Quote Number", r["quoteNumber"] ?? "N/A")}${kv("Total", `<strong>${r["currency"] ?? "USD"} ${r["total"] ?? "0"}</strong>`)}${kv("Valid Until", r["validUntil"] ?? "N/A")}`)}
      ${r["quoteUrl"] ? ctaButton(r["quoteUrl"], "View Quotation") : ""}`
    ),
    quote_approved: (r) => layout("Quotation Approved", `Quote ${r["quoteNumber"] ?? ""}`, "success",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Quotation <strong>${r["quoteNumber"] ?? ""}</strong> has been approved.`)}
      ${r["quoteUrl"] ? ctaButton(r["quoteUrl"], "View Quote", SUCCESS) : ""}`
    ),
    quote_rejected: (r) => layout("Quotation Rejected", `Quote ${r["quoteNumber"] ?? ""}`, "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Quotation <strong>${r["quoteNumber"] ?? ""}</strong> has been rejected.`)}
      ${r["reason"] ? card(kv("Reason", r["reason"])) : ""}
      ${r["quoteUrl"] ? ctaButton(r["quoteUrl"], "View Quote", DANGER) : ""}`
    ),
    quote_viewed: (r) => layout("Your Quote Was Viewed", "Customer Engagement", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Your quote for <strong>${r["account"] ?? "a customer"}</strong> was viewed.`)}
      ${stats([{ label: "Views", value: r["viewCount"] ?? "1" }, { label: "Viewed At", value: r["viewedAt"] ?? "N/A" }])}
      ${r["quoteUrl"] ? ctaButton(r["quoteUrl"], "View Quote") : ""}`
    ),
    ticket_assigned: (r) => layout("Ticket Assigned to You", "Support Queue", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("A support ticket has been assigned to you.")}
      ${card(`${kv("Ticket", r["ticketNumber"] ?? "N/A")}${kv("Subject", r["subject"] ?? "N/A")}${kv("Priority", r["priority"] ?? "Normal")}`)}
      ${r["ticketUrl"] ? ctaButton(r["ticketUrl"], "View Ticket") : ""}`
    ),
    ticket_created: (r) => layout("New Ticket Created", "Support Queue", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("A new support ticket has been created.")}
      ${card(`${kv("Ticket", r["ticketNumber"] ?? "N/A")}${kv("Subject", r["subject"] ?? "N/A")}${kv("Priority", r["priority"] ?? "Normal")}`)}
      ${r["ticketUrl"] ? ctaButton(r["ticketUrl"], "View Ticket") : ""}`
    ),
    ticket_updated: (r) => layout("Ticket Updated", "Support Queue", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Ticket <strong>${r["ticketNumber"] ?? ""}</strong> has been updated.`)}
      ${r["status"] ? card(kv("New Status", r["status"])) : ""}
      ${r["ticketUrl"] ? ctaButton(r["ticketUrl"], "View Ticket") : ""}`
    ),
    ticket_escalated: (r) => layout("Ticket Escalated", "Requires Immediate Attention", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Ticket <strong>${r["ticketNumber"] ?? ""}</strong> has been escalated and requires attention.`)}
      ${card(`${kv("Ticket", r["ticketNumber"] ?? "N/A")}${kv("Subject", r["subject"] ?? "N/A")}`)}
      ${r["ticketUrl"] ? ctaButton(r["ticketUrl"], "View Ticket", DANGER) : ""}`
    ),
    sla_breach_alert: (r) => layout("SLA Breach Alert", "Immediate Action Required", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Ticket <strong>${r["ticketNumber"] ?? ""}</strong> has breached its Service Level Agreement.`)}
      ${card(`${kv("Ticket", r["ticketNumber"] ?? "N/A")}${kv("Subject", r["subject"] ?? "N/A")}${kv("Priority", `<strong style="color:${DANGER}">${r["priority"] ?? "High"}</strong>`)}`)}
      ${r["ticketUrl"] ? ctaButton(r["ticketUrl"], "View Ticket", DANGER) : ""}`
    ),
    project_assigned: (r) => layout("Project Assigned to You", "Project Management", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`You have been assigned to project <strong>${r["projectName"] ?? ""}</strong>.`)}
      ${r["projectUrl"] ? ctaButton(r["projectUrl"], "View Project") : ""}`
    ),
    project_updated: (r) => layout("Project Updated", "Project Management", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Project <strong>${r["projectName"] ?? ""}</strong> has been updated.`)}
      ${r["projectUrl"] ? ctaButton(r["projectUrl"], "View Project") : ""}`
    ),
    workflow_task_assigned: (r) => layout("Task Assigned to You", "Workflow Automation", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`A workflow task <strong>${r["taskName"] ?? ""}</strong> has been assigned to you.`)}
      ${r["workflowName"] ? card(kv("Workflow", r["workflowName"])) : ""}
      ${r["taskUrl"] ? ctaButton(r["taskUrl"], "View Task") : ""}`
    ),
    activity_due: (r) => layout("Activity Due Soon", "Reminder", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Activity <strong>${r["subject"] ?? ""}</strong> is due in <strong>${r["dueIn"] ?? "1 hour"}</strong>.`)}
      ${r["activityUrl"] ? ctaButton(r["activityUrl"], "View Activity", WARNING) : ""}`
    ),
    invoice_approved: (r) => layout("Invoice Approved", "Finance", "success",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Invoice <strong>${r["invoiceNumber"] ?? ""}</strong> has been approved.`)}
      ${card(`${kv("Invoice", r["invoiceNumber"] ?? "N/A")}${kv("Amount", `<strong>${r["currency"] ?? "USD"} ${r["total"] ?? "0"}</strong>`)}`)}
      ${r["invoiceUrl"] ? ctaButton(r["invoiceUrl"], "View Invoice", SUCCESS) : ""}`
    ),
    invoice_approval_required: (r) => layout("Invoice Approval Required", "Finance", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Invoice <strong>${r["invoiceNumber"] ?? ""}</strong> requires your approval.`)}
      ${card(`${kv("Invoice", r["invoiceNumber"] ?? "N/A")}${kv("Amount", `<strong>${r["currency"] ?? "USD"} ${r["total"] ?? "0"}</strong>`)}`)}
      ${r["invoiceUrl"] ? ctaButton(r["invoiceUrl"], "Review Invoice", WARNING) : ""}`
    ),
    payroll_paid: (r) => layout("Payroll Processed", "Human Resources", "success",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Payroll for <strong>${r["period"] ?? ""}</strong> has been processed.`)}
      ${card(kv("Net Pay", `<strong>${r["currency"] ?? "USD"} ${r["netPay"] ?? "0"}</strong>`))}
      ${r["payslipUrl"] ? ctaButton(r["payslipUrl"], "View Payslip", SUCCESS) : ""}`
    ),
    budget_overrun: (r) => layout("Budget Overrun Alert", "Finance", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Budget <strong>${r["budgetName"] ?? ""}</strong> has exceeded its planned amount by <strong>${r["overrunPercent"] ?? ""}%</strong>.`)}
      ${stats([{ label: "Planned", value: r["planned"] ?? "N/A" }, { label: "Actual", value: r["actual"] ?? "N/A", color: DANGER }, { label: "Overrun", value: `${r["overrunPercent"] ?? "?"}%`, color: DANGER }])}
      ${r["budgetUrl"] ? ctaButton(r["budgetUrl"], "View Budget", DANGER) : ""}`
    ),
    contract_renewal_due: (r) => layout("Contract Renewal Due", "Compliance", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Contract <strong>${r["contractName"] ?? ""}</strong> is due for renewal in <strong>${r["daysUntilExpiry"] ?? ""} days</strong>.`)}
      ${r["contractUrl"] ? ctaButton(r["contractUrl"], "View Contract", WARNING) : ""}`
    ),
    contract_expiring: (r) => layout("Contract Expiring Soon", "Human Resources", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Employee contract for <strong>${r["employeeName"] ?? ""}</strong> expires on <strong>${r["endDate"] ?? ""}</strong>.`)}
      ${r["contractUrl"] ? ctaButton(r["contractUrl"], "View Contract", WARNING) : ""}`
    ),
    account_health_critical: (r) => layout("Account Health Critical", "Customer Success", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Account <strong>${r["accountName"] ?? ""}</strong> has a critical health score of <strong>${r["healthScore"] ?? ""}</strong>.`)}
      ${stats([{ label: "Health Score", value: r["healthScore"] ?? "N/A", color: DANGER }, { label: "Churn Risk", value: r["churnRisk"] ?? "High", color: DANGER }])}
      ${r["accountUrl"] ? ctaButton(r["accountUrl"], "View Account", DANGER) : ""}`
    ),
    account_health_declined: (r) => layout("Account Health Declined", "Customer Success", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Account <strong>${r["accountName"] ?? r["name"] ?? ""}</strong> health score has dropped to <strong>${r["score"] ?? ""}</strong>.`)}
      ${r["previousScore"] ? card(`${kv("Previous Score", r["previousScore"])}${kv("Current Score", r["score"] ?? "N/A")}`) : ""}
      ${r["accountUrl"] ? ctaButton(r["accountUrl"], "View Account", WARNING) : ""}`
    ),
    campaign_budget_80pct: (r) => layout("Campaign Budget Alert", "Marketing", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Campaign <strong>${r["campaignName"] ?? r["name"] ?? ""}</strong> has used <strong>80%</strong> of its budget.`)}
      ${stats([{ label: "Budget Used", value: `${r["currency"] ?? ""} ${r["budgetUsed"] ?? "0"}` }, { label: "Total Budget", value: `${r["currency"] ?? ""} ${r["budgetTotal"] ?? "0"}`, color: WARNING }])}
      ${r["campaignUrl"] ? ctaButton(r["campaignUrl"], "View Campaign", WARNING) : ""}`
    ),
    comment_added: (r) => layout("New Comment", "Collaboration", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["authorName"] ?? "Someone"}</strong> commented on <strong>${r["entityName"] ?? "a record"}</strong>.`)}
      ${card(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-left:3px solid ${BRAND_COLOR};padding-left:12px;"><tr><td style="font-size:13px;color:${TEXT};font-style:italic;line-height:1.5;">"${r["comment"] ?? ""}"</td></tr></table>`)}
      ${r["entityUrl"] ? ctaButton(r["entityUrl"], "View") : ""}`
    ),
    mentioned: (r) => layout("You Were Mentioned", "Collaboration", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`<strong>${r["authorName"] ?? "Someone"}</strong> mentioned you in <strong>${r["entityName"] ?? "a record"}</strong>.`)}
      ${r["entityUrl"] ? ctaButton(r["entityUrl"], "View") : ""}`
    ),
    system_alert: (r) => layout("System Alert", "Platform", "warning",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"] ?? "Admin"}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("message") ?? "A system alert has been triggered."}`
    ),
    job_failed: (r) => layout("Background Job Failed", "System", "danger",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"] ?? "Admin"}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`Background job <strong>${r["jobName"] ?? ""}</strong> failed after all retry attempts.`)}
      ${card(`${kv("Job", r["jobName"] ?? "N/A")}${kv("Error", `<code style="font-size:12px;background:${DANGER_LIGHT};padding:2px 6px;border-radius:4px;color:${DANGER};">${r["error"] ?? "Unknown error"}</code>`)}${r["failedAt"] ? kv("Failed At", r["failedAt"]) : ""}`)}`
    ),
    nps_survey: (r) => layout("We Value Your Feedback", "NPS Survey", "info",
      `${p("contactName") ? `<p>Hi <strong>${p("contactName")}</strong>,</p>` : "<p>Hello,</p>"}
      ${p("How likely are you to recommend us to a friend or colleague?")}
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;"><tr>${[0,1,2,3,4,5,6,7,8,9,10].map(score => {
        const bg = score <= 6 ? DANGER_LIGHT : score <= 8 ? WARNING_LIGHT : SUCCESS_LIGHT;
        const color = score <= 6 ? DANGER : score <= 8 ? WARNING : SUCCESS;
        return `<td style="padding:3px;"><a href="${r["surveyResponseUrl"] ?? "#"}/${score}" style="display:inline-block;width:38px;height:38px;line-height:38px;text-align:center;background:${bg};color:${color};border:1px solid ${BORDER};border-radius:6px;text-decoration:none;font-weight:600;font-size:13px;">${score}</a></td>`;
      }).join("")}</tr></table>
      ${p("0 = Not likely &nbsp;&nbsp;&nbsp; 10 = Extremely likely", { muted: true, size: "12" })}`
    ),
    daily_digest: (r) => layout(`Daily Digest — ${r["date"] ?? ""}`, "Your Daily Summary", "info",
      `${r["recipientName"] ? `<p>Hi <strong>${r["recipientName"]}</strong>,</p>` : "<p>Hello,</p>"}
      ${p(`You have <strong>${r["count"] ?? "0"} notification${r["count"] !== "1" ? "s" : ""}</strong> from today.`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${BORDER};border-radius:8px;overflow:hidden;margin:16px 0;">
        <thead><tr style="background:${BG};">
          <th style="padding:10px 14px;text-align:left;font-size:11px;font-weight:700;color:${MUTED};text-transform:uppercase;letter-spacing:0.05em;border-bottom:2px solid ${BORDER};">Event</th>
          <th style="padding:10px 14px;text-align:left;font-size:11px;font-weight:700;color:${MUTED};text-transform:uppercase;letter-spacing:0.05em;border-bottom:2px solid ${BORDER};">Details</th>
        </tr></thead>
        <tbody>${r["itemsHtml"] ?? ""}</tbody>
      </table>
      ${p("Manage your notification frequency in <a href='" + (r["settingsUrl"] ?? "#") + "' style='color:" + BRAND_COLOR + "'>notification settings</a>.", { muted: true, size: "12" })}`
    ),
  };

  const fn = templates[template];
  if (fn) return fn(params);
  return layout("Notification", BRAND_NAME, "info",
    `<p>${params["body"] ?? "You have a new notification."}</p>`);
}

export async function processEmailQueue(): Promise<void> {
  try {
    const pending = await db.query.emailQueueTable.findMany({
      where: and(eq(emailQueueTable.status, "pending")),
      limit: 20,
    });

    for (const item of pending) {
      const result = await sendEmail({
        to: item.toEmail, toName: item.toName ?? undefined,
        subject: item.subject, html: item.htmlBody, text: item.textBody ?? undefined,
        ...(item.attachmentName && item.attachmentBase64
          ? { attachments: [{ filename: item.attachmentName, base64: item.attachmentBase64 }] }
          : {}),
      });

      // P3.6.9: write the delivery ledger (email_messages) on EVERY send attempt.
      // Stats endpoints derive real delivery/open/failed numbers from these rows.
      try {
        await db.insert(emailMessagesTable).values({
          tenantId: item.tenantId,
          customerEntityType: "notification_email",
          entityId: item.id,
          direction: "outbound",
          to: item.toEmail,
          from: `${process.env["EMAIL_FROM_NAME"] ?? "Opseron"} <${process.env["EMAIL_FROM"] ?? "noreply@Opseron.io"}>`,
          subject: item.subject,
          bodyHtml: item.htmlBody,
          bodyText: item.textBody ?? null,
          trackingId: item.trackingId ?? null,
          sentAt: new Date(),
          status: result.success ? "sent" : "failed",
          error: result.success ? null : (result.error ?? "unknown"),
          deliveredAt: result.success ? new Date() : null,
          messageType: item.messageType ?? "notification",
          eventType: item.eventType ?? null,
        });
      } catch (err) {
        console.error("[email-worker] Failed to write delivery ledger:", err);
      }

      if (result.success) {
        await db.update(emailQueueTable)
          .set({ status: "sent", sentAt: new Date() })
          .where(eq(emailQueueTable.id, item.id));
      } else {
        const retryCount = parseInt(item.retryCount ?? "0", 10) + 1;
        await db.update(emailQueueTable)
          .set({ status: retryCount >= 3 ? "failed" : "pending", errorMessage: result.error, retryCount: String(retryCount) })
          .where(eq(emailQueueTable.id, item.id));
      }
    }
  } catch (err) {
    console.error("[email-worker] Queue processing error:", err);
  }
}
