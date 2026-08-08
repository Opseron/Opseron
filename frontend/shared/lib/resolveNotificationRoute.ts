import { isUuid } from "./isUuid";

export interface NotificationRouteInput {
  type?: string;
  resourceType?: string;
  resourceId?: string;
  routingUrl?: string;
}

export function resolveNotificationRoute(input: NotificationRouteInput): string | null {
  const { resourceType, resourceId, routingUrl, type } = input;

  if (routingUrl && routingUrl.startsWith("/")) return routingUrl;
  if (resourceType && resourceId && isUuid(resourceId)) {
    const normalized = resourceType.toLowerCase();
    const map: Record<string, string> = {
      ticket: `/tickets/list/${resourceId}`,
      deal: `/leads/opportunities/${resourceId}`,
      opportunity: `/leads/opportunities/${resourceId}`,
      project: `/projects/list/${resourceId}/overview`,
      quote: `/quotations/list/${resourceId}/overview`,
      quotation: `/quotations/list/${resourceId}/overview`,
      presales_request: `/presales/${resourceId}`,
      lead: `/leads/list/${resourceId}`,
      contact: `/crm/contacts/${resourceId}`,
      account: `/crm/accounts/${resourceId}`,
      crm_account: `/crm/accounts/${resourceId}`,
      crm_contact: `/crm/contacts/${resourceId}`,
      invoice: `/finance/invoices/${resourceId}/overview`,
      customer_invoice: `/finance/invoices/${resourceId}/overview`,
      commerce_invoice: `/finance/invoices/${resourceId}/overview`,
      vendor_invoice: "/finance/payable",
      workflow: `/workflows/${resourceId}`,
      campaign: `/marketing/campaigns/${resourceId}`,
      employee: `/hr/employees/${resourceId}`,
      purchase_order: "/procurement/purchase-orders",
    };
    return map[normalized] ?? null;
  }

  const eventType = String(type ?? "").toLowerCase();
  if (eventType.includes("ticket")) return "/tickets/list";
  if (eventType.includes("deal") || eventType.includes("opportunity")) return "/leads/opportunities";
  if (eventType.includes("project")) return "/projects/list";
  if (eventType.includes("quote")) return "/quotations/list";
  if (eventType.includes("presales")) return "/presales/engagements";
  if (eventType.includes("lead")) return "/leads/list";
  return null;
}

