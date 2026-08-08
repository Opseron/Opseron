/**
 * Microsoft 365 connector — Azure AD + Outlook + Teams
 * Uses Microsoft Graph API v1.0 with OAuth2 client-credentials or delegated flow.
 *
 * Required credentials (stored encrypted):
 *   tenantId, clientId, clientSecret, accessToken?, refreshToken?
 */

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

export interface M365Credentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiry?: number; // unix ms
}

// ─── Token management ────────────────────────────────────────────────────────

export async function getAccessToken(creds: M365Credentials): Promise<string> {
  // If we have a valid cached token, reuse it
  if (creds.accessToken && creds.tokenExpiry && Date.now() < creds.tokenExpiry - 60_000) {
    return creds.accessToken;
  }

  const url = `https://login.microsoftonline.com/${creds.tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    scope: "https://graph.microsoft.com/.default",
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`M365 token error: ${res.status} ${err}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  return data.access_token;
}

// ─── Graph helpers ────────────────────────────────────────────────────────────

async function graphGet(token: string, path: string): Promise<unknown> {
  const res = await fetch(`${GRAPH_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Graph API error ${res.status} on ${path}: ${err}`);
  }
  return res.json();
}

// ─── Azure AD — Users ─────────────────────────────────────────────────────────

export interface ADUser {
  id: string;
  displayName: string;
  mail: string | null;
  userPrincipalName: string;
  jobTitle: string | null;
  department: string | null;
  officeLocation: string | null;
  accountEnabled: boolean;
}

export async function listUsers(token: string): Promise<ADUser[]> {
  const data = (await graphGet(
    token,
    "/users?$select=id,displayName,mail,userPrincipalName,jobTitle,department,officeLocation,accountEnabled&$top=999",
  )) as { value: ADUser[] };
  return data.value ?? [];
}

// ─── Azure AD — Groups / Teams ────────────────────────────────────────────────

export interface ADGroup {
  id: string;
  displayName: string;
  description: string | null;
  mail: string | null;
  groupTypes: string[];
  memberCount?: number;
}

export async function listGroups(token: string): Promise<ADGroup[]> {
  const data = (await graphGet(
    token,
    "/groups?$select=id,displayName,description,mail,groupTypes&$top=999",
  )) as { value: ADGroup[] };
  return data.value ?? [];
}

export async function listGroupMembers(token: string, groupId: string): Promise<ADUser[]> {
  const data = (await graphGet(
    token,
    `/groups/${groupId}/members?$select=id,displayName,mail,userPrincipalName,jobTitle,department`,
  )) as { value: ADUser[] };
  return data.value ?? [];
}

// ─── Microsoft Teams ──────────────────────────────────────────────────────────

export interface Team {
  id: string;
  displayName: string;
  description: string | null;
  isArchived: boolean;
}

export async function listTeams(token: string): Promise<Team[]> {
  const data = (await graphGet(
    token,
    "/teams?$select=id,displayName,description,isArchived&$top=999",
  )) as { value: Team[] };
  return data.value ?? [];
}

export interface TeamsChannel {
  id: string;
  displayName: string;
  description: string | null;
  membershipType: string;
}

export async function listTeamChannels(token: string, teamId: string): Promise<TeamsChannel[]> {
  const data = (await graphGet(
    token,
    `/teams/${teamId}/channels`,
  )) as { value: TeamsChannel[] };
  return data.value ?? [];
}

// ─── Outlook — Mailbox messages ───────────────────────────────────────────────

export interface OutlookMessage {
  id: string;
  subject: string | null;
  from: { emailAddress: { name: string; address: string } } | null;
  toRecipients: Array<{ emailAddress: { name: string; address: string } }>;
  receivedDateTime: string;
  bodyPreview: string;
  isRead: boolean;
  hasAttachments: boolean;
  conversationId: string;
  importance: string;
  categories: string[];
}

/**
 * Fetch recent messages from a user's mailbox.
 * Requires Mail.Read delegated permission or Mail.Read application permission.
 */
export async function listUserMessages(
  token: string,
  userId: string,
  filter?: string,
  top = 50,
): Promise<OutlookMessage[]> {
  const filterParam = filter ? `&$filter=${encodeURIComponent(filter)}` : "";
  const data = (await graphGet(
    token,
    `/users/${userId}/messages?$select=id,subject,from,toRecipients,receivedDateTime,bodyPreview,isRead,hasAttachments,conversationId,importance,categories&$top=${top}&$orderby=receivedDateTime desc${filterParam}`,
  )) as { value: OutlookMessage[] };
  return data.value ?? [];
}

/**
 * Send an email on behalf of a user.
 * Requires Mail.Send delegated or application permission.
 */
export async function sendMail(
  token: string,
  userId: string,
  payload: {
    subject: string;
    body: string;
    toRecipients: string[];
    ccRecipients?: string[];
    isHtml?: boolean;
  },
): Promise<void> {
  const message = {
    subject: payload.subject,
    body: { contentType: payload.isHtml ? "HTML" : "Text", content: payload.body },
    toRecipients: payload.toRecipients.map(addr => ({ emailAddress: { address: addr } })),
    ccRecipients: (payload.ccRecipients ?? []).map(addr => ({ emailAddress: { address: addr } })),
  };

  const res = await fetch(`${GRAPH_BASE}/users/${userId}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message, saveToSentItems: true }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`sendMail error ${res.status}: ${err}`);
  }
}

// ─── Organisation info ────────────────────────────────────────────────────────

export interface OrgInfo {
  id: string;
  displayName: string;
  verifiedDomains: Array<{ name: string; isDefault: boolean }>;
  city: string | null;
  country: string | null;
  postalCode: string | null;
  street: string | null;
}

export async function getOrganization(token: string): Promise<OrgInfo | null> {
  const data = (await graphGet(
    token,
    "/organization?$select=id,displayName,verifiedDomains,city,country,postalCode,street",
  )) as { value: OrgInfo[] };
  return data.value?.[0] ?? null;
}
