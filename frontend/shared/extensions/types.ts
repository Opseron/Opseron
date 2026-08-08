/**
 * Opseron Extension Framework — manifest & runtime types.
 *
 * Extensions are pluggable modules (first-party, partner, OR user-built custom)
 * that inject UI, routes, widgets, and event handlers into the host shell —
 * conceptually similar to Odoo's apps marketplace or Salesforce AppExchange.
 *
 * A manifest declares what the extension touches. The registry resolves
 * manifests at runtime and exposes them via ExtensionSlot / useExtensions().
 */

export type ExtensionCategory =
  | "Communication" | "Productivity" | "Sales & CRM"
  | "Finance" | "Marketing" | "Developer" | "Analytics"
  | "Custom" | "Workflow" | "AI";

export type ExtensionSource = "marketplace" | "custom" | "private";

/** Where an extension can render UI. Host modules expose these slots. */
export type ExtensionSlotId =
  | "topbar.right"
  | "leftnav.bottom"
  | "record.account.sidebar"
  | "record.contact.sidebar"
  | "record.lead.sidebar"
  | "record.deal.sidebar"
  | "record.opportunity.sidebar"
  | "record.campaign.sidebar"
  | "record.ticket.sidebar"
  | "list.accounts.toolbar"
  | "list.contacts.toolbar"
  | "list.leads.toolbar"
  | "list.opportunities.toolbar"
  | "list.campaigns.toolbar"
  | "dashboard.widgets"
  | "settings.section"
  | "command.palette";

export interface ExtensionContribution {
  /** Custom routes to mount inside the host module. */
  routes?: Array<{ path: string; component: string /* registry id */ }>;
  /** Slot injections: render component X in slot Y. */
  slots?: Array<{ slot: ExtensionSlotId; component: string; order?: number }>;
  /** Webhook subscriptions (declared, wired by backend). */
  webhooks?: Array<{ event: string; url: string }>;
  /** Required OAuth scopes / permissions. */
  scopes?: string[];
  /** Settings page id to render under Settings → Extensions. */
  settingsPanel?: string;
}

export interface ExtensionManifest {
  /** Stable globally unique id, e.g. "slack" or "acme.custom.invoice-stamper". */
  id: string;
  name: string;
  version: string;
  publisher: string;
  category: ExtensionCategory;
  source: ExtensionSource;
  description: string;
  /** Long-form markdown for the detail page. */
  longDescription?: string;
  /** Lucide icon name or remote icon URL. */
  icon?: string;
  iconColor?: string;
  screenshots?: string[];
  homepage?: string;
  docsUrl?: string;
  rating?: number;
  installs?: string;
  featured?: boolean;
  contributes?: ExtensionContribution;
  /**
   * For custom extensions: inline ES module source (sandboxed).
   * For marketplace: undefined — code is loaded from CDN/backend.
   */
  inlineCode?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InstalledExtension {
  manifest: ExtensionManifest;
  installedAt: string;
  enabled: boolean;
  /** User-provided config (api keys, toggles, etc). */
  config?: Record<string, unknown>;
  /** Backend DB record id for API calls. */
  backendId?: string;
}
